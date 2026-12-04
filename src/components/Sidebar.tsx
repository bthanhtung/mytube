import {
  Award,
  Calendar,
  Clock,
  Cpu,
  History,
  Home,
  Rss,
  ShieldCheck,
  ThumbsUp,
  TrendingUp,
} from 'lucide-react';
import type { ChannelInfo, NavSection, SubscribedChannel, SystemStats } from '../types';
import { getChannelColor, getChannelInitials } from '../lib/format';

interface SidebarProps {
  isOpen: boolean;
  isOverlay: boolean;
  activeSection: NavSection;
  selectedEra: string;
  selectedChannel: string;
  channels: ChannelInfo[];
  subscribedChannels: SubscribedChannel[];
  selectedSubChannelId: string;
  stats: SystemStats | null;
  historyCount: number;
  watchLaterCount: number;
  likedCount: number;
  onSelectSection: (section: NavSection) => void;
  onSelectEra: (era: string) => void;
  onSelectChannel: (channel: string) => void;
  onSelectSubChannel: (channelId: string) => void;
  onCloseOverlay: () => void;
  onOpenGateModal: () => void;
}

const ERAS = [
  { id: 'all', label: 'All HN Eras' },
  { id: '2007-2012', label: '2007–2012 · Early HN' },
  { id: '2013-2016', label: '2013–2016 · Golden Talks' },
  { id: '2017-2020', label: '2017–2020 · Deep Dives' },
  { id: '2021-2026', label: '2021–2026 · Modern Era' },
];

