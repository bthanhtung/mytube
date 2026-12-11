use std::collections::HashMap;
use std::time::{Duration, Instant};

use reqwest::Client;
use serde::Deserialize;

use crate::subscriptions::{SubscribedChannel, is_valid_channel_id, now_unix_secs};

const STATE_TTL: Duration = Duration::from_secs(600);
const MAX_PENDING_STATES: usize = 128;
const MAX_SUBSCRIPTION_PAGES: usize = 10; // up to 500 channels per sync

#[derive(Clone)]
pub struct GoogleOAuthConfig {
    pub client_id: String,
    pub client_secret: String,
    pub redirect_uri: String,
}

impl GoogleOAuthConfig {
    pub fn from_env(port: u16) -> Option<Self> {
        let client_id = std::env::var("GOOGLE_CLIENT_ID").ok()?.trim().to_string();
        let client_secret = std::env::var("GOOGLE_CLIENT_SECRET")
            .ok()?
            .trim()
            .to_string();
        if client_id.is_empty() || client_secret.is_empty() {
            return None;
        }
        let redirect_uri = std::env::var("GOOGLE_REDIRECT_URI")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("http://localhost:{port}/api/auth/google/callback"));

        Some(Self {
            client_id,
            client_secret,
            redirect_uri,
        })
    }

    pub fn default_redirect_uri(port: u16) -> String {
        std::env::var("GOOGLE_REDIRECT_URI")
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("http://localhost:{port}/api/auth/google/callback"))
    }
}

/// Bounded in-memory CSRF state store (auto-pruned, < 4 KB RAM).
pub struct OAuthStateStore {
    states: HashMap<String, Instant>,
}

impl OAuthStateStore {
    pub fn new() -> Self {
        Self {
            states: HashMap::new(),
        }
    }

    pub fn issue_state(&mut self) -> String {
        self.prune_expired();
        if self.states.len() >= MAX_PENDING_STATES
            && let Some(oldest) = self
                .states
                .iter()
                .min_by_key(|(_, ts)| *ts)
                .map(|(k, _)| k.clone())
        {
            self.states.remove(&oldest);
        }
        let token = generate_random_hex(16);
        self.states.insert(token.clone(), Instant::now());
        token
    }

    pub fn consume_state(&mut self, state: &str) -> bool {
        self.prune_expired();
        match self.states.remove(state) {
            Some(ts) => ts.elapsed() < STATE_TTL,
            None => false,
        }
    }

    fn prune_expired(&mut self) {
        self.states.retain(|_, ts| ts.elapsed() < STATE_TTL);
    }
}

pub fn build_authorize_url(cfg: &GoogleOAuthConfig, state: &str) -> String {
    format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&access_type=online&prompt=select_account&state={}",
        percent_encode(&cfg.client_id),
        percent_encode(&cfg.redirect_uri),
        percent_encode("https://www.googleapis.com/auth/youtube.readonly"),
        percent_encode(state),
    )
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: Option<String>,
    error: Option<String>,
    error_description: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct YtSubscriptionsPage {
    items: Option<Vec<YtSubscriptionItem>>,
    next_page_token: Option<String>,
    error: Option<YtApiError>,
}

#[derive(Deserialize)]
struct YtApiError {
    message: Option<String>,
}

