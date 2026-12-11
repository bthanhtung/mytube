use std::collections::{BTreeSet, HashMap, HashSet, VecDeque};
use std::time::{Duration, Instant};

use reqwest::Client;
use serde::Deserialize;

use crate::models::{HnCommentExcerpt, HnGateResult, HnThread, HnVideo};

pub const HN_GATE_MIN_YEARS: usize = 2;
pub const HN_GATE_MIN_RECOMMENDATIONS: u32 = 5;
const CACHE_CAPACITY: usize = 64;
const CACHE_TTL: Duration = Duration::from_secs(600);

/// Bounded O(1)-ish TTL cache preventing memory growth and avoiding redundant HN API calls.
pub struct BoundedGateCache {
    map: HashMap<String, (Instant, HnGateResult)>,
    order: VecDeque<String>,
}

impl BoundedGateCache {
    pub fn new() -> Self {
        Self {
            map: HashMap::with_capacity(CACHE_CAPACITY),
            order: VecDeque::with_capacity(CACHE_CAPACITY),
        }
    }

    pub fn get(&mut self, id: &str) -> Option<HnGateResult> {
        let now = Instant::now();
        if let Some((ts, res)) = self.map.get(id)
            && now.duration_since(*ts) < CACHE_TTL
        {
            return Some(res.clone());
        }
        self.map.remove(id);
        None
    }

    pub fn insert(&mut self, id: String, value: HnGateResult) {
        if !self.map.contains_key(&id) {
            if self.order.len() >= CACHE_CAPACITY
                && let Some(oldest) = self.order.pop_front()
            {
                self.map.remove(&oldest);
            }
            self.order.push_back(id.clone());
        }
        self.map.insert(id, (Instant::now(), value));
    }
}

#[derive(Deserialize)]
struct AlgoliaHit {
    #[serde(rename = "objectID")]
    object_id: String,
    title: Option<String>,
    url: Option<String>,
    story_text: Option<String>,
    comment_text: Option<String>,
    story_id: Option<u64>,
    story_title: Option<String>,
    points: Option<u32>,
    num_comments: Option<u32>,
    author: Option<String>,
    created_at: Option<String>,
}

#[derive(Deserialize)]
struct AlgoliaResponse {
    hits: Vec<AlgoliaHit>,
    #[serde(rename = "nbHits")]
    nb_hits: u32,
}

#[derive(Deserialize)]
struct YouTubeOEmbed {
    title: Option<String>,
    author_name: Option<String>,
    author_url: Option<String>,
}

pub fn extract_youtube_id(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if is_valid_yt_id(trimmed) {
        return Some(trimmed.to_string());
    }

    // Check common URL patterns without pulling in a heavy regex crate!
    let patterns = ["v=", "youtu.be/", "/embed/", "/shorts/"];
    for pat in patterns {
        if let Some(idx) = trimmed.find(pat) {
            let after = &trimmed[idx + pat.len()..];
            let candidate: String = after
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .collect();
            if is_valid_yt_id(&candidate) {
                return Some(candidate);
            }
        }
    }
    None
}

