use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use reqwest::Client;
use serde::{Deserialize, Serialize};

const FEED_CACHE_TTL: Duration = Duration::from_secs(600); // 10 min cache -> minimal CPU/network
const MAX_CACHED_CHANNELS: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscribedChannel {
    pub channel_id: String,
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub avatar_url: String,
    pub added_at: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSearchResult {
    pub channel_id: String,
    pub name: String,
    pub handle: String,
    pub subscribers: String,
    pub avatar_url: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionVideo {
    pub id: String,
    pub title: String,
    pub channel_id: String,
    pub channel: String,
    pub channel_url: String,
    pub thumbnail_url: String,
    pub published_at: String,
    pub views: u64,
    pub description: String,
    pub is_short: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionsFeedResponse {
    pub channels: Vec<SubscribedChannel>,
    pub videos: Vec<SubscriptionVideo>,
    pub total: usize,
}

pub struct SubscriptionStore {
    channels: Vec<SubscribedChannel>,
    file_path: PathBuf,
    feed_cache: HashMap<String, (Instant, Vec<SubscriptionVideo>)>,
}

impl SubscriptionStore {
    pub fn load(file_path: PathBuf) -> Self {
        let channels = if file_path.exists() {
            std::fs::read_to_string(&file_path)
                .ok()
                .and_then(|raw| serde_json::from_str::<Vec<SubscribedChannel>>(&raw).ok())
                .unwrap_or_default()
        } else {
            Vec::new()
        };

        Self {
            channels,
            file_path,
            feed_cache: HashMap::new(),
        }
    }

    pub fn list_channels(&self) -> Vec<SubscribedChannel> {
        self.channels.clone()
    }

    pub fn add_channel(&mut self, channel: SubscribedChannel) -> bool {
        if let Some(existing) = self
            .channels
            .iter_mut()
            .find(|c| c.channel_id == channel.channel_id)
        {
            let mut updated = false;
            if existing.avatar_url.is_empty() && !channel.avatar_url.is_empty() {
                existing.avatar_url = channel.avatar_url;
                updated = true;
            }
            if existing.name == existing.channel_id && channel.name != channel.channel_id {
                existing.name = channel.name;
                updated = true;
            }
            if updated && let Err(e) = self.save(&self.file_path) {
                eprintln!("Warning: failed to persist subscriptions: {e}");
            }
            return false;
        }
        self.channels.push(channel);
        if let Err(e) = self.save(&self.file_path) {
            eprintln!("Warning: failed to persist subscriptions: {e}");
        }
        true
    }

    pub fn add_many(&mut self, incoming: Vec<SubscribedChannel>) -> usize {
        let mut added = 0;
        let mut updated = false;
        for ch in incoming {
            if let Some(existing) = self
                .channels
                .iter_mut()
                .find(|c| c.channel_id == ch.channel_id)
            {
                if existing.avatar_url.is_empty() && !ch.avatar_url.is_empty() {
                    existing.avatar_url = ch.avatar_url;
                    updated = true;
                }
                if existing.name == existing.channel_id && ch.name != ch.channel_id {
                    existing.name = ch.name;
                    updated = true;
                }
            } else {
                self.channels.push(ch);
                added += 1;
            }
        }
        if (added > 0 || updated) && let Err(e) = self.save(&self.file_path) {
            eprintln!("Warning: failed to persist subscriptions: {e}");
        }
        added
    }

    pub fn remove_channel(&mut self, channel_id: &str) -> bool {
        let before = self.channels.len();
        self.channels.retain(|c| c.channel_id != channel_id);
        self.feed_cache.remove(channel_id);
        if self.channels.len() != before {
            if let Err(e) = self.save(&self.file_path) {
                eprintln!("Warning: failed to persist subscriptions: {e}");
            }
            true
        } else {
            false
        }
    }

    pub fn get_cached_feed(&self, channel_id: &str) -> Option<&[SubscriptionVideo]> {
        let (ts, vids) = self.feed_cache.get(channel_id)?;
        if ts.elapsed() < FEED_CACHE_TTL {
            Some(vids.as_slice())
        } else {
            None
        }
    }

    pub fn put_cached_feed(&mut self, channel_id: String, videos: Vec<SubscriptionVideo>) {
        if self.feed_cache.len() >= MAX_CACHED_CHANNELS && !self.feed_cache.contains_key(&channel_id)
        {
            // Evict oldest entry to keep RAM strictly bounded
            if let Some(oldest_key) = self
                .feed_cache
                .iter()
                .min_by_key(|(_, (ts, _))| *ts)
                .map(|(k, _)| k.clone())
            {
                self.feed_cache.remove(&oldest_key);
            }
        }
        self.feed_cache.insert(channel_id, (Instant::now(), videos));
    }

    pub fn clear_cache(&mut self) {
        self.feed_cache.clear();
    }

    pub fn find_cached_video(&self, video_id: &str) -> Option<SubscriptionVideo> {
        for (_, vids) in self.feed_cache.values() {
            if let Some(v) = vids.iter().find(|v| v.id == video_id) {
                return Some(v.clone());
            }
        }
        None
    }

    fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(&self.channels).map_err(std::io::Error::other)?;
        let tmp_path = path.with_extension("json.tmp");
        std::fs::write(&tmp_path, json)?;
        std::fs::rename(&tmp_path, path)
    }
}

pub fn now_unix_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn is_valid_channel_id(s: &str) -> bool {
    s.len() == 24
        && s.starts_with("UC")
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Resolve any YouTube channel URL, `@handle`, raw `UC...` channel ID, or video URL
/// into a canonical `SubscribedChannel` (with verified channel ID & official title).
pub async fn resolve_channel(client: &Client, raw_input: &str) -> Result<SubscribedChannel, String> {
    let trimmed = raw_input.trim();
    if trimmed.is_empty() {
        return Err("Please enter a YouTube channel URL, @handle, or channel ID.".to_string());
    }

    // 1. Direct UC... channel ID or /channel/UC... URL
    if let Some(cid) = extract_direct_channel_id(trimmed) {
        let name = fetch_channel_title_from_rss(client, &cid)
            .await
            .unwrap_or_else(|_| cid.clone());
        return Ok(SubscribedChannel {
            url: format!("https://www.youtube.com/channel/{cid}"),
            channel_id: cid,
            name,
            avatar_url: String::new(),
            added_at: now_unix_secs(),
        });
    }

    // 2. Build and strictly validate a YouTube-only URL to prevent SSRF
    let page_url = build_safe_youtube_url(trimmed)?;

    let html = client
        .get(&page_url)
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| format!("Failed to reach YouTube: {e}"))?
        .text()
        .await
        .map_err(|e| format!("Failed to read YouTube response: {e}"))?;

    let cid = extract_channel_id_from_html(&html).ok_or_else(|| {
        "Could not resolve a YouTube Channel ID from that URL/handle. Try pasting the channel URL (e.g. https://www.youtube.com/@3blue1brown) or UC... channel ID.".to_string()
    })?;

    // Verify via official YouTube RSS feed so we get the clean canonical channel title
    let name = fetch_channel_title_from_rss(client, &cid)
        .await
        .ok()
        .filter(|n| !n.is_empty())
        .or_else(|| extract_channel_title_from_html(&html))
        .unwrap_or_else(|| cid.clone());

    Ok(SubscribedChannel {
        url: format!("https://www.youtube.com/channel/{cid}"),
        channel_id: cid,
        name,
        avatar_url: String::new(),
        added_at: now_unix_secs(),
    })
}

pub fn is_allowed_youtube_host(host: &str) -> bool {
    matches!(
        host.to_ascii_lowercase().as_str(),
        "youtube.com" | "www.youtube.com" | "m.youtube.com" | "youtu.be"
    )
}

/// Strictly normalize and validate user-provided channel URLs or handles to YouTube hosts only.
pub fn build_safe_youtube_url(raw_input: &str) -> Result<String, String> {
    let trimmed = raw_input.trim();
    if trimmed.is_empty() {
        return Err("Please enter a YouTube channel URL, @handle, or channel ID.".to_string());
    }

    let candidate = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else if trimmed.starts_with('@') {
        format!("https://www.youtube.com/{trimmed}")
    } else if trimmed.contains("youtube.com/") || trimmed.contains("youtu.be/") {
        format!("https://{trimmed}")
    } else if trimmed.contains("://") {
        return Err("Only YouTube URLs (youtube.com / youtu.be) or @handles are allowed.".to_string());
    } else {
        format!("https://www.youtube.com/@{trimmed}")
    };

    let mut parsed = reqwest::Url::parse(&candidate)
        .map_err(|_| "Invalid YouTube URL or handle.".to_string())?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Only http/https YouTube URLs are allowed.".to_string());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() || parsed.port().is_some() {
        return Err("Invalid YouTube URL.".to_string());
    }
    let Some(host) = parsed.host_str() else {
        return Err("Invalid YouTube URL.".to_string());
    };
    if !is_allowed_youtube_host(host) {
        return Err(
            "Only YouTube URLs (youtube.com, www.youtube.com, m.youtube.com, youtu.be) are allowed."
                .to_string(),
        );
    }
    let _ = parsed.set_scheme("https");
    Ok(parsed.to_string())
}

fn extract_direct_channel_id(input: &str) -> Option<String> {
    if is_valid_channel_id(input) {
        return Some(input.to_string());
    }
    if let Some(idx) = input.find("/channel/") {
        let after = &input[idx + "/channel/".len()..];
        let cand: String = after
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if is_valid_channel_id(&cand) {
            return Some(cand);
        }
    }
    if let Some(idx) = input.find("channel_id=") {
        let after = &input[idx + "channel_id=".len()..];
        let cand: String = after
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect();
        if is_valid_channel_id(&cand) {
            return Some(cand);
        }
    }
    None
}

fn extract_channel_id_from_html(html: &str) -> Option<String> {
    // YouTube embeds canonical channel ID in RSS link, externalId, or browseId
    let markers = [
        "feeds/videos.xml?channel_id=",
        "\"externalId\":\"",
        "\"channelId\":\"",
        "itemprop=\"identifier\" content=\"",
        "/channel/",
    ];
    for marker in markers {
        if let Some(idx) = html.find(marker) {
            let after = &html[idx + marker.len()..];
            let cand: String = after
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .collect();
            if is_valid_channel_id(&cand) {
                return Some(cand);
            }
        }
    }
    None
}

fn extract_channel_title_from_html(html: &str) -> Option<String> {
    let marker = "<meta property=\"og:title\" content=\"";
    if let Some(idx) = html.find(marker) {
        let rest = &html[idx + marker.len()..];
        if let Some(end) = rest.find('"') {
            let title = decode_xml_entities(&rest[..end]);
            if !title.is_empty() && title != "YouTube" {
                return Some(title);
            }
        }
    }
    None
}

async fn fetch_channel_title_from_rss(client: &Client, channel_id: &str) -> Result<String, String> {
    let url = format!("https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}");
    let xml = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("RSS fetch failed: {e}"))?
        .text()
        .await
        .map_err(|e| format!("RSS read failed: {e}"))?;

    // Feed-level <title> comes before the first <entry>
    let header_slice = xml.split("<entry>").next().unwrap_or(&xml);
    extract_tag_text(header_slice, "title")
        .map(|t| decode_xml_entities(&t))
        .ok_or_else(|| "Channel RSS feed missing title".to_string())
}

