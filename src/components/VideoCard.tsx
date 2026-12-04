import { Check, Clock } from 'lucide-react';
import type { HnVideoSummary } from '../types';
import {
  formatCompactNumber,
  formatDuration,
  getChannelColor,
  getChannelInitials,
  getYearRangeLabel,
} from '../lib/format';

interface VideoCardProps {
  video: HnVideoSummary;
  isInWatchLater: boolean;
  onSelect: (videoId: string) => void;
  onToggleWatchLater: (videoId: string) => void;
  onSelectChannel: (channel: string) => void;
}

export function VideoCard({
  video,
  isInWatchLater,
  onSelect,
  onToggleWatchLater,
  onSelectChannel,
}: VideoCardProps) {
  return (
    <article className="group flex flex-col gap-2.5">
      {/* 16:9 YouTube Thumbnail */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(video.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(video.id);
          }
        }}
        className="relative aspect-video w-full rounded-xl overflow-hidden bg-black/90 cursor-pointer ring-1 ring-white/5 group-hover:ring-white/20 transition-all"
      >
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {/* Top-left HN Perennial Recurrence Badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-white text-[11px] font-semibold tracking-tight shadow">
          <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-[3px] bg-[#ff6600] text-[9px] font-extrabold leading-none">
            Y
          </span>
          <span>{video.hnTotalRecommendations}×</span>
          <span className="text-white/55">·</span>
          <span className="text-[#ff9c52]">{video.yearsRecommended.length} yrs</span>
        </div>

        {/* Hover Watch Later Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWatchLater(video.id);
          }}
          aria-label={isInWatchLater ? 'Remove from Watch Later' : 'Save to Watch Later'}
          title={isInWatchLater ? 'Saved in Watch Later' : 'Watch Later'}
          className={`absolute top-2 right-2 p-1.5 rounded-md bg-black/80 text-white backdrop-blur-sm transition-opacity cursor-pointer ${
            isInWatchLater
              ? 'opacity-100 text-[#ff9c52]'
              : 'opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black'
          }`}
        >
          {isInWatchLater ? <Check className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
        </button>

        {/* Bottom-right YouTube Duration Pill */}
        {video.durationSeconds > 0 && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/85 text-white text-[11px] font-semibold tabular-nums leading-tight">
            {formatDuration(video.durationSeconds)}
          </span>
        )}
      </div>

      {/* Metadata Row */}
      <div className="flex gap-3 pr-1">
        <button
          type="button"
          onClick={() => onSelectChannel(video.channel)}
          title={`Filter by ${video.channel}`}
          className="w-9 h-9 rounded-full shrink-0 text-xs font-bold text-white flex items-center justify-center mt-0.5 cursor-pointer hover:opacity-90 transition-opacity"
          style={{ backgroundColor: getChannelColor(video.channel) }}
        >
          {getChannelInitials(video.channel)}
        </button>

        <div className="flex-1 min-w-0">
          <h3
            onClick={() => onSelect(video.id)}
            className="text-[15px] font-semibold leading-snug line-clamp-2 text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors cursor-pointer"
          >
            {video.title}
          </h3>

          <div className="mt-1 flex flex-col text-[13px] text-[var(--yt-text-secondary)] leading-snug">
            <button
              type="button"
              onClick={() => onSelectChannel(video.channel)}
              className="text-left truncate hover:text-[var(--yt-text)] transition-colors cursor-pointer"
            >
              {video.channel}
            </button>
            <div className="flex items-center flex-wrap gap-x-1.5 text-[12px]">
              <span>{getYearRangeLabel(video.yearsRecommended)}</span>
              <span>•</span>
              <span>{video.hnStoryCount} HN threads</span>
              {video.hnTotalPoints > 0 && (
                <>
                  <span>•</span>
                  <span>{formatCompactNumber(video.hnTotalPoints)} pts</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
