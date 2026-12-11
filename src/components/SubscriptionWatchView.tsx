import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  Maximize2,
  Minimize2,
  Rss,
  Share2,
  Trash2,
} from 'lucide-react';
import type { SubscriptionVideo } from '../types';
import {
  formatCompactNumber,
  formatRelativeDate,
  getChannelColor,
  getChannelInitials,
} from '../lib/format';

interface SubscriptionWatchViewProps {
  video: SubscriptionVideo;
  channelAvatarUrl?: string;
  upNext: SubscriptionVideo[];
  onSelectVideo: (video: SubscriptionVideo) => void;
  onBackToSubscriptions: () => void;
  onUnsubscribe: (channelId: string) => void;
  onNotify: (msg: string) => void;
}

export function SubscriptionWatchView({
  video,
  channelAvatarUrl,
  upNext,
  onSelectVideo,
  onBackToSubscriptions,
  onUnsubscribe,
  onNotify,
}: SubscriptionWatchViewProps) {
  const [theaterMode, setTheaterMode] = useState(false);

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

  const handleShare = async () => {
    const shareUrl = `https://www.youtube.com/watch?v=${video.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      onNotify('YouTube link copied to clipboard');
    } catch {
      onNotify(shareUrl);
    }
  };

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
      {theaterMode && (
        <div className="w-full bg-black border-b border-[var(--yt-border)]">
          <div className="max-w-[1440px] mx-auto">{playerBlock}</div>
        </div>
      )}

      <div className="max-w-[1640px] mx-auto px-3 sm:px-6 pt-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToSubscriptions}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Subscriptions
          </button>

          <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-[#ff6600]/15 text-[#ff6600] font-semibold">
            <Rss className="w-3.5 h-3.5" />
            Subscribed Channel · Clean Mode
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px] gap-6 items-start">
          {/* Primary Player Column */}
          <div className="min-w-0">
            {!theaterMode && playerBlock}

            <h1 className="mt-3.5 text-lg sm:text-xl font-bold leading-snug text-[var(--yt-text)]">
              {video.title}
            </h1>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {channelAvatarUrl ? (
                  <img
                    src={channelAvatarUrl}
                    alt={video.channel}
                    className="w-10 h-10 rounded-full object-cover bg-black shrink-0"
                  />
                ) : (
                  <div
                    className="w-10 h-10 rounded-full text-sm font-bold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: getChannelColor(video.channel) }}
                  >
                    {getChannelInitials(video.channel)}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-[15px] text-[var(--yt-text)] truncate">
                    {video.channel}
                  </div>
                  <div className="text-xs text-[var(--yt-text-secondary)]">
                    {video.views > 0 ? `${formatCompactNumber(video.views)} views • ` : ''}
                    Published {formatRelativeDate(video.publishedAt)}
                  </div>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTheaterMode((prev) => !prev)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)] cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>

                <a
                  href={`https://www.youtube.com/watch?v=${video.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text)]"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>YouTube</span>
                </a>

                <button
                  type="button"
                  onClick={() => onUnsubscribe(video.channelId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-red-500/10 hover:bg-red-500/20 text-red-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Unsubscribe</span>
                </button>
              </div>
            </div>

            {video.description && (
              <section className="mt-4 p-4 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)]">
                <div className="text-xs font-semibold text-[var(--yt-text-secondary)] mb-1.5">
                  Description
                </div>
                <p className="text-sm text-[var(--yt-text)]/90 leading-relaxed whitespace-pre-line break-words">
                  {video.description}
                </p>
              </section>
            )}
          </div>

          {/* Right Column: Strictly From Your Subscribed Channels */}
          <aside className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold tracking-tight">More from Subscriptions</h2>
              <span className="text-[11px] text-[var(--yt-text-secondary)]">Zero Algorithm</span>
            </div>

            <div className="flex flex-col gap-2.5">
              {upNext
                .filter((v) => v.id !== video.id)
                .slice(0, 15)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectVideo(item)}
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
                    </div>
                    <div className="min-w-0 flex-1 py-0.5">
                      <div className="text-[13px] font-semibold leading-snug line-clamp-2 text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors">
                        {item.title}
                      </div>
                      <div className="mt-1 text-xs text-[var(--yt-text-secondary)] truncate">
                        {item.channel}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--yt-text-secondary)]">
                        {formatRelativeDate(item.publishedAt)}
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