fn is_valid_yt_id(s: &str) -> bool {
    s.len() == 11
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn strip_html_entities(input: &str) -> String {
    let mut out = String::with_capacity(input.len().min(320));
    let mut in_tag = false;
    let mut prev_space = true;

    for ch in input.chars() {
        match ch {
            '<' => {
                in_tag = true;
                if !prev_space {
                    out.push(' ');
                    prev_space = true;
                }
            }
            '>' => in_tag = false,
            _ if !in_tag => {
                if ch.is_whitespace() {
                    if !prev_space {
                        out.push(' ');
                        prev_space = true;
                    }
                } else {
                    out.push(ch);
                    prev_space = false;
                }
            }
            _ => {}
        }
    }

    let decoded = out
        .replace("&#x27;", "'")
        .replace("&quot;", "\"")
        .replace("&amp;", "&")
        .replace("&gt;", ">")
        .replace("&lt;", "<")
        .replace("&#x2F;", "/");

    let trimmed = decoded.trim();
    if trimmed.chars().count() > 250 {
        let cut: String = trimmed.chars().take(250).collect();
        format!("{cut}…")
    } else {
        trimmed.to_string()
    }
}

pub fn infer_category(text: &str) -> &'static str {
    let lower = text.to_lowercase();
    let has = |terms: &[&str]| terms.iter().any(|t| lower.contains(t));

    if has(&[
        "neural", "gpt", "llm", "fourier", "linear algebra", "calculus", "math", "3blue1brown",
        "karpathy", "numberphile", "bitcoin",
    ]) {
        "AI & Math"
    } else if has(&[
        "kernel", "linux", "cpu", "8-bit", "6502", "assembly", "compiler", "c++", "rust", "zig",
        "memory", "cache", "ben eater", "carmack", "data-oriented", "performance", "unix", "git",
        "distributed", "database", "snes",
    ]) {
        "Systems & Low-Level"
    } else if has(&[
        "lisp", "clojure", "haskell", "erlang", "go ", "golang", "python", "javascript",
        "functional", "rich hickey", "rob pike", "guy steele", "gary bernhardt", "sandi metz",
        "event loop", "sicp",
    ]) {
        "Programming Languages"
    } else if has(&["feynman", "physics", "quantum", "magnet", "sagan", "veritasium", "science"]) {
        "Science & Physics"
    } else if has(&[
        "marble machine", "toaster", "dishwasher", "technology connections", "apollo",
        "curiousmarc", "engineering", "quadrocopter",
    ]) {
        "Engineering & Hardware"
    } else if has(&[
        "mother of all demos", "engelbart", "history", "documentary", "every frame", "bill wurtz",
        "city of london", "art of code",
    ]) {
        "History & Documentaries"
    } else if has(&[
        "bret victor", "inventing on principle", "future of programming", "alan kay", "pausch",
        "steve jobs", "david foster wallace", "this is water", "hammock", "cgp grey", "rulers",
        "creativity", "philosophy", "design",
    ]) {
        "Design & Philosophy"
    } else {
        "Computer Science"
    }
}

