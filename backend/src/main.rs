mod catalog;
mod google_oauth;
mod hn_gate;
mod metrics;
mod models;
mod subscriptions;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use axum::extract::{Path, Query, Request, State};
use axum::http::{HeaderValue, Method, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Redirect, Response};
use axum::routing::{delete, get, post};
use axum::{Json, Router};
use serde::Deserialize;
use tokio::sync::Mutex;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::services::{ServeDir, ServeFile};
use tower_http::set_header::SetResponseHeaderLayer;

use crate::catalog::Catalog;
use crate::google_oauth::{
    GoogleOAuthConfig, OAuthStateStore, build_authorize_url, exchange_and_fetch_subscriptions,
    load_dotenv_if_present, percent_encode,
};
use crate::hn_gate::{
    BoundedGateCache, HN_GATE_MIN_RECOMMENDATIONS, HN_GATE_MIN_YEARS, build_video_from_gate,
    extract_youtube_id, verify_video_hn_gate,
};
use crate::metrics::read_process_metrics;
use crate::models::{
    SystemStatsResponse, VerifyRequest, VideoDetailResponse, VideoQueryParams, VideosListResponse,
};
use crate::subscriptions::{
    ParsedImportEntry, SubscribedChannel, SubscriptionStore, SubscriptionVideo,
    SubscriptionsFeedResponse, fetch_channel_feed, is_valid_channel_id, now_unix_secs,
    parse_bulk_import, resolve_channel, search_youtube_channels,
};

/// Embed the curated verified catalog directly into the binary at compile time
/// so the server starts instantaneously with zero extra disk I/O.
const EMBEDDED_VIDEOS_JSON: &str = include_str!("../data/videos.json");

struct AppState {
    catalog: RwLock<Catalog>,
    gate_cache: Mutex<BoundedGateCache>,
    subscriptions: Mutex<SubscriptionStore>,
    oauth_config: Option<GoogleOAuthConfig>,
    oauth_redirect_uri: String,
    oauth_states: Mutex<OAuthStateStore>,
    http_client: reqwest::Client,
    started_at: Instant,
}

fn main() {
    // Load .env before creating Tokio runtime (single-threaded startup)
    load_dotenv_if_present();

    // Strictly single-threaded Tokio event loop: minimal OS thread stacks,
    // minimal RAM footprint, and near-zero idle CPU.
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("failed to build current_thread tokio runtime");

    rt.block_on(async_main());
}

