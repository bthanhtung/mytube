import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  ExternalLink,
  Flame,
  Maximize2,
  MessageSquare,
  Minimize2,
  Plus,
  RefreshCw,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import type { HnVideoDetail, HnVideoSummary } from '../types';
import {
  formatCompactNumber,
  formatDuration,
  getChannelColor,
  getChannelInitials,
  getYearRangeLabel,
} from '../lib/format';

interface WatchViewProps {
  video: HnVideoDetail;
  related: HnVideoSummary[];
  isLiked: boolean;
  isInWatchLater: boolean;
  isChannelSubscribed: boolean;
  isRefreshing: boolean;
  onToggleLike: (videoId: string) => void;
  onToggleWatchLater: (videoId: string) => void;
  onSubscribeChannel: (channelUrl: string, channelName: string) => void;
  onSelectVideo: (videoId: string) => void;
  onSelectChannel: (channel: string) => void;
  onSelectCategory: (category: string) => void;
  onBackHome: () => void;
  onRefreshHn: (videoId: string) => void;
  onNotify: (msg: string) => void;
}

const TIMELINE_YEARS = Array.from({ length: 20 }, (_, i) => 2007 + i); // 2007..2026

export function WatchView({
  video,
  related,
  isLiked,
  isInWatchLater,
  isChannelSubscribed,
  isRefreshing,
  onToggleLike,
  onToggleWatchLater,
  onSubscribeChannel,
  onSelectVideo,
  onSelectChannel,
  onSelectCategory,
  onBackHome,
  onRefreshHn,
  onNotify,
}: WatchViewProps) {
  const [theaterMode, setTheaterMode] = useState(false);
  const [discussionTab, setDiscussionTab] = useState<'threads' | 'comments'>('threads');
  const [relatedFilter, setRelatedFilter] = useState<'all' | 'category' | 'channel'>('all');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 't' || e.key === 'T') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setTheaterMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset tab if threads empty
  useEffect(() => {
    if (video.topThreads.length === 0 && video.notableComments.length > 0) {
      setDiscussionTab('comments');
    } else {
      setDiscussionTab('threads');
    }
    setRelatedFilter('all');
  }, [video.id, video.topThreads.length, video.notableComments.length]);

  const yearSet = useMemo(() => new Set(video.yearsRecommended), [video.yearsRecommended]);

  const filteredRelated = useMemo(() => {
    if (relatedFilter === 'category') {
      const sameCat = related.filter((r) => r.category === video.category);
      return sameCat.length > 0 ? sameCat : related;
    }
    if (relatedFilter === 'channel') {
      const sameCh = related.filter((r) => r.channel === video.channel);
      return sameCh.length > 0 ? sameCh : related;
    }
    return related;
  }, [related, relatedFilter, video.category, video.channel]);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?v=${video.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify('MyTube link copied to clipboard');
    } catch {
      onNotify(shareUrl);
    }
  };

  const primaryHnUrl =
    video.topThreads[0]?.id
      ? `https://news.ycombinator.com/item?id=${video.topThreads[0].id}`
      : `https://hn.algolia.com/?q=${encodeURIComponent(video.id)}`;

  const playerBlock = (
    <div
      className={`w-full bg-black overflow-hidden shadow-lg ${
        theaterMode ? 'max-h-[75vh] aspect-video mx-auto' : 'aspect-video rounded-xl'
      }`}
    >
      <iframe
        key={video.id}
        src={`https://www.youtube-nocookie.com/embed/${video.id}?rel=0`}
        title={video.title}
        className="w-full h-full border-0"
        referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
      />
    </div>
  );

  return (
    <div className="w-full pb-12">
      {/* Theater Mode Full-Bleed Player */}
      {theaterMode && (
        <div className="w-full bg-black border-b border-[var(--yt-border)]">
          <div className="max-w-[1440px] mx-auto">{playerBlock}</div>
        </div>
      )}

      <div className="max-w-[1640px] mx-auto px-3 sm:px-6 pt-4">
        {/* Back Breadcrumb */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to HN Feed
          </button>

          <button
            type="button"
            onClick={() => onSelectCategory(video.category)}
            className="text-xs px-2.5 py-1 rounded-full bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)] transition-colors cursor-pointer"
          >
            {video.category}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
          {/* Primary Watch Column */}
          <div className="min-w-0">
            {!theaterMode && playerBlock}

            {/* Title */}
            <h1 className="mt-3.5 text-lg sm:text-xl font-bold leading-snug text-[var(--yt-text)]">
              {video.title}
            </h1>

            {/* Channel + Action Buttons Row */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectChannel(video.channel)}
                  className="w-10 h-10 rounded-full text-sm font-bold text-white flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90"
                  style={{ backgroundColor: getChannelColor(video.channel) }}
                >
                  {getChannelInitials(video.channel)}
                </button>
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectChannel(video.channel)}
                    className="font-semibold text-[15px] text-[var(--yt-text)] hover:text-[#ff6600] truncate block cursor-pointer"
                  >
                    {video.channel}
                  </button>
                  <div className="text-xs text-[var(--yt-text-secondary)]">
                    Recommended on HN {getYearRangeLabel(video.yearsRecommended)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSubscribeChannel(video.channelUrl || `https://www.youtube.com/watch?v=${video.id}`, video.channel)}
                  disabled={isChannelSubscribed}
                  className={`ml-1 inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-opacity cursor-pointer ${
                    isChannelSubscribed
                      ? 'bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] cursor-default'
                      : 'bg-[var(--yt-chip-active-bg)] text-[var(--yt-chip-active-text)] hover:opacity-90'
                  }`}
                >
                  {isChannelSubscribed ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Subscribed
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Subscribe
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onToggleLike(video.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    isLiked
                      ? 'bg-[#ff6600] text-white'
                      : 'bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)]'
                  }`}
                >
                  <ThumbsUp className="w-4 h-4" />
                  <span>{isLiked ? 'Liked' : 'Like'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWatchLater(video.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                    isInWatchLater
                      ? 'bg-[#ff6600]/20 text-[#ff6600] border border-[#ff6600]/40'
                      : 'bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)]'
                  }`}
                >
                  {isInWatchLater ? <Check className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                  <span>{isInWatchLater ? 'Saved' : 'Watch Later'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTheaterMode((prev) => !prev)}
                  title="Toggle Theater Mode (T)"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] transition-colors cursor-pointer"
                >
                  {theaterMode ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                  <span>{theaterMode ? 'Default' : 'Theater'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] transition-colors cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>

                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>YouTube</span>
                </a>
              </div>
            </div>

            {/* HN Perennial Proof & Year-by-Year Recurrence Card */}
            <section className="mt-4 p-4 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center flex-wrap gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#ff6600] text-white text-xs font-bold">
                    <Flame className="w-3.5 h-3.5" />
                    {video.hnTotalRecommendations} HN Recommendations
                  </span>
                  <span className="text-xs font-semibold text-[var(--yt-text)]">
                    {video.yearsRecommended.length} distinct years ({getYearRangeLabel(video.yearsRecommended)})
                  </span>
                  {video.hnTotalPoints > 0 && (
                    <span className="text-xs text-[var(--yt-text-secondary)]">
                      • {formatCompactNumber(video.hnTotalPoints)} HN points
                    </span>
                  )}
                  {video.durationSeconds > 0 && (
                    <span className="text-xs text-[var(--yt-text-secondary)]">
                      • {formatDuration(video.durationSeconds)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => onRefreshHn(video.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    {isRefreshing ? 'Syncing HN…' : 'Sync Live HN'}
                  </button>
                  <a
                    href={primaryHnUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[#ff6600]/15 text-[#ff6600] hover:bg-[#ff6600]/25 transition-colors"
                  >
                    Discuss on HN
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <p className="text-sm text-[var(--yt-text)]/90 leading-relaxed">{video.summary}</p>

              {/* Year-by-Year HN Recurrence Timeline (2007–2026) */}
              <div className="mt-4 pt-3 border-t border-[var(--yt-border)]">
                <div className="flex items-center justify-between text-[11px] text-[var(--yt-text-secondary)] mb-2">
                  <span className="font-semibold uppercase tracking-wider">
                    Hacker News Recurrence Timeline (2007–2026)
                  </span>
                  <span>Orange = cited on HN that year</span>
                </div>
                <div className="grid grid-cols-10 sm:grid-cols-20 gap-1">
                  {TIMELINE_YEARS.map((yr) => {
                    const active = yearSet.has(yr);
                    return (
                      <div
                        key={yr}
                        title={
                          active
                            ? `Recommended on Hacker News in ${yr}`
                            : `No recorded HN citation in ${yr}`
                        }
                        className="flex flex-col items-center gap-1"
                      >
                        <div
                          className={`w-full h-5 rounded-sm transition-colors ${
                            active
                              ? 'bg-[#ff6600] shadow-xs shadow-[#ff6600]/30'
                              : 'bg-[var(--yt-bg-elevated)] opacity-45'
                          }`}
                        />
                        <span
                          className={`text-[9px] font-mono ${
                            active
                              ? 'text-[var(--yt-text)] font-bold'
                              : 'text-[var(--yt-text-secondary)]/60'
                          }`}
                        >
                          {String(yr).slice(2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tags */}
              {video.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {video.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* Hacker News Threads & Comment Recommendations (YouTube comments slot) */}
            <section className="mt-6">
              <div className="flex items-center justify-between flex-wrap gap-3 pb-3 border-b border-[var(--yt-border)]">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-5 h-5 text-[#ff6600]" />
                  <h2 className="text-base font-bold">Hacker News Discussions</h2>
                </div>

                <div className="flex items-center gap-1.5 p-1 rounded-full bg-[var(--yt-surface)] border border-[var(--yt-border)]">
                  <button
                    type="button"
                    onClick={() => setDiscussionTab('threads')}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      discussionTab === 'threads'
                        ? 'bg-[#ff6600] text-white'
                        : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
                    }`}
                  >
                    HN Stories ({video.topThreads.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscussionTab('comments')}
                    className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      discussionTab === 'comments'
                        ? 'bg-[#ff6600] text-white'
                        : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
                    }`}
                  >
                    Why HN Recommends It ({video.notableComments.length})
                  </button>
                </div>
              </div>

              {discussionTab === 'threads' ? (
                <div className="mt-3 flex flex-col gap-2.5">
                  {video.topThreads.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[var(--yt-surface)] text-sm text-[var(--yt-text-secondary)]">
                      This video spread primarily through HN comment recommendations (
                      {video.hnCommentMentions} comment citations). Switch to the{' '}
                      <button
                        type="button"
                        onClick={() => setDiscussionTab('comments')}
                        className="text-[#ff6600] underline cursor-pointer"
                      >
                        Why HN Recommends It
                      </button>{' '}
                      tab to read them!
                    </div>
                  ) : (
                    video.topThreads.map((th) => (
                      <a
                        key={th.id}
                        href={`https://news.ycombinator.com/item?id=${th.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group p-3.5 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)] hover:border-[#ff6600]/50 transition-colors flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors">
                            {th.title}
                          </div>
                          <div className="mt-1 flex items-center flex-wrap gap-x-2 text-xs text-[var(--yt-text-secondary)]">
                            <span className="font-semibold text-[#ff6600]">
                              ▲ {th.points} points
                            </span>
                            <span>•</span>
                            <span>{th.numComments} comments</span>
                            <span>•</span>
                            <span>by {th.author}</span>
                            <span>•</span>
                            <span>{th.year}</span>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 shrink-0 text-[var(--yt-text-secondary)] group-hover:text-[#ff6600] mt-0.5" />
                      </a>
                    ))
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-3">
                  {video.notableComments.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[var(--yt-surface)] text-sm text-[var(--yt-text-secondary)]">
                      No cached comment excerpts yet — click &ldquo;Sync Live HN&rdquo; above to
                      pull the latest mentions from Hacker News Algolia.
                    </div>
                  ) : (
                    video.notableComments.map((cm) => (
                      <div
                        key={cm.id}
                        className="p-3.5 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)]"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs text-[var(--yt-text-secondary)] mb-1.5">
                          <span className="font-semibold text-[var(--yt-text)]">
                            {cm.author}{' '}
                            <span className="font-normal text-[var(--yt-text-secondary)]">
                              · {cm.year}
                            </span>
                          </span>
                          <a
                            href={`https://news.ycombinator.com/item?id=${cm.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#ff6600] hover:underline shrink-0"
                          >
                            View on HN
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <p className="text-sm text-[var(--yt-text)]/90 leading-relaxed break-words">
                          &ldquo;{cm.excerpt}&rdquo;
                        </p>
                        <a
                          href={`https://news.ycombinator.com/item?id=${cm.storyId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 inline-block text-xs text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] truncate max-w-full"
                        >
                          In thread: <span className="underline">{cm.storyTitle}</span>
                        </a>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Up Next / Related HN Videos */}
          <aside className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold tracking-tight">Up Next on MyTube</h2>
              <span className="text-[11px] text-[var(--yt-text-secondary)]">HN Verified Only</span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {(
                [
                  ['all', 'All Related'],
                  ['category', video.category],
                  ['channel', `From ${video.channel}`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRelatedFilter(key)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    relatedFilter === key
                      ? 'bg-[var(--yt-chip-active-bg)] text-[var(--yt-chip-active-text)]'
                      : 'bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2.5">
              {filteredRelated.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectVideo(item.id)}
                  className="group flex gap-2.5 text-left rounded-xl p-1 -m-1 hover:bg-[var(--yt-bg-elevated)]/60 transition-colors cursor-pointer"
                >
                  <div className="relative w-[168px] aspect-video rounded-lg overflow-hidden bg-black shrink-0">
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[#ff9c52] text-[10px] font-bold">
                      {item.hnTotalRecommendations}×
                    </span>
                    {item.durationSeconds > 0 && (
                      <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/85 text-white text-[10px] font-semibold tabular-nums">
                        {formatDuration(item.durationSeconds)}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 py-0.5">
                    <div className="text-[13px] font-semibold leading-snug line-clamp-2 text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors">
                      {item.title}
                    </div>
                    <div className="mt-1 text-xs text-[var(--yt-text-secondary)] truncate">
                      {item.channel}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--yt-text-secondary)]">
                      {getYearRangeLabel(item.yearsRecommended)} • {item.yearsRecommended.length} yrs
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