pub async fn verify_video_hn_gate(
    client: &Client,
    video_id: &str,
    already_in_catalog: bool,
) -> Result<HnGateResult, String> {
    let stories_url = format!(
        "https://hn.algolia.com/api/v1/search?query={video_id}&tags=story&hitsPerPage=50"
    );
    let comments_url = format!(
        "https://hn.algolia.com/api/v1/search?query={video_id}&tags=comment&hitsPerPage=100"
    );
    let oembed_url = format!(
        "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={video_id}&format=json"
    );

    let (stories_res, comments_res, oembed_res) = tokio::join!(
        client.get(&stories_url).send(),
        client.get(&comments_url).send(),
        client.get(&oembed_url).send(),
    );

    let stories_data: AlgoliaResponse = stories_res
        .map_err(|e| format!("HN Algolia stories request failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Invalid HN Algolia stories JSON: {e}"))?;

    let comments_data: AlgoliaResponse = comments_res
        .map_err(|e| format!("HN Algolia comments request failed: {e}"))?
        .json()
        .await
        .map_err(|e| format!("Invalid HN Algolia comments JSON: {e}"))?;

    let mut embed_ok = true;
    let mut yt_title: Option<String> = None;
    let mut yt_channel: Option<String> = None;
    let mut yt_channel_url: Option<String> = None;

    match oembed_res {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(meta) = resp.json::<YouTubeOEmbed>().await {
                yt_title = meta.title;
                yt_channel = meta.author_name;
                yt_channel_url = meta.author_url;
            }
        }
        Ok(resp) if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 || resp.status().as_u16() == 404 => {
            embed_ok = false;
        }
        _ => {}
    }

    let mut exact_stories: Vec<AlgoliaHit> = stories_data
        .hits
        .into_iter()
        .filter(|h| {
            h.url.as_deref().unwrap_or("").contains(video_id)
                || h.story_text.as_deref().unwrap_or("").contains(video_id)
        })
        .collect();

    let exact_comments: Vec<AlgoliaHit> = comments_data
        .hits
        .into_iter()
        .filter(|h| h.comment_text.as_deref().unwrap_or("").contains(video_id))
        .collect();

    let mut years = BTreeSet::new();
    for h in exact_stories.iter().chain(exact_comments.iter()) {
        if let Some(ts) = &h.created_at
            && ts.len() >= 4
            && let Ok(y) = ts[..4].parse::<u16>()
        {
            years.insert(y);
        }
    }

    let years_recommended: Vec<u16> = years.into_iter().collect();
    let year_span = match (years_recommended.first(), years_recommended.last()) {
        (Some(&first), Some(&last)) => (last - first) + 1,
        _ => 0,
    };

    let hn_story_count = exact_stories.len() as u32;
    let hn_comment_mentions = if exact_comments.len() >= 100 {
        comments_data.nb_hits
    } else {
        exact_comments.len() as u32
    };
    let hn_total_recommendations = hn_story_count + hn_comment_mentions;
    let hn_total_points: u32 = exact_stories.iter().map(|s| s.points.unwrap_or(0)).sum();
    let hn_total_discussion_comments: u32 = exact_stories
        .iter()
        .map(|s| s.num_comments.unwrap_or(0))
        .sum();

    exact_stories.sort_by_key(|a| std::cmp::Reverse(a.points.unwrap_or(0)));
    let top_threads: Vec<HnThread> = exact_stories
        .into_iter()
        .take(5)
        .map(|st| HnThread {
            id: st.object_id,
            title: st
                .title
                .or_else(|| yt_title.clone())
                .unwrap_or_else(|| "Hacker News Submission".to_string()),
            points: st.points.unwrap_or(0),
            num_comments: st.num_comments.unwrap_or(0),
            year: st
                .created_at
                .as_deref()
                .and_then(|s| s.get(..4))
                .and_then(|s| s.parse::<u16>().ok())
                .unwrap_or(2020),
            author: st.author.unwrap_or_else(|| "hn_user".to_string()),
        })
        .collect();

    let mut seen_story_ids = HashSet::new();
    let mut notable_comments = Vec::with_capacity(4);
    for cm in exact_comments {
        let Some(sid) = cm.story_id else { continue };
        let sid_str = sid.to_string();
        if !seen_story_ids.insert(sid_str.clone()) {
            continue;
        }
        let excerpt = strip_html_entities(cm.comment_text.as_deref().unwrap_or(""));
        if excerpt.len() < 30 {
            continue;
        }
        notable_comments.push(HnCommentExcerpt {
            id: cm.object_id,
            story_id: sid_str,
            story_title: cm
                .story_title
                .unwrap_or_else(|| "Hacker News Discussion".to_string()),
            author: cm.author.unwrap_or_else(|| "hn_user".to_string()),
            year: cm
                .created_at
                .as_deref()
                .and_then(|s| s.get(..4))
                .and_then(|s| s.parse::<u16>().ok())
                .unwrap_or(2020),
            excerpt,
        });
        if notable_comments.len() >= 4 {
            break;
        }
    }

    if !embed_ok {
        return Ok(HnGateResult {
            qualified: false,
            reason: "Rejected: YouTube reports this video is unavailable, private, or disabled for embedding.".to_string(),
            video_id: video_id.to_string(),
            title: yt_title,
            channel: yt_channel,
            channel_url: yt_channel_url,
            hn_story_count,
            hn_comment_mentions,
            hn_total_recommendations,
            hn_total_points,
            hn_total_discussion_comments,
            years_recommended,
            year_span,
            top_threads,
            notable_comments,
            added_video: None,
            already_in_catalog,
        });
    }

    let meets_years = years_recommended.len() >= HN_GATE_MIN_YEARS;
    let meets_recs = hn_total_recommendations >= HN_GATE_MIN_RECOMMENDATIONS;
    let qualified = meets_years && meets_recs;

    let reason = if qualified {
        format!(
            "Approved by MyTube HN Gate! Recommended {}× on Hacker News across {} distinct years ({}–{}).",
            hn_total_recommendations,
            years_recommended.len(),
            years_recommended.first().copied().unwrap_or(2020),
            years_recommended.last().copied().unwrap_or(2026)
        )
    } else if hn_total_recommendations == 0 {
        "Rejected by MyTube HN Gate: Zero Hacker News submissions or comment mentions found for this video.".to_string()
    } else if !meets_years {
        format!(
            "Rejected by MyTube HN Gate: Only appeared in {} year ({}). MyTube requires recurring recommendations across at least {} distinct years.",
            years_recommended.len(),
            years_recommended.first().map(|y| y.to_string()).unwrap_or_else(|| "N/A".to_string()),
            HN_GATE_MIN_YEARS
        )
    } else {
        format!(
            "Rejected by MyTube HN Gate: Only {} HN mentions found (minimum {} required to prove repeated HN recommendation).",
            hn_total_recommendations,
            HN_GATE_MIN_RECOMMENDATIONS
        )
    };

    Ok(HnGateResult {
        qualified,
        reason,
        video_id: video_id.to_string(),
        title: yt_title,
        channel: yt_channel,
        channel_url: yt_channel_url,
        hn_story_count,
        hn_comment_mentions,
        hn_total_recommendations,
        hn_total_points,
        hn_total_discussion_comments,
        years_recommended,
        year_span,
        top_threads,
        notable_comments,
        added_video: None,
        already_in_catalog,
    })
}