/// Fetch latest ~15 uploads for a channel via YouTube's official public Atom RSS feed.
pub async fn fetch_channel_feed(
    client: &Client,
    channel: &SubscribedChannel,
) -> Result<Vec<SubscriptionVideo>, String> {
    let url = format!(
        "https://www.youtube.com/feeds/videos.xml?channel_id={}",
        channel.channel_id
    );
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed fetching RSS for {}: {e}", channel.name))?;

    if !resp.status().is_success() {
        return Err(format!(
            "YouTube RSS returned {} for {}",
            resp.status(),
            channel.name
        ));
    }

    let xml = resp
        .text()
        .await
        .map_err(|e| format!("Failed reading RSS body: {e}"))?;

    Ok(parse_youtube_atom_feed(&xml, channel))
}

fn parse_youtube_atom_feed(xml: &str, channel: &SubscribedChannel) -> Vec<SubscriptionVideo> {
    let mut videos = Vec::with_capacity(15);

    for entry in xml.split("<entry>").skip(1) {
        let block = entry.split("</entry>").next().unwrap_or(entry);
        let Some(video_id) = extract_tag_text(block, "yt:videoId") else {
            continue;
        };
        if video_id.len() != 11 {
            continue;
        }

        let title = extract_tag_text(block, "title")
            .map(|s| decode_xml_entities(&s))
            .unwrap_or_else(|| "Untitled Video".to_string());

        let author_name = extract_tag_text(block, "name")
            .map(|s| decode_xml_entities(&s))
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| channel.name.clone());

        let published_at = extract_tag_text(block, "published").unwrap_or_default();

        let description = extract_tag_text(block, "media:description")
            .map(|s| {
                let decoded = decode_xml_entities(&s);
                let compact: String = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
                if compact.chars().count() > 260 {
                    let cut: String = compact.chars().take(260).collect();
                    format!("{cut}…")
                } else {
                    compact
                }
            })
            .unwrap_or_default();

        let views = extract_attr_value(block, "media:statistics", "views")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);

        let is_short = block.contains("/shorts/") || title.to_lowercase().contains("#shorts");

        videos.push(SubscriptionVideo {
            thumbnail_url: format!("https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"),
            id: video_id,
            title,
            channel_id: channel.channel_id.clone(),
            channel: author_name,
            channel_url: channel.url.clone(),
            published_at,
            views,
            description,
            is_short,
        });
    }

    videos
}

