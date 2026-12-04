import { Rss } from 'lucide-react';
import type { SubscribedChannel, SubscriptionVideo } from '../types';
import {
  formatCompactNumber,
  formatRelativeDate,
  getChannelColor,
  getChannelInitials,
} from '../lib/format';

interface SubscriptionVideoCardProps {
  video: SubscriptionVideo;
  channelMeta?: SubscribedChannel;
  onWatch: (video: SubscriptionVideo) => void;
  onSelectChannel: (channelId: string) => void;
}

export function SubscriptionVideoCard({
  video,
  channelMeta,
  onWatch,
  onSelectChannel,
}: SubscriptionVideoCardProps) {
  return (
    <article className="group flex flex-col gap-2.5">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onWatch(video)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onWatch(video);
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

        {/* Top-left Subscribed Channel Badge */}
        <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/80 backdrop-blur-sm text-white text-[11px] font-semibold tracking-tight shadow">
          <Rss className="w-3 h-3 text-emerald-400" />
          <span className="text-emerald-300">My Sub</span>
          {video.publishedAt && (
            <>
              <span className="text-white/50">·</span>
              <span>{formatRelativeDate(video.publishedAt)}</span>
            </>
          )}
        </div>

        {video.isShort && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase">
            Short
          </span>
        )}
      </div>

      <div className="flex gap-3 pr-1">
        <button
          type="button"
          onClick={() => onSelectChannel(video.channelId)}
          title={`View ${video.channel}`}
          className="w-9 h-9 rounded-full shrink-0 overflow-hidden mt-0.5 cursor-pointer hover:opacity-90 transition-opacity"
        >
          {channelMeta?.avatarUrl ? (
            <img
              src={channelMeta.avatarUrl}
              alt={video.channel}
              className="w-full h-full object-cover"
            />
          ) : (
            <span
              className="w-full h-full text-xs font-bold text-white flex items-center justify-center"
              style={{ backgroundColor: getChannelColor(video.channel) }}
            >
              {getChannelInitials(video.channel)}
            </span>
          )}
        </button>

        <div className="flex-1 min-w-0">
          <h3
            onClick={() => onWatch(video)}
            className="text-[15px] font-semibold leading-snug line-clamp-2 text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors cursor-pointer"
          >
            {video.title}
          </h3>
          <div className="mt-1 flex flex-col text-[13px] text-[var(--yt-text-secondary)] leading-snug">
            <button
              type="button"
              onClick={() => onSelectChannel(video.channelId)}
              className="text-left truncate hover:text-[var(--yt-text)] transition-colors cursor-pointer"
            >
              {video.channel}
            </button>
            <div className="flex items-center flex-wrap gap-x-1.5 text-[12px]">
              {video.views > 0 && (
                <>
                  <span>{formatCompactNumber(video.views)} views</span>
                  <span>•</span>
                </>
              )}
              <span>{formatRelativeDate(video.publishedAt)}</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
