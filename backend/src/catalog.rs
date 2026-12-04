use std::collections::HashMap;
use std::path::{Path, PathBuf};

use crate::models::{CategoryCount, ChannelInfo, HnVideo, HnVideoSummary, VideoQueryParams};

/// Pre-indexed video entry avoiding per-request allocations during search & sort.
pub struct IndexedVideo {
    pub video: HnVideo,
    pub search_blob: Box<str>,
    pub channel_lower: Box<str>,
    pub category_lower: Box<str>,
    pub perennial_score: f32,
}

impl IndexedVideo {
    pub fn from_video(video: HnVideo) -> Self {
        let mut blob = String::with_capacity(
            video.title.len() + video.channel.len() + video.category.len() + video.summary.len() + 64,
        );
        blob.push_str(&video.title);
        blob.push(' ');
        blob.push_str(&video.channel);
        blob.push(' ');
        blob.push_str(&video.category);
        blob.push(' ');
        for t in &video.tags {
            blob.push_str(t);
            blob.push(' ');
        }
        blob.push_str(&video.summary);

        let perennial_score = compute_perennial_score(&video);
        let channel_lower = video.channel.to_lowercase().into_boxed_str();
        let category_lower = video.category.to_lowercase().into_boxed_str();
        let search_blob = blob.to_lowercase().into_boxed_str();

        Self {
            video,
            search_blob,
            channel_lower,
            category_lower,
            perennial_score,
        }
    }
}

pub fn compute_perennial_score(v: &HnVideo) -> f32 {
    (v.year_span as f32) * 12.0
        + (v.years_recommended.len() as f32) * 8.0
        + (v.hn_comment_mentions as f32) * 2.2
        + (v.hn_story_count as f32) * 6.0
        + ((v.hn_total_points as f32) / 40.0).min(45.0)
}

pub struct Catalog {
    entries: Vec<IndexedVideo>,
    by_id: HashMap<Box<str>, usize>,
    user_videos_path: PathBuf,
}