async fn async_main() {
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(3001);

    let user_data_path = std::env::var("MYTUBE_USER_DATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("data/user_videos.json"));

    let subs_data_path = std::env::var("MYTUBE_SUBS_DATA")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("data/subscriptions.json"));

    let catalog = Catalog::load(EMBEDDED_VIDEOS_JSON, user_data_path)
        .expect("Failed to load embedded HN video catalog");

    let subscriptions = SubscriptionStore::load(subs_data_path);
    let video_count = catalog.len();

    // Minimal connection-pooled HTTP client for live HN Algolia & YouTube oEmbed/RSS checks.
    // Custom redirect policy blocks redirects to non-public / off-allowlist internal hosts.
    let http_client = reqwest::Client::builder()
        .user_agent("MyTube-Rust/0.1 (+https://news.ycombinator.com)")
        .timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(2)
        .pool_idle_timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                return attempt.error("too many redirects");
            }
            let host = attempt
                .url()
                .host_str()
                .unwrap_or("")
                .to_ascii_lowercase();
            let allowed = matches!(
                host.as_str(),
                "youtube.com"
                    | "www.youtube.com"
                    | "m.youtube.com"
                    | "youtu.be"
                    | "hn.algolia.com"
                    | "oauth2.googleapis.com"
                    | "www.googleapis.com"
            );
            if allowed && attempt.url().scheme() == "https" {
                attempt.follow()
            } else {
                attempt.error("blocked redirect to disallowed host")
            }
        }))
        .build()
        .expect("Failed to construct HTTP client");

    let oauth_config = GoogleOAuthConfig::from_env(port);
    let oauth_redirect_uri = oauth_config
        .as_ref()
        .map(|c| c.redirect_uri.clone())
        .unwrap_or_else(|| GoogleOAuthConfig::default_redirect_uri(port));
    let oauth_enabled = oauth_config.is_some();

    let state = Arc::new(AppState {
        catalog: RwLock::new(catalog),
        gate_cache: Mutex::new(BoundedGateCache::new()),
        subscriptions: Mutex::new(subscriptions),
        oauth_config,
        oauth_redirect_uri,
        oauth_states: Mutex::new(OAuthStateStore::new()),
        http_client,
        started_at: Instant::now(),
    });

    let api_router = Router::new()
        .route("/videos", get(list_videos))
        .route("/videos/{id}", get(get_video_detail))
        .route("/videos/{id}/refresh", post(refresh_video_hn))
        .route("/verify", post(verify_hn_gate))
        .route("/auth/google/status", get(google_auth_status))
        .route("/auth/google/start", get(google_auth_start))
        .route("/auth/google/callback", get(google_auth_callback))
        .route("/channels/search", get(search_channels))
        .route("/subscriptions", get(list_subscriptions).post(add_subscription))
        .route("/subscriptions/import", post(import_subscriptions))
        .route("/subscriptions/feed", get(get_subscriptions_feed))
        .route("/subscriptions/videos/{id}", get(get_subscription_video))
        .route("/subscriptions/{channel_id}", delete(remove_subscription))
        .route("/stats", get(get_stats))
        .route("/health", get(health_check))
        .with_state(state);

    // Restrict CORS to local MyTube origins, optional MYTUBE_ALLOWED_ORIGINS, and Chrome extensions
    let extra_origins: Vec<String> = std::env::var("MYTUBE_ALLOWED_ORIGINS")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let cors_layer = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(move |origin: &HeaderValue, _| {
            let Ok(o) = origin.to_str() else {
                return false;
            };
            if o.starts_with("http://localhost:")
                || o.starts_with("http://127.0.0.1:")
                || o == "http://localhost"
                || o == "http://127.0.0.1"
                || o.starts_with("chrome-extension://")
            {
                return true;
            }
            extra_origins.iter().any(|allowed| allowed == o)
        }))
        .allow_methods([Method::GET, Method::POST, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE]);

    // Serve compiled Vite frontend from ./dist or ../dist if present
    let dist_dir = resolve_dist_dir();
    let mut app = Router::new()
        .nest("/api", api_router)
        .layer(CompressionLayer::new())
        .layer(cors_layer);

    if let Some(dir) = dist_dir.clone() {
        let index_file = dir.join("index.html");
        let assets_dir = dir.join("assets");

        if assets_dir.exists() {
            let immutable_assets = Router::new()
                .nest_service("/assets", ServeDir::new(assets_dir))
                .layer(SetResponseHeaderLayer::overriding(
                    header::CACHE_CONTROL,
                    HeaderValue::from_static("public, max-age=31536000, immutable"),
                ));
            app = app.merge(immutable_assets);
        }

        let spa_service = ServeDir::new(&dir).not_found_service(ServeFile::new(index_file));
        app = app.fallback_service(spa_service);
    }

    // Redirect browser requests on numeric IP `127.0.0.1` to `localhost` because
    // YouTube's embed player rejects numeric IP Referer headers ("This video is unavailable").
    app = app.layer(middleware::from_fn(redirect_ip_to_localhost));

    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Failed to bind TCP listener");

    let m = read_process_metrics();
    println!(
        "MyTube Rust server listening on http://localhost:{port} | {video_count} verified HN videos | Google OAuth={} | runtime=single-thread | RSS={:.1} MB",
        if oauth_enabled { "enabled" } else { "unconfigured" },
        m.rss_mb
    );
    if let Some(dir) = dist_dir {
        println!("Serving frontend SPA from {}", dir.display());
    } else {
        println!("API-only mode (no dist/ directory found — use Vite dev server or run `pnpm build`)");
    }

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("Server error");
}

async fn redirect_ip_to_localhost(req: Request, next: Next) -> Response {
    let path = req.uri().path();
    if !path.starts_with("/api/")
        && let Some(host) = req.headers().get(header::HOST).and_then(|v| v.to_str().ok())
        && let Some(rest) = host.strip_prefix("127.0.0.1")
    {
        let path_and_query = req
            .uri()
            .path_and_query()
            .map(|pq| pq.as_str())
            .unwrap_or("/");
        let target = format!("http://localhost{rest}{path_and_query}");
        return Redirect::temporary(&target).into_response();
    }
    next.run(req).await
}

