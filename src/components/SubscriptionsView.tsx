import { useEffect, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import type {
  ChannelSearchResult,
  SubscribedChannel,
  SubscriptionVideo,
} from '../types';
import { searchYouTubeChannels } from '../lib/api';
import {
  formatCompactNumber,
  formatRelativeDate,
  getChannelColor,
  getChannelInitials,
} from '../lib/format';
import { YouTubeSyncModal } from './YouTubeSyncModal';

interface SubscriptionsViewProps {
  channels: SubscribedChannel[];
  videos: SubscriptionVideo[];
  selectedChannelId: string;
  hideShorts: boolean;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  googleOAuthConfigured: boolean;
  googleRedirectUri: string;
  onSelectChannelId: (channelId: string) => void;
  onToggleHideShorts: () => void;
  onRefresh: () => void;
  onAddChannel: (
    input: string | { channelId: string; name: string; avatarUrl?: string }
  ) => Promise<void>;
  onImportCsv: (csvText: string) => Promise<void>;
  onExtensionSynced: (summary: { found: number; added: number; total: number }) => void;
  onRemoveChannel: (channelId: string) => Promise<void>;
  onWatchVideo: (video: SubscriptionVideo) => void;
}

const STARTER_CHANNELS = [
  { channelId: 'UCYO_jab_esuFRV4b17AJtAw', name: '3Blue1Brown' },
  { channelId: 'UCHnyfMqiRRG1u-2MsSQLbXA', name: 'Veritasium' },
  { channelId: 'UCS0N5baNlQWJCUrhCEo8WlA', name: 'Ben Eater' },
  { channelId: 'UC9-y-6csu5WGm29I7JiwpnA', name: 'Computerphile' },
  { channelId: 'UCsBjURrPoezykLs9EqgamOA', name: 'Fireship' },
  { channelId: 'UCabsTV34JwALXKGMqHpvUiA', name: 'VTV24' },
];

export function SubscriptionsView({
  channels,
  videos,
  selectedChannelId,
  hideShorts,
  loading,
  refreshing,
  error,
  googleOAuthConfigured,
  googleRedirectUri,
  onSelectChannelId,
  onToggleHideShorts,
  onRefresh,
  onAddChannel,
  onImportCsv,
  onExtensionSynced,
  onRemoveChannel,
  onWatchVideo,
}: SubscriptionsViewProps) {
  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<ChannelSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [subscribingId, setSubscribingId] = useState<string | null>(null);

  const [extensionReady, setExtensionReady] = useState<boolean>(
    () => document.documentElement.dataset.mytubeExtension === '1'
  );
  const [syncingExtension, setSyncingExtension] = useState(false);

  const [showManage, setShowManage] = useState(false);
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const onReady = () => setExtensionReady(true);
    window.addEventListener('mytube-extension-ready', onReady);

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || !event.data || event.data.type !== 'MYTUBE_SYNC_RESULT') {
        return;
      }
      setSyncingExtension(false);
      if (event.data.ok) {
        setActionError(null);
        onExtensionSynced({
          found: Number(event.data.found ?? 0),
          added: Number(event.data.added ?? 0),
          total: Number(event.data.total ?? 0),
        });
      } else {
        setActionError(
          typeof event.data.error === 'string'
            ? event.data.error
            : 'Extension sync failed.'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('mytube-extension-ready', onReady);
      window.removeEventListener('message', onMessage);
    };
  }, [onExtensionSynced]);

  const subscribedIds = new Set(channels.map((c) => c.channelId));

  const handleSyncYouTubeProfile = () => {
    setActionError(null);
    if (extensionReady || document.documentElement.dataset.mytubeExtension === '1') {
      // True 1-click automation via MyTube Chrome Extension!
      setSyncingExtension(true);
      window.postMessage({ type: 'MYTUBE_SYNC_REQUEST' }, window.location.origin);
      return;
    }
    if (googleOAuthConfigured) {
      // Production 1-click Google OAuth sync straight from logged-in YouTube profile
      window.location.href = '/api/auth/google/start';
    } else {
      setShowSyncModal(true);
    }
  };

  const handleSearchOrAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    setActionError(null);

    const looksLikeDirectUrl =
      q.includes('youtube.com/') ||
      q.includes('youtu.be/') ||
      (q.startsWith('UC') && q.length === 24);

    if (looksLikeDirectUrl) {
      setSearching(true);
      try {
        await onAddChannel(q);
        setSearchInput('');
        setSearchResults([]);
        setHasSearched(false);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to subscribe.');
      } finally {
        setSearching(false);
      }
      return;
    }

    setSearching(true);
    setHasSearched(true);
    try {
      const res = await searchYouTubeChannels(q);
      setSearchResults(res.channels);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to search YouTube channels.');
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleToggleSearchChannel = async (ch: ChannelSearchResult) => {
    setSubscribingId(ch.channelId);
    setActionError(null);
    try {
      if (subscribedIds.has(ch.channelId)) {
        await onRemoveChannel(ch.channelId);
      } else {
        await onAddChannel({
          channelId: ch.channelId,
          name: ch.name,
          avatarUrl: ch.avatarUrl,
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSubscribingId(null);
    }
  };

  const handleQuickStarter = async (st: { channelId: string; name: string }) => {
    setSubscribingId(st.channelId);
    setActionError(null);
    try {
      await onAddChannel({ channelId: st.channelId, name: st.name });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to subscribe.');
    } finally {
      setSubscribingId(null);
    }
  };

  return (
    <div className="w-full px-4 sm:px-6 pt-5 pb-14 max-w-[1800px] mx-auto">
      {/* Ultra-Clean Dual-Path Card:
          1) Logged into YouTube on Chrome -> click "Sync from your YouTube profile"
          2) Not logged in -> search any channel name & click Subscribe */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--yt-surface)] border border-[var(--yt-border)] mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#ff6600]">
              <Rss className="w-4 h-4" />
              Subscriptions · Zero Junk · Chronological
            </div>
            <p className="mt-1 text-xs sm:text-sm text-[var(--yt-text-secondary)]">
              Đã đăng nhập YouTube trên trình duyệt? Bấm{' '}
              <strong className="text-[var(--yt-text)]">Sync from your YouTube profile</strong>.
              Chưa đăng nhập? Tìm tên kênh bên dưới rồi bấm{' '}
              <strong className="text-[var(--yt-text)]">Subscribe</strong>.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              disabled={syncingExtension}
              onClick={handleSyncYouTubeProfile}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#ff0000] hover:bg-[#d90000] disabled:opacity-60 text-white shadow-xs transition-colors cursor-pointer"
            >
              {syncingExtension ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Youtube className="w-4 h-4" />
              )}
              {syncingExtension
                ? 'Syncing YouTube…'
                : 'Sync from your YouTube profile'}
            </button>

            <button
              type="button"
              onClick={onToggleHideShorts}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                hideShorts
                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                  : 'bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] border-[var(--yt-border)]'
              }`}
            >
              {hideShorts && <Check className="w-3.5 h-3.5" />}
              Hide Shorts
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing || channels.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {channels.length > 0 && (
              <button
                type="button"
                onClick={() => setShowManage((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] transition-colors cursor-pointer"
              >
                Manage ({channels.length})
              </button>
            )}
          </div>
        </div>

        {/* Fast Channel Search / Direct URL Add */}
        <form onSubmit={(e) => void handleSearchOrAdd(e)} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--yt-text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm tên kênh YouTube (vd: Fireship, VTV24, F8 Official, 3Blue1Brown...) hoặc dán link kênh"
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[var(--yt-bg)] border border-[var(--yt-border)] text-sm text-[var(--yt-text)] placeholder:text-[var(--yt-text-secondary)] focus:outline-none focus:border-[#ff6600]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchResults([]);
                  setHasSearched(false);
                }}
                aria-label="Clear channel search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={searching || !searchInput.trim()}
            className="px-5 py-2.5 rounded-xl bg-[#ff6600] hover:bg-[#e55b00] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            {searching ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            Add Channel
          </button>
        </form>

        {actionError && (
          <div className="mt-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400 flex items-center justify-between gap-2">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="p-0.5 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Instant YouTube Channel Search Results */}
        {hasSearched && !searching && (
          <div className="mt-4 pt-4 border-t border-[var(--yt-border)]">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-[var(--yt-text-secondary)]">
                {searchResults.length > 0
                  ? `Tìm thấy ${searchResults.length} kênh — bấm Subscribe:`
                  : 'Không tìm thấy kênh nào. Thử gõ tên khác.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchResults([]);
                  setHasSearched(false);
                }}
                className="text-xs text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] cursor-pointer"
              >
                Đóng
              </button>
            </div>

            {searchResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {searchResults.slice(0, 9).map((ch) => {
                  const isSub = subscribedIds.has(ch.channelId);
                  const isBusy = subscribingId === ch.channelId;
                  return (
                    <div
                      key={ch.channelId}
                      className="p-2.5 rounded-xl bg-[var(--yt-bg)] border border-[var(--yt-border)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {ch.avatarUrl ? (
                          <img
                            src={ch.avatarUrl}
                            alt={ch.name}
                            loading="lazy"
                            className="w-10 h-10 rounded-full object-cover bg-black shrink-0"
                          />
                        ) : (
                          <span
                            className="w-10 h-10 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                            style={{ backgroundColor: getChannelColor(ch.name) }}
                          >
                            {getChannelInitials(ch.name)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{ch.name}</div>
                          <div className="text-[11px] text-[var(--yt-text-secondary)] truncate">
                            {[ch.handle, ch.subscribers].filter(Boolean).join(' • ') ||
                              ch.channelId}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleSearchChannel(ch)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                          isSub
                            ? 'bg-[var(--yt-bg-elevated)] text-emerald-400 hover:bg-red-500/15 hover:text-red-400'
                            : 'bg-[#ff0000] hover:bg-[#d90000] text-white'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isSub ? (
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
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Manage Subscribed Channels Drawer */}
        {showManage && channels.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[var(--yt-border)]">
            <div className="text-xs font-semibold text-[var(--yt-text-secondary)] mb-2">
              Subscribed Channels ({channels.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {channels.map((ch) => (
                <div
                  key={ch.channelId}
                  className="inline-flex items-center gap-2 pl-1.5 pr-1.5 py-1 rounded-full bg-[var(--yt-bg)] border border-[var(--yt-border)] text-xs"
                >
                  {ch.avatarUrl ? (
                    <img
                      src={ch.avatarUrl}
                      alt={ch.name}
                      className="w-5 h-5 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <span
                      className="w-5 h-5 rounded-full text-[9px] font-bold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: getChannelColor(ch.name) }}
                    >
                      {getChannelInitials(ch.name)}
                    </span>
                  )}
                  <span className="font-medium max-w-[180px] truncate">{ch.name}</span>
                  <button
                    type="button"
                    onClick={() => void onRemoveChannel(ch.channelId)}
                    title={`Unsubscribe from ${ch.name}`}
                    className="p-1 rounded-full text-[var(--yt-text-secondary)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Channel Filter Chips */}
      {channels.length > 0 && (
        <div className="mb-5 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => onSelectChannelId('')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              selectedChannelId === ''
                ? 'bg-[var(--yt-chip-active-bg)] text-[var(--yt-chip-active-text)]'
                : 'bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)]'
            }`}
          >
            All Channels ({channels.length})
          </button>
          {channels.map((ch) => {
            const active = selectedChannelId === ch.channelId;
            return (
              <button
                key={ch.channelId}
                type="button"
                onClick={() => onSelectChannelId(active ? '' : ch.channelId)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--yt-chip-active-bg)] text-[var(--yt-chip-active-text)]'
                    : 'bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)]'
                }`}
              >
                {ch.avatarUrl ? (
                  <img
                    src={ch.avatarUrl}
                    alt={ch.name}
                    className="w-4 h-4 rounded-full object-cover shrink-0"
                  />
                ) : (
                  <span
                    className="w-4 h-4 rounded-full text-[8px] font-bold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: getChannelColor(ch.name) }}
                  >
                    {getChannelInitials(ch.name)}
                  </span>
                )}
                {ch.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Feed Content */}
      {channels.length === 0 ? (
        <div className="py-10 px-6 rounded-2xl bg-[var(--yt-surface)] border border-[var(--yt-border)] text-center max-w-2xl mx-auto">
          <Youtube className="w-10 h-10 text-[#ff0000] mx-auto mb-3" />
          <h2 className="text-base font-bold">Chưa có kênh nào được theo dõi</h2>
          <p className="mt-1.5 text-sm text-[var(--yt-text-secondary)]">
            Nếu Chrome đã đăng nhập YouTube, bấm đồng bộ nhanh ngay bên dưới — hoặc gõ tên kênh vào
            ô tìm kiếm ở trên (không cần đăng nhập):
          </p>
          <div className="mt-4 flex items-center justify-center">
            <button
              type="button"
              disabled={syncingExtension}
              onClick={handleSyncYouTubeProfile}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#ff0000] hover:bg-[#d90000] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              {syncingExtension ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Youtube className="w-4 h-4" />
              )}
              {syncingExtension
                ? 'Syncing YouTube…'
                : 'Sync from your YouTube profile'}
            </button>
          </div>
          <div className="mt-5 pt-4 border-t border-[var(--yt-border)]">
            <div className="text-xs text-[var(--yt-text-secondary)] mb-2.5">
              Hoặc thêm nhanh các kênh chất lượng:
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {STARTER_CHANNELS.map((st) => (
                <button
                  key={st.channelId}
                  type="button"
                  disabled={subscribingId === st.channelId}
                  onClick={() => void handleQuickStarter(st)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-xs font-semibold transition-colors cursor-pointer"
                >
                  {subscribingId === st.channelId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff6600]" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-[#ff6600]" />
                  )}
                  {st.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="animate-pulse flex flex-col gap-2.5">
              <div className="aspect-video rounded-xl bg-[var(--yt-bg-elevated)]" />
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-[var(--yt-bg-elevated)] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-[var(--yt-bg-elevated)] rounded w-5/6" />
                  <div className="h-3 bg-[var(--yt-bg-elevated)] rounded w-1/2" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-6 rounded-2xl bg-[var(--yt-surface)] border border-red-500/30 text-center max-w-lg mx-auto">
          <p className="text-sm font-semibold text-red-400">{error}</p>
        </div>
      ) : videos.length === 0 ? (
        <div className="py-16 text-center text-sm text-[var(--yt-text-secondary)]">
          No matching videos found in your subscribed channels. Try disabling &ldquo;Hide
          Shorts&rdquo; or clearing search.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
          {videos.map((video) => {
            const subCh = channels.find((c) => c.channelId === video.channelId);
            return (
              <article key={video.id} className="group flex flex-col gap-2.5">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onWatchVideo(video)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onWatchVideo(video);
                    }
                  }}
                  className="relative aspect-video w-full rounded-xl overflow-hidden bg-black cursor-pointer ring-1 ring-white/5 group-hover:ring-white/20 transition-all"
                >
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  {video.isShort && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase">
                      Short
                    </span>
                  )}
                </div>

                <div className="flex gap-3 pr-1">
                  <button
                    type="button"
                    onClick={() => onSelectChannelId(video.channelId)}
                    className="w-9 h-9 rounded-full shrink-0 overflow-hidden mt-0.5 cursor-pointer"
                  >
                    {subCh?.avatarUrl ? (
                      <img
                        src={subCh.avatarUrl}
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
                      onClick={() => onWatchVideo(video)}
                      className="text-[15px] font-semibold leading-snug line-clamp-2 text-[var(--yt-text)] group-hover:text-[#ff6600] transition-colors cursor-pointer"
                    >
                      {video.title}
                    </h3>
                    <div className="mt-1 flex flex-col text-[13px] text-[var(--yt-text-secondary)] leading-snug">
                      <button
                        type="button"
                        onClick={() => onSelectChannelId(video.channelId)}
                        className="text-left truncate hover:text-[var(--yt-text)] cursor-pointer"
                      >
                        {video.channel}
                      </button>
                      <div className="flex items-center gap-1.5 text-[12px]">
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
          })}
        </div>
      )}

      <YouTubeSyncModal
        isOpen={showSyncModal}
        redirectUri={googleRedirectUri}
        onClose={() => setShowSyncModal(false)}
        onImportData={onImportCsv}
      />
    </div>
  );
}