export function Sidebar({
  isOpen,
  isOverlay,
  activeSection,
  selectedEra,
  selectedChannel,
  channels,
  subscribedChannels,
  selectedSubChannelId,
  stats,
  historyCount,
  watchLaterCount,
  likedCount,
  onSelectSection,
  onSelectEra,
  onSelectChannel,
  onSelectSubChannel,
  onCloseOverlay,
  onOpenGateModal,
}: SidebarProps) {
  const navItems: { id: NavSection; label: string; icon: typeof Home; count?: number }[] = [
    { id: 'home', label: 'HN Feed', icon: Home },
    {
      id: 'subscriptions',
      label: 'Subscriptions',
      icon: Rss,
      count: subscribedChannels.length || undefined,
    },
    { id: 'hall-of-fame', label: 'Hall of Fame', icon: Award },
    { id: 'multi-year', label: 'Multi-Year Classics', icon: TrendingUp },
  ];

  const libraryItems: { id: NavSection; label: string; icon: typeof History; count: number }[] = [
    { id: 'history', label: 'History', icon: History, count: historyCount },
    { id: 'watch-later', label: 'Watch Later', icon: Clock, count: watchLaterCount },
    { id: 'liked', label: 'Liked Videos', icon: ThumbsUp, count: likedCount },
  ];

  // Compact mini-rail on desktop Home when collapsed
  if (!isOpen && !isOverlay) {
    return (
      <aside className="hidden md:flex flex-col items-center w-[72px] shrink-0 pt-2 pb-4 gap-1 sticky top-14 h-[calc(100vh-3.5rem)] bg-[var(--yt-bg)] border-r border-[var(--yt-border)]">
        {[...navItems, ...libraryItems.slice(0, 2)].map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id && !selectedChannel;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`w-16 py-3 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--yt-bg-elevated)] font-semibold'
                  : 'hover:bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] leading-tight text-center truncate w-14">
                {item.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </aside>
    );
  }

  if (!isOpen && isOverlay) {
    return null;
  }

  const content = (
    <aside className="w-[240px] shrink-0 h-[calc(100vh-3.5rem)] sticky top-14 overflow-y-auto yt-scroll bg-[var(--yt-bg)] border-r border-[var(--yt-border)] px-3 py-3 flex flex-col gap-3">
      {/* Main Nav */}
      <nav className="flex flex-col gap-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id && !selectedChannel && selectedEra === 'all';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                if (isOverlay) onCloseOverlay();
              }}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--yt-bg-elevated)] font-semibold text-[var(--yt-text)]'
                  : 'text-[var(--yt-text)]/85 hover:bg-[var(--yt-bg-elevated)]'
              }`}
            >
              <span className="flex items-center gap-3.5 truncate">
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#ff6600]' : ''}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count !== undefined && item.count > 0 && (
                <span className="text-xs px-1.5 py-0.5 rounded-full bg-[#ff6600]/15 text-[#ff6600] font-semibold">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <hr className="border-[var(--yt-border)]" />

      {/* Subscribed Channels Quick List */}
      {subscribedChannels.length > 0 && (
        <>
          <div className="flex flex-col gap-0.5">
            <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--yt-text-secondary)]">
              My Subscriptions
            </div>
            {subscribedChannels.slice(0, 10).map((ch) => {
              const active =
                activeSection === 'subscriptions' && selectedSubChannelId === ch.channelId;
              return (
                <button
                  key={ch.channelId}
                  type="button"
                  onClick={() => {
                    onSelectSubChannel(ch.channelId);
                    if (isOverlay) onCloseOverlay();
                  }}
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--yt-bg-elevated)] font-semibold text-[var(--yt-text)]'
                      : 'hover:bg-[var(--yt-bg-elevated)] text-[var(--yt-text)]/85'
                  }`}
                >
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span
                      className="w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: getChannelColor(ch.name) }}
                    >
                      {getChannelInitials(ch.name)}
                    </span>
                  )}
                  <span className="truncate">{ch.name}</span>
                </button>
              );
            })}
          </div>
          <hr className="border-[var(--yt-border)]" />
        </>
      )}

      {/* Personal Library */}
      <div className="flex flex-col gap-0.5">
        <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--yt-text-secondary)]">
          You
        </div>
        {libraryItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                if (isOverlay) onCloseOverlay();
              }}
              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--yt-bg-elevated)] font-semibold text-[var(--yt-text)]'
                  : 'text-[var(--yt-text)]/85 hover:bg-[var(--yt-bg-elevated)]'
              }`}
            >
              <span className="flex items-center gap-3.5 truncate">
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-[#ff6600]' : ''}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.count > 0 && (
                <span className="text-xs text-[var(--yt-text-secondary)] font-medium">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <hr className="border-[var(--yt-border)]" />

      {/* Browse by Era */}
      <div className="flex flex-col gap-0.5">
        <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--yt-text-secondary)] flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5" />
          First Recommended
        </div>
        {ERAS.map((era) => {
          const active = selectedEra === era.id && activeSection === 'home';
          return (
            <button
              key={era.id}
              type="button"
              onClick={() => {
                onSelectEra(era.id);
                if (isOverlay) onCloseOverlay();
              }}
              className={`text-left px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                active
                  ? 'bg-[#ff6600]/15 text-[#ff6600] font-semibold'
                  : 'text-[var(--yt-text-secondary)] hover:bg-[var(--yt-bg-elevated)] hover:text-[var(--yt-text)]'
              }`}
            >
              {era.label}
            </button>
          );
        })}
      </div>

      <hr className="border-[var(--yt-border)]" />

      {/* Top HN Channels */}
      {channels.length > 0 && (
        <div className="flex flex-col gap-0.5">
          <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-[var(--yt-text-secondary)]">
            Top HN Channels
          </div>
          {channels.slice(0, 8).map((ch) => {
            const active = selectedChannel === ch.name;
            return (
              <button
                key={ch.name}
                type="button"
                onClick={() => {
                  onSelectChannel(active ? '' : ch.name);
                  if (isOverlay) onCloseOverlay();
                }}
                className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--yt-bg-elevated)] font-semibold'
                    : 'hover:bg-[var(--yt-bg-elevated)] text-[var(--yt-text)]/85'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-full text-[10px] font-bold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: getChannelColor(ch.name) }}
                  >
                    {getChannelInitials(ch.name)}
                  </span>
                  <span className="truncate text-xs">{ch.name}</span>
                </span>
                <span className="text-[11px] text-[var(--yt-text-secondary)] shrink-0">
                  {ch.videoCount}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Strict HN Gate + Rust Telemetry Footer */}
      <div className="mt-auto pt-3 flex flex-col gap-2">
        <button
          type="button"
          onClick={() => {
            onOpenGateModal();
            if (isOverlay) onCloseOverlay();
          }}
          className="text-left p-3 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)] hover:border-[#ff6600]/50 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ff6600] mb-1">
            <ShieldCheck className="w-4 h-4" />
            Strict HN Gate Policy
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--yt-text-secondary)]">
            Every video here has been recommended across{' '}
            <strong className="text-[var(--yt-text)]">
              {stats?.gateMinYears ?? 2}+ years
            </strong>{' '}
            and{' '}
            <strong className="text-[var(--yt-text)]">
              {stats?.gateMinRecommendations ?? 5}+ HN mentions
            </strong>
            . Click to test any YouTube URL.
          </p>
        </button>

        {stats && (
          <div
            className="px-3 py-2 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)] text-[11px] text-[var(--yt-text-secondary)] flex items-center justify-between gap-2"
            title={`${stats.runtimeMode} · ${stats.cpuTimeMs}ms cumulative CPU time`}
          >
            <span className="flex items-center gap-1.5 font-medium text-[var(--yt-text)]/80">
              <Cpu className="w-3.5 h-3.5 text-emerald-500" />
              Rust API
            </span>
            <span className="font-mono text-[10px] text-emerald-500">
              {stats.rssMb.toFixed(1)} MB RAM
            </span>
          </div>
        )}
      </div>
    </aside>
  );

  if (isOverlay) {
    return (
      <div className="fixed inset-0 z-50 flex">
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
          onClick={onCloseOverlay}
        />
        <div className="relative z-10 h-full pt-14 bg-[var(--yt-bg)] shadow-2xl">
          {content}
        </div>
      </div>
    );
  }

  return content;
}
