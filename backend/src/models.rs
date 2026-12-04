use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HnThread {
    pub id: String,
    pub title: String,
    pub points: u32,
    pub num_comments: u32,
    pub year: u16,
    pub author: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HnCommentExcerpt {
    pub id: String,
    pub story_id: String,
    pub story_title: String,
    pub author: String,
    pub year: u16,
    pub excerpt: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HnVideo {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub channel_url: String,
    pub thumbnail_url: String,
    pub duration_seconds: u32,
    pub upload_year: u16,
    pub category: String,
    pub tags: Vec<String>,
    pub summary: String,
    pub hn_story_count: u32,
    pub hn_comment_mentions: u32,
    pub hn_total_recommendations: u32,
    pub hn_total_points: u32,
    pub hn_total_discussion_comments: u32,
    pub years_recommended: Vec<u16>,
    pub year_span: u16,
    pub top_threads: Vec<HnThread>,
    pub notable_comments: Vec<HnCommentExcerpt>,
    #[serde(default)]
    pub user_added: bool,
}

/// Compact representation returned in list/related endpoints to minimize JSON payload,
/// serialization CPU, and browser memory.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HnVideoSummary {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub channel_url: String,
    pub thumbnail_url: String,
    pub duration_seconds: u32,
    pub upload_year: u16,
    pub category: String,
    pub tags: Vec<String>,
    pub summary: String,
    pub hn_story_count: u32,
    pub hn_comment_mentions: u32,
    pub hn_total_recommendations: u32,
    pub hn_total_points: u32,
    pub hn_total_discussion_comments: u32,
    pub years_recommended: Vec<u16>,
    pub year_span: u16,
    pub user_added: bool,
    pub perennial_score: f32,
}

impl HnVideoSummary {
    pub fn from_video(v: &HnVideo, perennial_score: f32) -> Self {
        Self {
            id: v.id.clone(),
            title: v.title.clone(),
            channel: v.channel.clone(),
            channel_url: v.channel_url.clone(),
            thumbnail_url: v.thumbnail_url.clone(),
            duration_seconds: v.duration_seconds,
            upload_year: v.upload_year,
            category: v.category.clone(),
            tags: v.tags.clone(),
            summary: v.summary.clone(),
            hn_story_count: v.hn_story_count,
            hn_comment_mentions: v.hn_comment_mentions,
            hn_total_recommendations: v.hn_total_recommendations,
            hn_total_points: v.hn_total_points,
            hn_total_discussion_comments: v.hn_total_discussion_comments,
            years_recommended: v.years_recommended.clone(),
            year_span: v.year_span,
            user_added: v.user_added,
            perennial_score,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelInfo {
    pub name: String,
    pub video_count: usize,
    pub total_recommendations: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCount {
    pub name: String,
    pub count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetailResponse {
    pub video: HnVideo,
    pub related: Vec<HnVideoSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideosListResponse {
    pub total: usize,
    pub videos: Vec<HnVideoSummary>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatsResponse {
    pub total_videos: usize,
    pub total_recommendations: u64,
    pub earliest_year: u16,
    pub latest_year: u16,
    pub categories: Vec<CategoryCount>,
    pub top_channels: Vec<ChannelInfo>,
    pub rss_mb: f64,
    pub cpu_time_ms: f64,
    pub uptime_secs: u64,
    pub runtime_mode: &'static str,
    pub gate_min_years: usize,
    pub gate_min_recommendations: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoQueryParams {
    pub q: Option<String>,
    pub category: Option<String>,
    pub channel: Option<String>,
    pub era: Option<String>,
    pub duration: Option<String>,
    pub sort: Option<String>,
    pub section: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyRequest {
    pub input: String,
    #[serde(default)]
    pub add_if_qualified: bool,
    pub category: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HnGateResult {
    pub qualified: bool,
    pub reason: String,
    pub video_id: String,
    pub title: Option<String>,
    pub channel: Option<String>,
    pub channel_url: Option<String>,
    pub hn_story_count: u32,
    pub hn_comment_mentions: u32,
    pub hn_total_recommendations: u32,
    pub hn_total_points: u32,
    pub hn_total_discussion_comments: u32,
    pub years_recommended: Vec<u16>,
    pub year_span: u16,
    pub top_threads: Vec<HnThread>,
    pub notable_comments: Vec<HnCommentExcerpt>,
    pub added_video: Option<HnVideo>,
    pub already_in_catalog: bool,
}