fn resolve_dist_dir() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("MYTUBE_DIST_DIR") {
        let p = PathBuf::from(custom);
        if p.join("index.html").exists() {
            return Some(p);
        }
    }
    let candidates = [PathBuf::from("dist"), PathBuf::from("../dist")];
    candidates.into_iter().find(|c| c.join("index.html").exists())
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    println!("Shutting down MyTube Rust server cleanly...");
}

async fn health_check(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let m = read_process_metrics();
    let count = state.catalog.read().map(|c| c.len()).unwrap_or(0);
    Json(serde_json::json!({
        "status": "ok",
        "videos": count,
        "rssMb": m.rss_mb,
        "cpuTimeMs": m.cpu_time_ms,
        "uptimeSecs": state.started_at.elapsed().as_secs()
    }))
}

async fn list_videos(
    State(state): State<Arc<AppState>>,
    Query(params): Query<VideoQueryParams>,
) -> impl IntoResponse {
    let catalog = state.catalog.read().expect("catalog lock poisoned");
    let videos = catalog.query(&params);
    let total = videos.len();
    Json(VideosListResponse { total, videos })
}

async fn get_video_detail(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let catalog = state.catalog.read().expect("catalog lock poisoned");
    match catalog.get(&id) {
        Some(video) => {
            let related = catalog.related(&id, 14);
            (
                StatusCode::OK,
                Json(serde_json::to_value(VideoDetailResponse {
                    video: video.clone(),
                    related,
                })
                .unwrap()),
            )
        }
        None => (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": "Video not found in MyTube's HN-verified catalog."
            })),
        ),
    }
}

async fn refresh_video_hn(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let existing = {
        let catalog = state.catalog.read().expect("catalog lock poisoned");
        catalog.get(&id).cloned()
    };

    let Some(mut video) = existing else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({ "error": "Video not found in catalog." })),
        );
    };

    match verify_video_hn_gate(&state.http_client, &id, true).await {
        Ok(res) => {
            if res.hn_total_recommendations > 0 {
                video.hn_story_count = res.hn_story_count.max(video.hn_story_count);
                video.hn_comment_mentions = res.hn_comment_mentions.max(video.hn_comment_mentions);
                video.hn_total_recommendations = video.hn_story_count + video.hn_comment_mentions;
                video.hn_total_points = res.hn_total_points.max(video.hn_total_points);
                video.hn_total_discussion_comments =
                    res.hn_total_discussion_comments.max(video.hn_total_discussion_comments);
                if !res.years_recommended.is_empty() {
                    let mut merged = video.years_recommended.clone();
                    merged.extend(res.years_recommended);
                    merged.sort_unstable();
                    merged.dedup();
                    if let (Some(&y0), Some(&y1)) = (merged.first(), merged.last()) {
                        video.year_span = (y1 - y0) + 1;
                    }
                    video.years_recommended = merged;
                }
                if !res.top_threads.is_empty() {
                    video.top_threads = res.top_threads;
                }
                if !res.notable_comments.is_empty() {
                    video.notable_comments = res.notable_comments;
                }

                let mut catalog = state.catalog.write().expect("catalog lock poisoned");
                let persist = video.user_added;
                catalog.upsert_video(video.clone(), persist);
            }
            (StatusCode::OK, Json(serde_json::to_value(video).unwrap()))
        }
        Err(err) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({ "error": err })),
        ),
    }
}