pub fn build_video_from_gate(res: &HnGateResult, category_override: Option<String>) -> HnVideo {
    let title = res
        .title
        .clone()
        .or_else(|| res.top_threads.first().map(|t| t.title.clone()))
        .unwrap_or_else(|| format!("YouTube Video ({})", res.video_id));
    let channel = res
        .channel
        .clone()
        .unwrap_or_else(|| "YouTube Creator".to_string());
    let category = category_override
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| infer_category(&format!("{title} {channel}")).to_string());

    let y0 = res.years_recommended.first().copied().unwrap_or(2020);
    let y1 = res.years_recommended.last().copied().unwrap_or(y0);

    HnVideo {
        id: res.video_id.clone(),
        title,
        channel,
        channel_url: res
            .channel_url
            .clone()
            .unwrap_or_else(|| format!("https://www.youtube.com/watch?v={}", res.video_id)),
        thumbnail_url: format!("https://i.ytimg.com/vi/{}/hqdefault.jpg", res.video_id),
        duration_seconds: 0,
        upload_year: y0,
        summary: format!(
            "Live-verified by the MyTube Rust HN Gate: cited {} times across {} distinct years ({y0}–{y1}) with {} HN submissions and {} comment recommendations.",
            res.hn_total_recommendations,
            res.years_recommended.len(),
            res.hn_story_count,
            res.hn_comment_mentions
        ),
        tags: vec![category.clone(), "HN Verified".to_string()],
        category,
        hn_story_count: res.hn_story_count,
        hn_comment_mentions: res.hn_comment_mentions,
        hn_total_recommendations: res.hn_total_recommendations,
        hn_total_points: res.hn_total_points,
        hn_total_discussion_comments: res.hn_total_discussion_comments,
        years_recommended: res.years_recommended.clone(),
        year_span: res.year_span,
        top_threads: res.top_threads.clone(),
        notable_comments: res.notable_comments.clone(),
        user_added: true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_youtube_ids_from_all_supported_formats() {
        assert_eq!(
            extract_youtube_id("dQw4w9WgXcQ").as_deref(),
            Some("dQw4w9WgXcQ")
        );
        assert_eq!(
            extract_youtube_id("https://www.youtube.com/watch?v=4XpnKHJAok8&t=12s").as_deref(),
            Some("4XpnKHJAok8")
        );
        assert_eq!(
            extract_youtube_id("https://youtu.be/PUv66718DII").as_deref(),
            Some("PUv66718DII")
        );
        assert_eq!(
            extract_youtube_id("https://www.youtube-nocookie.com/embed/rX0ItVEVjHc").as_deref(),
            Some("rX0ItVEVjHc")
        );
        assert_eq!(extract_youtube_id("not-a-valid-id"), None);
    }

    #[test]
    fn infers_categories_from_titles() {
        assert_eq!(infer_category("3Blue1Brown Neural Networks"), "AI & Math");
        assert_eq!(infer_category("Linus Torvalds on git"), "Systems & Low-Level");
        assert_eq!(infer_category("Rich Hickey Simple Made Easy"), "Programming Languages");
    }
}