/// Parsed import item: either already resolved to a `UC...` channel, or a handle/URL to resolve.
pub enum ParsedImportEntry {
    Resolved(SubscribedChannel),
    NeedsResolve(String),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct JsonImportItem {
    channel_id: Option<String>,
    id: Option<String>,
    name: Option<String>,
    title: Option<String>,
    url: Option<String>,
    href: Option<String>,
    avatar_url: Option<String>,
}

/// Parse pasted import text in ANY of three formats:
/// 1. JSON array from our `youtube.com/feed/channels` console snippet
/// 2. Google Takeout `subscriptions.csv`
/// 3. Plain newline-separated `@handles`, YouTube URLs, or `UC...` channel IDs
pub fn parse_bulk_import(raw_text: &str) -> Vec<ParsedImportEntry> {
    let trimmed = raw_text.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let now = now_unix_secs();

    // 1. Try JSON array first (either objects or strings)
    if trimmed.starts_with('[') {
        if let Ok(items) = serde_json::from_str::<Vec<JsonImportItem>>(trimmed) {
            let mut out = Vec::with_capacity(items.len());
            for item in items {
                let raw_cid = item
                    .channel_id
                    .or(item.id)
                    .or_else(|| item.url.as_deref().and_then(extract_direct_channel_id))
                    .or_else(|| item.href.as_deref().and_then(extract_direct_channel_id));

                let name = item.name.or(item.title).unwrap_or_default().trim().to_string();
                let avatar_url = item.avatar_url.unwrap_or_default().trim().to_string();

                if let Some(cid) = raw_cid.filter(|c| is_valid_channel_id(c.trim())) {
                    let cid = cid.trim().to_string();
                    out.push(ParsedImportEntry::Resolved(SubscribedChannel {
                        url: format!("https://www.youtube.com/channel/{cid}"),
                        name: if name.is_empty() { cid.clone() } else { name },
                        channel_id: cid,
                        avatar_url,
                        added_at: now,
                    }));
                } else if let Some(u) = item.url.or(item.href).filter(|s| !s.trim().is_empty()) {
                    out.push(ParsedImportEntry::NeedsResolve(u.trim().to_string()));
                }
            }
            if !out.is_empty() {
                return out;
            }
        }

        if let Ok(strings) = serde_json::from_str::<Vec<String>>(trimmed) {
            let mut out = Vec::with_capacity(strings.len());
            for s in strings {
                let s = s.trim();
                if s.is_empty() {
                    continue;
                }
                if let Some(cid) = extract_direct_channel_id(s) {
                    out.push(ParsedImportEntry::Resolved(SubscribedChannel {
                        url: format!("https://www.youtube.com/channel/{cid}"),
                        name: cid.clone(),
                        channel_id: cid,
                        avatar_url: String::new(),
                        added_at: now,
                    }));
                } else {
                    out.push(ParsedImportEntry::NeedsResolve(s.to_string()));
                }
            }
            if !out.is_empty() {
                return out;
            }
        }
    }

    // 2. Fallback: CSV or newline-separated URLs / @handles / UC... IDs
    let mut out = Vec::new();
    for line in trimmed.lines() {
        let line = line.trim();
        if line.is_empty() || line.to_lowercase().starts_with("channel id,") {
            continue;
        }

        let fields = split_csv_line(line);
        if fields.len() >= 3 && is_valid_channel_id(fields[0].trim()) {
            let cid = fields[0].trim().to_string();
            let url = fields[1].trim();
            let name = fields[2].trim();
            out.push(ParsedImportEntry::Resolved(SubscribedChannel {
                url: if url.starts_with("http") {
                    url.to_string()
                } else {
                    format!("https://www.youtube.com/channel/{cid}")
                },
                channel_id: cid.clone(),
                name: if name.is_empty() { cid } else { name.to_string() },
                avatar_url: String::new(),
                added_at: now,
            }));
        } else if let Some(cid) = extract_direct_channel_id(line) {
            out.push(ParsedImportEntry::Resolved(SubscribedChannel {
                url: format!("https://www.youtube.com/channel/{cid}"),
                name: cid.clone(),
                channel_id: cid,
                avatar_url: String::new(),
                added_at: now,
            }));
        } else if line.starts_with('@')
            || line.contains("youtube.com/")
            || line.contains("youtu.be/")
        {
            out.push(ParsedImportEntry::NeedsResolve(line.to_string()));
        }
    }

    out
}

fn split_csv_line(line: &str) -> Vec<String> {
    let mut fields = Vec::with_capacity(4);
    let mut current = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '"' => {
                if in_quotes && chars.peek() == Some(&'"') {
                    chars.next();
                    current.push('"');
                } else {
                    in_quotes = !in_quotes;
                }
            }
            ',' if !in_quotes => {
                fields.push(std::mem::take(&mut current));
            }
            _ => current.push(ch),
        }
    }
    fields.push(current);
    fields
}