async fn verify_hn_gate(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<VerifyRequest>,
) -> impl IntoResponse {
    let Some(video_id) = extract_youtube_id(&payload.input) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "error": "Please enter a valid YouTube URL or 11-character YouTube video ID."
            })),
        );
    };

    let already_in_catalog = {
        let catalog = state.catalog.read().expect("catalog lock poisoned");
        catalog.contains(&video_id)
    };

    let cached = {
        let mut cache = state.gate_cache.lock().await;
        cache.get(&video_id)
    };

    let mut result = match cached {
        Some(mut c) => {
            c.already_in_catalog = already_in_catalog;
            c
        }
        None => match verify_video_hn_gate(&state.http_client, &video_id, already_in_catalog).await
        {
            Ok(res) => {
                let mut cache = state.gate_cache.lock().await;
                cache.insert(video_id.clone(), res.clone());
                res
            }
            Err(err) => {
                return (
                    StatusCode::BAD_GATEWAY,
                    Json(serde_json::json!({ "error": err })),
                );
            }
        },
    };

    if result.qualified && payload.add_if_qualified {
        if already_in_catalog {
            let catalog = state.catalog.read().expect("catalog lock poisoned");
            result.added_video = catalog.get(&video_id).cloned();
        } else {
            let new_video = build_video_from_gate(&result, payload.category);
            let mut catalog = state.catalog.write().expect("catalog lock poisoned");
            catalog.upsert_video(new_video.clone(), true);
            result.added_video = Some(new_video);
            result.already_in_catalog = true;
        }
    }

    (StatusCode::OK, Json(serde_json::to_value(result).unwrap()))
}

async fn get_stats(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let m = read_process_metrics();
    let catalog = state.catalog.read().expect("catalog lock poisoned");
    let (total_recommendations, earliest_year, latest_year) = catalog.summary_metrics();

    Json(SystemStatsResponse {
        total_videos: catalog.len(),
        total_recommendations,
        earliest_year,
        latest_year,
        categories: catalog.categories(),
        top_channels: catalog.top_channels(12),
        rss_mb: m.rss_mb,
        cpu_time_ms: m.cpu_time_ms,
        uptime_secs: state.started_at.elapsed().as_secs(),
        runtime_mode: "Rust / Tokio single-thread",
        gate_min_years: HN_GATE_MIN_YEARS,
        gate_min_recommendations: HN_GATE_MIN_RECOMMENDATIONS,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AddSubscriptionRequest {
    #[serde(default)]
    input: String,
    channel_id: Option<String>,
    name: Option<String>,
    avatar_url: Option<String>,
}

#[derive(Deserialize)]
struct ChannelSearchQuery {
    q: Option<String>,
}

async fn search_channels(
    State(state): State<Arc<AppState>>,
    Query(query): Query<ChannelSearchQuery>,
) -> impl IntoResponse {
    let q = query.q.unwrap_or_default();
    if q.trim().len() < 2 {
        return (
            StatusCode::OK,
            Json(serde_json::json!({ "channels": [] })),
        );
    }

    match search_youtube_channels(&state.http_client, &q).await {
        Ok(channels) => (
            StatusCode::OK,
            Json(serde_json::json!({ "channels": channels })),
        ),
        Err(err) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({ "error": err })),
        ),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportSubscriptionsRequest {
    #[serde(alias = "csv")]
    data: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SubscriptionFeedQuery {
    channel_id: Option<String>,
    q: Option<String>,
    #[serde(default)]
    hide_shorts: bool,
    #[serde(default)]
    refresh: bool,
}

async fn list_subscriptions(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let store = state.subscriptions.lock().await;
    let channels = store.list_channels();
    Json(serde_json::json!({
        "channels": channels,
        "total": channels.len()
    }))
}

async fn add_subscription(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<AddSubscriptionRequest>,
) -> impl IntoResponse {
    let channel = if let Some(cid) = payload
        .channel_id
        .as_deref()
        .map(str::trim)
        .filter(|s| is_valid_channel_id(s))
    {
        SubscribedChannel {
            channel_id: cid.to_string(),
            name: payload
                .name
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| cid.to_string()),
            url: format!("https://www.youtube.com/channel/{cid}"),
            avatar_url: payload.avatar_url.unwrap_or_default(),
            added_at: now_unix_secs(),
        }
    } else {
        match resolve_channel(&state.http_client, &payload.input).await {
            Ok(ch) => ch,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({ "error": err })),
                );
            }
        }
    };

    // Pre-fetch RSS feed once so the channel shows videos immediately
    let fetched_videos = fetch_channel_feed(&state.http_client, &channel)
        .await
        .unwrap_or_default();

    let mut store = state.subscriptions.lock().await;
    let added = store.add_channel(channel.clone());
    store.put_cached_feed(channel.channel_id.clone(), fetched_videos.clone());

    (
        StatusCode::OK,
        Json(serde_json::json!({
            "channel": channel,
            "added": added,
            "videoCount": fetched_videos.len()
        })),
    )
}