#[derive(Deserialize)]
struct YtSubscriptionItem {
    snippet: Option<YtSubscriptionSnippet>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct YtSubscriptionSnippet {
    title: Option<String>,
    resource_id: Option<YtResourceId>,
    thumbnails: Option<YtThumbnails>,
}

#[derive(Deserialize)]
struct YtThumbnails {
    high: Option<YtThumbnail>,
    medium: Option<YtThumbnail>,
    default: Option<YtThumbnail>,
}

#[derive(Deserialize)]
struct YtThumbnail {
    url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct YtResourceId {
    channel_id: Option<String>,
}

/// Exchange OAuth authorization code for short-lived access token and fetch the user's
/// YouTube subscribed channels. Access token is immediately discarded after sync.
pub async fn exchange_and_fetch_subscriptions(
    client: &Client,
    cfg: &GoogleOAuthConfig,
    code: &str,
) -> Result<Vec<SubscribedChannel>, String> {
    let form_body = format!(
        "code={}&client_id={}&client_secret={}&redirect_uri={}&grant_type=authorization_code",
        percent_encode(code),
        percent_encode(&cfg.client_id),
        percent_encode(&cfg.client_secret),
        percent_encode(&cfg.redirect_uri),
    );

    let token_resp = client
        .post("https://oauth2.googleapis.com/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form_body)
        .send()
        .await
        .map_err(|e| format!("Failed contacting Google token endpoint: {e}"))?;

    let token_json: TokenResponse = token_resp
        .json()
        .await
        .map_err(|e| format!("Invalid JSON from Google token endpoint: {e}"))?;

    let access_token = match token_json.access_token {
        Some(t) if !t.is_empty() => t,
        _ => {
            let msg = token_json
                .error_description
                .or(token_json.error)
                .unwrap_or_else(|| "Google did not return an access token".to_string());
            return Err(msg);
        }
    };

    // Fetch subscribed channels page-by-page (50 per page, 1 YouTube quota unit per page)
    let mut channels = Vec::new();
    let mut page_token: Option<String> = None;
    let now = now_unix_secs();

    for _ in 0..MAX_SUBSCRIPTION_PAGES {
        let mut url = String::from(
            "https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50&order=alphabetical",
        );
        if let Some(ref pt) = page_token {
            url.push_str("&pageToken=");
            url.push_str(&percent_encode(pt));
        }

        let resp = client
            .get(&url)
            .bearer_auth(&access_token)
            .send()
            .await
            .map_err(|e| format!("Failed calling YouTube Subscriptions API: {e}"))?;

        let page: YtSubscriptionsPage = resp
            .json()
            .await
            .map_err(|e| format!("Invalid YouTube Subscriptions API response: {e}"))?;

        if let Some(err) = page.error {
            return Err(err
                .message
                .unwrap_or_else(|| "YouTube Data API returned an error. Ensure YouTube Data API v3 is enabled in Google Cloud Console.".to_string()));
        }

        if let Some(items) = page.items {
            for item in items {
                let Some(snippet) = item.snippet else { continue };
                let Some(cid) = snippet
                    .resource_id
                    .and_then(|r| r.channel_id)
                    .filter(|c| is_valid_channel_id(c))
                else {
                    continue;
                };
                let name = snippet
                    .title
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or_else(|| cid.clone());
                let avatar_url = snippet
                    .thumbnails
                    .and_then(|t| t.medium.or(t.default).or(t.high))
                    .and_then(|t| t.url)
                    .map(|u| {
                        if u.starts_with("//") {
                            format!("https:{u}")
                        } else {
                            u
                        }
                    })
                    .unwrap_or_default();
                channels.push(SubscribedChannel {
                    url: format!("https://www.youtube.com/channel/{cid}"),
                    channel_id: cid,
                    name,
                    avatar_url,
                    added_at: now,
                });
            }
        }

        match page.next_page_token {
            Some(next) if !next.is_empty() => page_token = Some(next),
            _ => break,
        }
    }

    Ok(channels)
}

/// Minimal zero-dependency .env loader (does not overwrite already-set process env vars).
pub fn load_dotenv_if_present() {
    let candidates = [".env", "../.env"];
    for path in candidates {
        if let Ok(content) = std::fs::read_to_string(path) {
            for line in content.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = trimmed.split_once('=') {
                    let key = k.trim();
                    let val = v
                        .trim()
                        .trim_matches('"')
                        .trim_matches('\'')
                        .to_string();
                    if !key.is_empty() && std::env::var_os(key).is_none() {
                        // Safe here because called single-threaded at process startup before spawning tasks
                        unsafe {
                            std::env::set_var(key, val);
                        }
                    }
                }
            }
            break;
        }
    }
}

pub fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => {
                out.push('%');
                out.push(hex_char(b >> 4));
                out.push(hex_char(b & 0x0f));
            }
        }
    }
    out
}

fn hex_char(nibble: u8) -> char {
    match nibble {
        0..=9 => (b'0' + nibble) as char,
        _ => (b'A' + (nibble - 10)) as char,
    }
}

fn generate_random_hex(num_bytes: usize) -> String {
    let mut buf = vec![0u8; num_bytes];
    let mut filled = false;

    #[cfg(unix)]
    {
        use std::io::Read;
        if let Ok(mut f) = std::fs::File::open("/dev/urandom")
            && f.read_exact(&mut buf).is_ok()
        {
            filled = true;
        }
    }

    if !filled {
        // Fallback mixing high-resolution timestamp + stack address if /dev/urandom unavailable
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let mut seed = (nanos as u64) ^ ((&buf as *const _ as usize) as u64);
        for byte in &mut buf {
            seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1);
            *byte = (seed >> 32) as u8;
        }
    }

    let mut out = String::with_capacity(num_bytes * 2);
    for b in buf {
        out.push(hex_char(b >> 4));
        out.push(hex_char(b & 0x0f));
    }
    out
}