fn extract_tag_text(xml: &str, tag: &str) -> Option<String> {
    let open = format!("<{tag}>");
    let open_attr = format!("<{tag} ");
    let close = format!("</{tag}>");

    let start_idx = if let Some(i) = xml.find(&open) {
        i + open.len()
    } else {
        let i = xml.find(&open_attr)?;
        let rest = &xml[i..];
        let gt = rest.find('>')?;
        i + gt + 1
    };

    let rest = &xml[start_idx..];
    let end = rest.find(&close)?;
    Some(rest[..end].trim().to_string())
}

fn extract_attr_value(xml: &str, tag: &str, attr: &str) -> Option<String> {
    let marker = format!("<{tag}");
    let start = xml.find(&marker)?;
    let rest = &xml[start..];
    let end = rest.find('>')?;
    let tag_slice = &rest[..end];
    let attr_marker = format!("{attr}=\"");
    let a_start = tag_slice.find(&attr_marker)? + attr_marker.len();
    let a_rest = &tag_slice[a_start..];
    let a_end = a_rest.find('"')?;
    Some(a_rest[..a_end].to_string())
}

fn decode_xml_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&#x27;", "'")
}

/// Zero-API-key YouTube channel search using YouTube's official Channel-filtered results
/// (`sp=EgIQAg%3D%3D`). Parses `channelRenderer` entries cleanly from `ytInitialData`.
pub async fn search_youtube_channels(
    client: &Client,
    query: &str,
) -> Result<Vec<ChannelSearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let encoded_q = crate::google_oauth::percent_encode(trimmed);
    let url = format!(
        "https://www.youtube.com/results?search_query={encoded_q}&sp=EgIQAg%253D%253D"
    );

    let html = client
        .get(&url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        )
        .header("Accept-Language", "en-US,en;q=0.9")
        .send()
        .await
        .map_err(|e| format!("Failed reaching YouTube search: {e}"))?
        .text()
        .await
        .map_err(|e| format!("Failed reading YouTube search response: {e}"))?;

    let marker = "var ytInitialData = ";
    let Some(start_idx) = html.find(marker) else {
        return Ok(Vec::new());
    };
    let rest = &html[start_idx + marker.len()..];
    let Some(end_idx) = rest.find(";</script>") else {
        return Ok(Vec::new());
    };

    let json_val: serde_json::Value = serde_json::from_str(&rest[..end_idx])
        .map_err(|e| format!("Failed parsing YouTube search data: {e}"))?;

    let mut out = Vec::with_capacity(12);
    collect_channel_renderers(&json_val, &mut out);
    Ok(out)
}