async fn import_subscriptions(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<ImportSubscriptionsRequest>,
) -> impl IntoResponse {
    let parsed = parse_bulk_import(&payload.data);
    if parsed.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "error": "No valid YouTube channels found. Paste JSON from youtube.com/feed/channels, Google Takeout subscriptions.csv, or a list of @handles / channel URLs."
            })),
        );
    }

    let mut ready = Vec::new();
    let mut to_resolve = Vec::new();
    for entry in parsed {
        match entry {
            ParsedImportEntry::Resolved(ch) => ready.push(ch),
            ParsedImportEntry::NeedsResolve(input) => to_resolve.push(input),
        }
    }

    // Resolve any @handle / URL entries in small bounded batches (4 at a time)
    // to keep RAM & CPU usage flat. Cap at 60 un-resolved handles per request.
    let mut failed = 0usize;
    for chunk in to_resolve.into_iter().take(60).collect::<Vec<_>>().chunks(4) {
        let mut handles = Vec::with_capacity(chunk.len());
        for raw in chunk {
            let client = state.http_client.clone();
            let raw_owned = raw.clone();
            handles.push(tokio::spawn(async move {
                resolve_channel(&client, &raw_owned).await
            }));
        }
        for h in handles {
            match h.await {
                Ok(Ok(ch)) => ready.push(ch),
                _ => failed += 1,
            }
        }
    }

    if ready.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({
                "error": "Could not resolve any YouTube channels from the pasted data."
            })),
        );
    }

    let mut store = state.subscriptions.lock().await;
    let added = store.add_many(ready);
    let total = store.list_channels().len();

    (
        StatusCode::OK,
        Json(serde_json::json!({
            "added": added,
            "failed": failed,
            "total": total,
            "channels": store.list_channels()
        })),
    )
}

async fn remove_subscription(
    State(state): State<Arc<AppState>>,
    Path(channel_id): Path<String>,
) -> impl IntoResponse {
    let mut store = state.subscriptions.lock().await;
    let removed = store.remove_channel(&channel_id);
    Json(serde_json::json!({
        "removed": removed,
        "channelId": channel_id
    }))
}

async fn get_subscriptions_feed(
    State(state): State<Arc<AppState>>,
    Query(params): Query<SubscriptionFeedQuery>,
) -> impl IntoResponse {
    let channels = {
        let mut store = state.subscriptions.lock().await;
        if params.refresh {
            store.clear_cache();
        }
        store.list_channels()
    };

    let target_channels: Vec<_> = match params.channel_id.as_deref().filter(|s| !s.is_empty()) {
        Some(cid) => channels
            .iter()
            .filter(|c| c.channel_id == cid)
            .cloned()
            .collect(),
        None => channels.clone(),
    };

    // Split into cached vs uncached to avoid redundant network work
    let mut all_videos: Vec<SubscriptionVideo> = Vec::new();
    let mut to_fetch = Vec::new();

    {
        let store = state.subscriptions.lock().await;
        for ch in &target_channels {
            if let Some(cached) = store.get_cached_feed(&ch.channel_id) {
                all_videos.extend_from_slice(cached);
            } else {
                to_fetch.push(ch.clone());
            }
        }
    }

    // Bounded concurrency (4 channels per wave) to keep RAM & CPU usage minimal
    for chunk in to_fetch.chunks(4) {
        let mut handles = Vec::with_capacity(chunk.len());
        for ch in chunk {
            let client = state.http_client.clone();
            let ch_owned = ch.clone();
            handles.push(tokio::spawn(async move {
                let res = fetch_channel_feed(&client, &ch_owned).await;
                (ch_owned.channel_id, res)
            }));
        }

        let mut fetched_batch = Vec::with_capacity(handles.len());
        for h in handles {
            if let Ok((cid, Ok(vids))) = h.await {
                fetched_batch.push((cid, vids));
            }
        }

        let mut store = state.subscriptions.lock().await;
        for (cid, vids) in fetched_batch {
            all_videos.extend(vids.iter().cloned());
            store.put_cached_feed(cid, vids);
        }
    }

    // Apply optional Shorts filter and search query
    let q_terms: Vec<String> = params
        .q
        .as_deref()
        .unwrap_or("")
        .trim()
        .to_lowercase()
        .split_whitespace()
        .map(str::to_string)
        .collect();

    if params.hide_shorts || !q_terms.is_empty() {
        all_videos.retain(|v| {
            if params.hide_shorts && v.is_short {
                return false;
            }
            if !q_terms.is_empty() {
                let hay = format!("{} {} {}", v.title, v.channel, v.description).to_lowercase();
                for term in &q_terms {
                    if !hay.contains(term.as_str()) {
                        return false;
                    }
                }
            }
            true
        });
    }

    // Sort newest first (ISO-8601 RFC3339 timestamps compare lexicographically!)
    all_videos.sort_by(|a, b| b.published_at.cmp(&a.published_at));

    let total = all_videos.len();
    Json(SubscriptionsFeedResponse {
        channels,
        videos: all_videos,
        total,
    })
}