impl Catalog {
    pub fn load(base_json: &str, user_videos_path: PathBuf) -> Result<Self, String> {
        let mut videos: Vec<HnVideo> =
            serde_json::from_str(base_json).map_err(|e| format!("Failed to parse videos.json: {e}"))?;

        if user_videos_path.exists() {
            if let Ok(raw) = std::fs::read_to_string(&user_videos_path) {
                if let Ok(extra) = serde_json::from_str::<Vec<HnVideo>>(&raw) {
                    let mut seen: HashMap<String, ()> =
                        videos.iter().map(|v| (v.id.clone(), ())).collect();
                    for mut v in extra {
                        if !seen.contains_key(&v.id) {
                            v.user_added = true;
                            seen.insert(v.id.clone(), ());
                            videos.push(v);
                        }
                    }
                }
            }
        }

        let mut entries: Vec<IndexedVideo> = videos.into_iter().map(IndexedVideo::from_video).collect();
        entries.sort_by(|a, b| {
            b.perennial_score
                .partial_cmp(&a.perennial_score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        let mut by_id = HashMap::with_capacity(entries.len());
        for (idx, entry) in entries.iter().enumerate() {
            by_id.insert(entry.video.id.clone().into_boxed_str(), idx);
        }

        Ok(Self {
            entries,
            by_id,
            user_videos_path,
        })
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn contains(&self, id: &str) -> bool {
        self.by_id.contains_key(id)
    }

    pub fn get(&self, id: &str) -> Option<&HnVideo> {
        self.by_id.get(id).map(|&idx| &self.entries[idx].video)
    }

    pub fn upsert_video(&mut self, video: HnVideo, persist_user_file: bool) {
        if let Some(&idx) = self.by_id.get(video.id.as_str()) {
            self.entries[idx] = IndexedVideo::from_video(video);
        } else {
            let idx = self.entries.len();
            self.by_id.insert(video.id.clone().into_boxed_str(), idx);
            self.entries.push(IndexedVideo::from_video(video));
        }

        if persist_user_file {
            let _ = self.save_user_videos(&self.user_videos_path);
        }
    }

    fn save_user_videos(&self, path: &Path) -> std::io::Result<()> {
        let user_vids: Vec<&HnVideo> = self
            .entries
            .iter()
            .filter(|e| e.video.user_added)
            .map(|e| &e.video)
            .collect();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(&user_vids)
            .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
        std::fs::write(path, json)
    }

    pub fn query(&self, params: &VideoQueryParams) -> Vec<HnVideoSummary> {
        let q_terms: Vec<String> = params
            .q
            .as_deref()
            .unwrap_or("")
            .trim()
            .to_lowercase()
            .split_whitespace()
            .map(str::to_string)
            .collect();

        let cat_filter = params
            .category
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"))
            .map(str::to_lowercase);

        let chan_filter = params
            .channel
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_lowercase);

        let era_filter = params.era.as_deref().unwrap_or("").trim();
        let dur_filter = params.duration.as_deref().unwrap_or("").trim();
        let section = params.section.as_deref().unwrap_or("home").trim();

        let mut matched: Vec<&IndexedVideo> = self
            .entries
            .iter()
            .filter(|entry| {
                let v = &entry.video;

                if section == "hall-of-fame" && v.hn_total_recommendations < 40 {
                    return false;
                }
                if section == "multi-year" && v.years_recommended.len() < 8 {
                    return false;
                }

                if let Some(ref cat) = cat_filter {
                    if entry.category_lower.as_ref() != cat.as_str() {
                        return false;
                    }
                }

                if let Some(ref ch) = chan_filter {
                    if entry.channel_lower.as_ref() != ch.as_str() {
                        return false;
                    }
                }

                if !era_filter.is_empty() && era_filter != "all" {
                    let first_year = v.years_recommended.first().copied().unwrap_or(v.upload_year);
                    let in_era = match era_filter {
                        "2007-2012" => first_year <= 2012,
                        "2013-2016" => (2013..=2016).contains(&first_year),
                        "2017-2020" => (2017..=2020).contains(&first_year),
                        "2021-2026" => first_year >= 2021,
                        _ => true,
                    };
                    if !in_era {
                        return false;
                    }
                }

                if !dur_filter.is_empty() && dur_filter != "all" {
                    let d = v.duration_seconds;
                    let ok = match dur_filter {
                        "short" => d > 0 && d <= 1200,      // <= 20 min
                        "medium" => d > 1200 && d <= 2700,  // 20-45 min
                        "long" => d > 2700,                 // 45+ min
                        _ => true,
                    };
                    if !ok {
                        return false;
                    }
                }

                if !q_terms.is_empty() {
                    for term in &q_terms {
                        if !entry.search_blob.contains(term.as_str()) {
                            return false;
                        }
                    }
                }

                true
            })
            .collect();

        match params.sort.as_deref().unwrap_or("perennial") {
            "mentions" => matched.sort_by(|a, b| {
                b.video
                    .hn_total_recommendations
                    .cmp(&a.video.hn_total_recommendations)
            }),
            "span" => matched.sort_by(|a, b| {
                b.video
                    .years_recommended
                    .len()
                    .cmp(&a.video.years_recommended.len())
                    .then_with(|| b.video.year_span.cmp(&a.video.year_span))
            }),
            "points" => matched.sort_by(|a, b| b.video.hn_total_points.cmp(&a.video.hn_total_points)),
            "shortest" => matched.sort_by(|a, b| {
                let da = if a.video.duration_seconds == 0 { u32::MAX } else { a.video.duration_seconds };
                let db = if b.video.duration_seconds == 0 { u32::MAX } else { b.video.duration_seconds };
                da.cmp(&db)
            }),
            "longest" => matched.sort_by(|a, b| b.video.duration_seconds.cmp(&a.video.duration_seconds)),
            "oldest" => matched.sort_by(|a, b| {
                let ya = a.video.years_recommended.first().copied().unwrap_or(a.video.upload_year);
                let yb = b.video.years_recommended.first().copied().unwrap_or(b.video.upload_year);
                ya.cmp(&yb)
            }),
            _ => matched.sort_by(|a, b| {
                b.perennial_score
                    .partial_cmp(&a.perennial_score)
                    .unwrap_or(std::cmp::Ordering::Equal)
            }),
        }

        matched
            .into_iter()
            .map(|e| HnVideoSummary::from_video(&e.video, e.perennial_score))
            .collect()
    }

    pub fn related(&self, video_id: &str, limit: usize) -> Vec<HnVideoSummary> {
        let Some(&target_idx) = self.by_id.get(video_id) else {
            return Vec::new();
        };
        let target = &self.entries[target_idx];

        let mut scored: Vec<(f32, &IndexedVideo)> = self
            .entries
            .iter()
            .filter(|e| e.video.id != video_id)
            .map(|e| {
                let mut score = e.perennial_score * 0.15;
                if e.category_lower == target.category_lower {
                    score += 60.0;
                }
                if e.channel_lower == target.channel_lower {
                    score += 90.0;
                }
                let shared_tags = e
                    .video
                    .tags
                    .iter()
                    .filter(|t| target.video.tags.contains(t))
                    .count();
                score += (shared_tags as f32) * 20.0;
                (score, e)
            })
            .collect();

        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored
            .into_iter()
            .take(limit)
            .map(|(_, e)| HnVideoSummary::from_video(&e.video, e.perennial_score))
            .collect()
    }

    pub fn categories(&self) -> Vec<CategoryCount> {
        let mut counts: HashMap<&str, usize> = HashMap::new();
        for e in &self.entries {
            *counts.entry(e.video.category.as_str()).or_insert(0) += 1;
        }
        let mut list: Vec<CategoryCount> = counts
            .into_iter()
            .map(|(name, count)| CategoryCount {
                name: name.to_string(),
                count,
            })
            .collect();
        list.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.name.cmp(&b.name)));
        list
    }

    pub fn top_channels(&self, limit: usize) -> Vec<ChannelInfo> {
        let mut map: HashMap<&str, (usize, u32)> = HashMap::new();
        for e in &self.entries {
            let entry = map.entry(e.video.channel.as_str()).or_insert((0, 0));
            entry.0 += 1;
            entry.1 += e.video.hn_total_recommendations;
        }
        let mut list: Vec<ChannelInfo> = map
            .into_iter()
            .map(|(name, (video_count, total_recommendations))| ChannelInfo {
                name: name.to_string(),
                video_count,
                total_recommendations,
            })
            .collect();
        list.sort_by(|a, b| {
            b.video_count
                .cmp(&a.video_count)
                .then_with(|| b.total_recommendations.cmp(&a.total_recommendations))
        });
        list.truncate(limit);
        list
    }

    pub fn summary_metrics(&self) -> (u64, u16, u16) {
        let mut total_recs: u64 = 0;
        let mut earliest: u16 = 2026;
        let mut latest: u16 = 2007;
        for e in &self.entries {
            total_recs += e.video.hn_total_recommendations as u64;
            if let Some(&y0) = e.video.years_recommended.first() {
                earliest = earliest.min(y0);
            }
            if let Some(&y1) = e.video.years_recommended.last() {
                latest = latest.max(y1);
            }
        }
        (total_recs, earliest, latest)
    }
}