fn collect_channel_renderers(val: &serde_json::Value, out: &mut Vec<ChannelSearchResult>) {
    if out.len() >= 12 {
        return;
    }
    match val {
        serde_json::Value::Object(map) => {
            if let Some(cr) = map.get("channelRenderer")
                && let Some(cid) = cr
                    .get("channelId")
                    .and_then(|v| v.as_str())
                    .filter(|s| is_valid_channel_id(s))
                && !out.iter().any(|c| c.channel_id == cid)
            {
                let name = cr
                    .get("title")
                    .and_then(|v| v.get("simpleText"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(cid)
                    .trim()
                    .to_string();

                let sub_text = cr
                    .get("subscriberCountText")
                    .and_then(|v| v.get("simpleText"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();

                let vid_text = cr
                    .get("videoCountText")
                    .and_then(|v| v.get("simpleText"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim()
                    .to_string();

                // YouTube puts @handle in subscriberCountText and "X subscribers" in videoCountText
                let (handle, subscribers) = if sub_text.starts_with('@') {
                    (sub_text, vid_text)
                } else {
                    (String::new(), sub_text)
                };

                let mut avatar_url = cr
                    .get("thumbnail")
                    .and_then(|v| v.get("thumbnails"))
                    .and_then(|v| v.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|t| t.get("url"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();
                if avatar_url.starts_with("//") {
                    avatar_url = format!("https:{avatar_url}");
                }

                out.push(ChannelSearchResult {
                    url: format!("https://www.youtube.com/channel/{cid}"),
                    channel_id: cid.to_string(),
                    name,
                    handle,
                    subscribers,
                    avatar_url,
                });
            }
            for v in map.values() {
                collect_channel_renderers(v, out);
                if out.len() >= 12 {
                    break;
                }
            }
        }
        serde_json::Value::Array(arr) => {
            for v in arr {
                collect_channel_renderers(v, out);
                if out.len() >= 12 {
                    break;
                }
            }
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_ssrf_and_allows_youtube_hosts_only() {
        assert!(build_safe_youtube_url("http://127.0.0.1:3001/api/health").is_err());
        assert!(build_safe_youtube_url("http://169.254.169.254/latest/meta-data/").is_err());
        assert!(build_safe_youtube_url("https://evil.example.com/@3blue1brown").is_err());
        assert!(build_safe_youtube_url("https://user:pass@www.youtube.com/@3blue1brown").is_err());
        assert!(build_safe_youtube_url("https://www.youtube.com:8443/@3blue1brown").is_err());
        assert!(build_safe_youtube_url("file:///etc/passwd").is_err());

        assert_eq!(
            build_safe_youtube_url("@3blue1brown").unwrap(),
            "https://www.youtube.com/@3blue1brown"
        );
        assert_eq!(
            build_safe_youtube_url("http://youtube.com/@Fireship").unwrap(),
            "https://youtube.com/@Fireship"
        );
    }

    #[test]
    fn parses_bulk_import_json_and_csv() {
        let csv = "Channel Id,Channel Url,Channel Title\nUCYO_jab_esuFRV4b17AJtAw,http://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw,3Blue1Brown\n";
        let entries = parse_bulk_import(csv);
        assert_eq!(entries.len(), 1);
        match &entries[0] {
            ParsedImportEntry::Resolved(ch) => {
                assert_eq!(ch.channel_id, "UCYO_jab_esuFRV4b17AJtAw");
                assert_eq!(ch.name, "3Blue1Brown");
            }
            _ => panic!("expected resolved CSV channel"),
        }

        let json = r#"[{"channelId":"UCsBjURrPoezykLs9EqgamOA","name":"Fireship","avatarUrl":"https://yt3.ggpht.com/a.jpg"}]"#;
        let entries = parse_bulk_import(json);
        assert_eq!(entries.len(), 1);
        match &entries[0] {
            ParsedImportEntry::Resolved(ch) => {
                assert_eq!(ch.channel_id, "UCsBjURrPoezykLs9EqgamOA");
                assert_eq!(ch.avatar_url, "https://yt3.ggpht.com/a.jpg");
            }
            _ => panic!("expected resolved JSON channel"),
        }
    }

    #[test]
    fn parses_youtube_atom_feed_and_flags_shorts() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
        <feed>
          <entry>
            <yt:videoId>4XpnKHJAok8</yt:videoId>
            <title>Tech Talk: Linus Torvalds on git</title>
            <author><name>Google</name></author>
            <published>2026-12-01T10:00:00+00:00</published>
            <media:group>
              <media:description>Deep dive into git</media:description>
              <media:community><media:statistics views="12345"/></media:community>
            </media:group>
          </entry>
          <entry>
            <yt:videoId>dQw4w9WgXcQ</yt:videoId>
            <title>Quick clip #shorts</title>
            <link rel="alternate" href="https://www.youtube.com/shorts/dQw4w9WgXcQ"/>
            <author><name>Google</name></author>
            <published>2026-12-02T10:00:00+00:00</published>
          </entry>
        </feed>"#;
        let ch = SubscribedChannel {
            channel_id: "UCYO_jab_esuFRV4b17AJtAw".to_string(),
            name: "Google".to_string(),
            url: "https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw".to_string(),
            avatar_url: String::new(),
            added_at: 0,
        };
        let vids = parse_youtube_atom_feed(xml, &ch);
        assert_eq!(vids.len(), 2);
        assert_eq!(vids[0].id, "4XpnKHJAok8");
        assert_eq!(vids[0].views, 12345);
        assert!(!vids[0].is_short);
        assert!(vids[1].is_short);
    }

    #[test]
    fn backfills_avatar_on_resync_and_persists_atomically() {
        let tmp = std::env::temp_dir().join(format!("mytube-subs-test-{}.json", now_unix_secs()));
        let _ = std::fs::remove_file(&tmp);
        let mut store = SubscriptionStore::load(tmp.clone());
        let first = SubscribedChannel {
            channel_id: "UCYO_jab_esuFRV4b17AJtAw".to_string(),
            name: "3Blue1Brown".to_string(),
            url: "https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw".to_string(),
            avatar_url: String::new(),
            added_at: 1,
        };
        assert!(store.add_channel(first));

        let enriched = SubscribedChannel {
            channel_id: "UCYO_jab_esuFRV4b17AJtAw".to_string(),
            name: "3Blue1Brown".to_string(),
            url: "https://www.youtube.com/channel/UCYO_jab_esuFRV4b17AJtAw".to_string(),
            avatar_url: "https://yt3.ggpht.com/3b1b.jpg".to_string(),
            added_at: 2,
        };
        assert_eq!(store.add_many(vec![enriched]), 0);
        let reloaded = SubscriptionStore::load(tmp.clone());
        assert_eq!(reloaded.list_channels()[0].avatar_url, "https://yt3.ggpht.com/3b1b.jpg");
        let _ = std::fs::remove_file(&tmp);
    }
}