async fn get_subscription_video(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
) -> impl IntoResponse {
    let store = state.subscriptions.lock().await;
    if let Some(video) = store.find_cached_video(&id) {
        return (StatusCode::OK, Json(serde_json::to_value(video).unwrap()));
    }
    (
        StatusCode::NOT_FOUND,
        Json(serde_json::json!({ "error": "Video not found in your subscriptions feed cache." })),
    )
}

#[derive(Deserialize)]
struct GoogleCallbackQuery {
    code: Option<String>,
    state: Option<String>,
    error: Option<String>,
}

async fn google_auth_status(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(serde_json::json!({
        "configured": state.oauth_config.is_some(),
        "redirectUri": state.oauth_redirect_uri,
        "scope": "https://www.googleapis.com/auth/youtube.readonly"
    }))
}

async fn google_auth_start(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    let Some(ref cfg) = state.oauth_config else {
        return Redirect::temporary(
            "/?tab=subscriptions&syncError=Google+OAuth+is+not+configured+yet.+Add+GOOGLE_CLIENT_ID+and+GOOGLE_CLIENT_SECRET+to+.env",
        );
    };

    let csrf_state = {
        let mut store = state.oauth_states.lock().await;
        store.issue_state()
    };

    let auth_url = build_authorize_url(cfg, &csrf_state);
    Redirect::temporary(&auth_url)
}

async fn google_auth_callback(
    State(state): State<Arc<AppState>>,
    Query(query): Query<GoogleCallbackQuery>,
) -> impl IntoResponse {
    if let Some(err) = query.error {
        let msg = percent_encode(&format!("Google sign-in cancelled or failed: {err}"));
        return Redirect::temporary(&format!("/?tab=subscriptions&syncError={msg}"));
    }

    let Some(ref cfg) = state.oauth_config else {
        return Redirect::temporary(
            "/?tab=subscriptions&syncError=Google+OAuth+is+not+configured",
        );
    };

    let valid_state = match query.state.as_deref() {
        Some(s) => {
            let mut store = state.oauth_states.lock().await;
            store.consume_state(s)
        }
        None => false,
    };
    if !valid_state {
        return Redirect::temporary(
            "/?tab=subscriptions&syncError=Invalid+or+expired+OAuth+session.+Please+try+again.",
        );
    }

    let Some(code) = query.code.as_deref().filter(|c| !c.is_empty()) else {
        return Redirect::temporary(
            "/?tab=subscriptions&syncError=Missing+authorization+code+from+Google.",
        );
    };

    match exchange_and_fetch_subscriptions(&state.http_client, cfg, code).await {
        Ok(channels) => {
            let fetched_count = channels.len();
            let mut store = state.subscriptions.lock().await;
            let added = store.add_many(channels);
            let total = store.list_channels().len();
            Redirect::temporary(&format!(
                "/?tab=subscriptions&synced={added}&fetched={fetched_count}&total={total}"
            ))
        }
        Err(err) => {
            let msg = percent_encode(&err);
            Redirect::temporary(&format!("/?tab=subscriptions&syncError={msg}"))
        }
    }
}
