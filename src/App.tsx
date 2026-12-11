import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Filter,
  Flame,
  Layers,
  Loader2,
  RotateCcw,
  Rss,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  HnVideoDetail,
  HnVideoSummary,
  NavSection,
  SortOption,
  SubscribedChannel,
  SubscriptionVideo,
  SystemStats,
} from './types';
import {
  addSubscription,
  fetchGoogleAuthStatus,
  fetchSubscriptions,
  fetchSubscriptionsFeed,
  fetchSystemStats,
  fetchVideoDetail,
  fetchVideos,
  importSubscriptionsCsv,
  refreshVideoHnStats,
  removeSubscription,
} from './lib/api';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { VideoCard } from './components/VideoCard';
import { WatchView } from './components/WatchView';
import { HnGateModal } from './components/HnGateModal';
import { SubscriptionsView } from './components/SubscriptionsView';
import { SubscriptionWatchView } from './components/SubscriptionWatchView';
import { SubscriptionVideoCard } from './components/SubscriptionVideoCard';

type HomeFeedSource = 'mix' | 'subs' | 'hn';

type HomeFeedItem =
  | { kind: 'sub'; video: SubscriptionVideo }
  | { kind: 'hn'; video: HnVideoSummary };

const STORAGE_KEYS = {
  watchLater: 'mytube_watch_later',
  liked: 'mytube_liked',
  history: 'mytube_history',
  theme: 'mytube_theme',
  homeSource: 'mytube_home_source',
};

function readStoredList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function getVideoIdFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const v = params.get('v');
  return v && /^[A-Za-z0-9_-]{11}$/.test(v) ? v : null;
}

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'perennial', label: 'HN Perennial Score' },
  { value: 'mentions', label: 'Most HN Mentions' },
  { value: 'span', label: 'Most Years Repeated' },
  { value: 'points', label: 'Highest HN Points' },
  { value: 'shortest', label: 'Shortest First' },
  { value: 'longest', label: 'Longest Deep Dives' },
  { value: 'oldest', label: 'Earliest HN Classics' },
];

const DURATION_OPTIONS = [
  { value: 'all', label: 'Any Length' },
  { value: 'short', label: 'Under 20 min' },
  { value: 'medium', label: '20–45 min' },
  { value: 'long', label: 'Deep Dive (45m+)' },
];

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) !== 'light';
    } catch {
      return true;
    }
  });

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(
    () => window.innerWidth >= 1024 && !getVideoIdFromUrl()
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    () => window.matchMedia('(max-width: 767px)').matches
  );
  const [activeVideoId, setActiveVideoId] = useState<string | null>(() => getVideoIdFromUrl());
  const [activeSubVideo, setActiveSubVideo] = useState<SubscriptionVideo | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    return tab === 'subscriptions' ? 'subscriptions' : 'home';
  });
  const [homeSource, setHomeSource] = useState<HomeFeedSource>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.homeSource);
      if (saved === 'mix' || saved === 'subs' || saved === 'hn') return saved;
    } catch {
      // ignore
    }
    return 'mix';
  });

  // Google OAuth status for 1-click Connect YouTube
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [googleRedirectUri, setGoogleRedirectUri] = useState(
    'http://localhost:3001/api/auth/google/callback'
  );

  // Subscriptions state
  const [subscribedChannels, setSubscribedChannels] = useState<SubscribedChannel[]>([]);
  const [subFeedVideos, setSubFeedVideos] = useState<SubscriptionVideo[]>([]);
  const [selectedSubChannelId, setSelectedSubChannelId] = useState('');
  const [hideShorts, setHideShorts] = useState(true);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [refreshingSubs, setRefreshingSubs] = useState(false);
  const [subsError, setSubsError] = useState<string | null>(null);
  const [subsReloadTick, setSubsReloadTick] = useState(0);
  const forceSubsRefreshRef = useRef(false);

  // Filter & Search state
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedChannel, setSelectedChannel] = useState('');
  const [selectedEra, setSelectedEra] = useState('all');
  const [selectedDuration, setSelectedDuration] = useState('all');
  const [sortBy, setSortBy] = useState<SortOption>('perennial');

  // Data from Rust backend
  const [videos, setVideos] = useState<HnVideoSummary[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [stats, setStats] = useState<SystemStats | null>(null);

  const [videoDetail, setVideoDetail] = useState<HnVideoDetail | null>(null);
  const [relatedVideos, setRelatedVideos] = useState<HnVideoSummary[]>([]);
  const [loadingWatch, setLoadingWatch] = useState(false);
  const [watchError, setWatchError] = useState<string | null>(null);
  const [isRefreshingHn, setIsRefreshingHn] = useState(false);

  // Personal library in localStorage
  const [watchLaterIds, setWatchLaterIds] = useState<string[]>(() =>
    readStoredList(STORAGE_KEYS.watchLater)
  );
  const [likedIds, setLikedIds] = useState<string[]>(() => readStoredList(STORAGE_KEYS.liked));
  const [historyIds, setHistoryIds] = useState<string[]>(() =>
    readStoredList(STORAGE_KEYS.history)
  );

  const [gateModalOpen, setGateModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Apply theme class to <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [isDark]);

  // Persist user lists
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.watchLater, JSON.stringify(watchLaterIds));
    } catch {
      // ignore
    }
  }, [watchLaterIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.liked, JSON.stringify(likedIds));
    } catch {
      // ignore
    }
  }, [likedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(historyIds));
    } catch {
      // ignore
    }
  }, [historyIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.homeSource, homeSource);
    } catch {
      // ignore
    }
  }, [homeSource]);

  // Debounce search input (160ms) to minimize API calls & CPU
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchInput), 160);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Track mobile viewport for overlay sidebar drawer
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Sync browser Back/Forward with ?v=
  useEffect(() => {
    const onPopState = () => {
      setActiveVideoId(getVideoIdFromUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load initial Rust backend stats
  const reloadStats = useCallback(async (signal?: AbortSignal) => {
    try {
      const s = await fetchSystemStats(signal);
      setStats(s);
    } catch {
      // non-fatal
    }
  }, []);

  // Handle OAuth callback query params (?tab=subscriptions&synced=... or &syncError=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const synced = params.get('synced');
    const fetched = params.get('fetched');
    const total = params.get('total');
    const syncError = params.get('syncError');

    if (synced !== null || syncError !== null) {
      setActiveSection('subscriptions');
      if (syncError) {
        showToast(syncError);
      } else {
        showToast(
          `YouTube synced! +${synced} new channels (${fetched ?? total ?? synced} found, ${total ?? synced} total)`
        );
        setSubsReloadTick((n) => n + 1);
      }
      // Clean sensitive/transient params from URL cleanly
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('synced');
      cleanUrl.searchParams.delete('fetched');
      cleanUrl.searchParams.delete('total');
      cleanUrl.searchParams.delete('syncError');
      window.history.replaceState({}, '', cleanUrl.toString());
    }
  }, [showToast]);

  useEffect(() => {
    const controller = new AbortController();
    void reloadStats(controller.signal);
    fetchSubscriptions(controller.signal)
      .then((res) => setSubscribedChannels(res.channels))
      .catch(() => {});
    fetchGoogleAuthStatus(controller.signal)
      .then((st) => {
        setGoogleOAuthConfigured(st.configured);
        setGoogleRedirectUri(st.redirectUri);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [reloadStats]);

  // Fetch Subscriptions RSS feed when viewing Subscriptions OR Home (Mix / My Subs)
  const shouldLoadSubsFeed =
    activeSection === 'subscriptions' ||
    (activeSection === 'home' && homeSource !== 'hn' && subscribedChannels.length > 0);

  useEffect(() => {
    if (!shouldLoadSubsFeed) return;
    const controller = new AbortController();
    setLoadingSubs(true);
    setSubsError(null);

    const shouldForceRefresh = forceSubsRefreshRef.current;
    forceSubsRefreshRef.current = false;

    fetchSubscriptionsFeed(
      {
        channelId:
          activeSection === 'subscriptions' ? selectedSubChannelId || undefined : undefined,
        q: debouncedQuery || undefined,
        hideShorts,
        refresh: shouldForceRefresh,
      },
      controller.signal
    )
      .then((res) => {
        setSubscribedChannels(res.channels);
        setSubFeedVideos(res.videos);
        setLoadingSubs(false);
        setRefreshingSubs(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setSubsError(err instanceof Error ? err.message : 'Failed to load subscriptions feed.');
        setLoadingSubs(false);
        setRefreshingSubs(false);
      });

    return () => controller.abort();
  }, [
    shouldLoadSubsFeed,
    activeSection,
    selectedSubChannelId,
    debouncedQuery,
    hideShorts,
    subsReloadTick,
    subscribedChannels.length,
  ]);

  // Fetch filtered videos from Rust backend
  const isPersonalSection =
    activeSection === 'history' || activeSection === 'watch-later' || activeSection === 'liked';

  useEffect(() => {
    if (activeSection === 'subscriptions') return;
    const controller = new AbortController();
    setLoadingFeed(true);
    setFeedError(null);

    const params = isPersonalSection
      ? { q: debouncedQuery, sort: sortBy }
      : {
          q: debouncedQuery,
          category: selectedCategory,
          channel: selectedChannel,
          era: selectedEra,
          duration: selectedDuration,
          sort: sortBy,
          section: activeSection,
        };

    fetchVideos(params, controller.signal)
      .then((res) => {
        setVideos(res.videos);
        setLoadingFeed(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setFeedError(
          err instanceof Error
            ? err.message
            : 'Could not reach the MyTube Rust backend API.'
        );
        setLoadingFeed(false);
      });

    return () => controller.abort();
  }, [
    debouncedQuery,
    selectedCategory,
    selectedChannel,
    selectedEra,
    selectedDuration,
    sortBy,
    activeSection,
    isPersonalSection,
  ]);

  // Fetch selected video details when watching
  useEffect(() => {
    if (!activeVideoId) {
      setVideoDetail(null);
      setRelatedVideos([]);
      setWatchError(null);
      document.title = 'MyTube — Videos Repeatedly Recommended on Hacker News';
      return;
    }

    const controller = new AbortController();
    setLoadingWatch(true);
    setWatchError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    fetchVideoDetail(activeVideoId, controller.signal)
      .then((res) => {
        setVideoDetail(res.video);
        setRelatedVideos(res.related);
        setLoadingWatch(false);
        document.title = `${res.video.title} — MyTube (HN)`;
        setHistoryIds((prev) => [
          res.video.id,
          ...prev.filter((id) => id !== res.video.id),
        ].slice(0, 50));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setWatchError(
          err instanceof Error
            ? err.message
            : 'Video not found in MyTube’s HN-restricted catalog.'
        );
        setLoadingWatch(false);
      });

    return () => controller.abort();
  }, [activeVideoId]);

  const navigateToVideo = useCallback((videoId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('v', videoId);
    window.history.pushState({}, '', url.toString());
    setActiveSubVideo(null);
    setActiveVideoId(videoId);
    setSidebarOpen(false);
  }, []);

  const navigateHome = useCallback((resetFilters = false) => {
    const url = new URL(window.location.href);
    url.searchParams.delete('v');
    window.history.pushState({}, '', url.toString());
    setActiveVideoId(null);
    setActiveSubVideo(null);
    if (resetFilters) {
      setActiveSection('home');
      setSelectedCategory('All');
      setSelectedChannel('');
      setSelectedEra('all');
      setSelectedDuration('all');
      setSelectedSubChannelId('');
      setSearchInput('');
      setDebouncedQuery('');
      setSortBy('perennial');
    }
  }, []);

  const handleAddSubscription = useCallback(
    async (input: string | { channelId: string; name: string; avatarUrl?: string }) => {
      const res = await addSubscription(input);
      setSubscribedChannels((prev) =>
        prev.some((c) => c.channelId === res.channel.channelId)
          ? prev
          : [...prev, res.channel]
      );
      showToast(
        res.added
          ? `Subscribed to ${res.channel.name} (${res.videoCount} latest videos)`
          : `Already subscribed to ${res.channel.name}`
      );
      if (activeSection === 'subscriptions') {
        setSubsReloadTick((n) => n + 1);
      }
      void reloadStats();
    },
    [activeSection, reloadStats, showToast]
  );

  const handleImportSubscriptionsCsv = useCallback(
    async (csvText: string) => {
      const res = await importSubscriptionsCsv(csvText);
      setSubscribedChannels(res.channels);
      showToast(`Imported ${res.added} new channels (${res.total} total)`);
      setSubsReloadTick((n) => n + 1);
      void reloadStats();
    },
    [reloadStats, showToast]
  );

  const handleRemoveSubscription = useCallback(
    async (channelId: string) => {
      await removeSubscription(channelId);
      setSubscribedChannels((prev) => prev.filter((c) => c.channelId !== channelId));
      setSubFeedVideos((prev) => prev.filter((v) => v.channelId !== channelId));
      if (selectedSubChannelId === channelId) {
        setSelectedSubChannelId('');
      }
      if (activeSubVideo?.channelId === channelId) {
        setActiveSubVideo(null);
      }
      showToast('Unsubscribed from channel');
    },
    [activeSubVideo?.channelId, selectedSubChannelId, showToast]
  );

  const toggleWatchLater = useCallback(
    (videoId: string) => {
      setWatchLaterIds((prev) => {
        const exists = prev.includes(videoId);
        showToast(exists ? 'Removed from Watch Later' : 'Saved to Watch Later');
        return exists ? prev.filter((id) => id !== videoId) : [videoId, ...prev];
      });
    },
    [showToast]
  );

  const toggleLike = useCallback(
    (videoId: string) => {
      setLikedIds((prev) => {
        const exists = prev.includes(videoId);
        showToast(exists ? 'Removed from Liked Videos' : 'Added to Liked Videos');
        return exists ? prev.filter((id) => id !== videoId) : [videoId, ...prev];
      });
    },
    [showToast]
  );

  const handleRefreshHn = useCallback(
    async (videoId: string) => {
      setIsRefreshingHn(true);
      try {
        const updated = await refreshVideoHnStats(videoId);
        setVideoDetail(updated);
        showToast('Synced live HN stats from Algolia');
        void reloadStats();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to sync live HN stats');
      } finally {
        setIsRefreshingHn(false);
      }
    },
    [reloadStats, showToast]
  );

  // Filter personal sections (History / Watch Later / Liked) preserving order
  const displayedVideos = useMemo(() => {
    if (!isPersonalSection) return videos;
    const byId = new Map(videos.map((v) => [v.id, v]));
    const sourceIds =
      activeSection === 'history'
        ? historyIds
        : activeSection === 'watch-later'
          ? watchLaterIds
          : likedIds;
    return sourceIds
      .map((id) => byId.get(id))
      .filter((v): v is HnVideoSummary => Boolean(v));
  }, [isPersonalSection, videos, activeSection, historyIds, watchLaterIds, likedIds]);

  const categories = useMemo(() => {
    const names = stats?.categories.map((c) => c.name) ?? [
      'Programming Languages',
      'Design & Philosophy',
      'Systems & Low-Level',
      'AI & Math',
      'Science & Physics',
      'History & Documentaries',
      'Computer Science',
      'Engineering & Hardware',
    ];
    return ['All', ...names];
  }, [stats]);

  const hasActiveFilters =
    selectedCategory !== 'All' ||
    selectedChannel !== '' ||
    selectedEra !== 'all' ||
    selectedDuration !== 'all' ||
    debouncedQuery.trim() !== '' ||
    activeSection !== 'home';

  const subChannelMap = useMemo(
    () => new Map(subscribedChannels.map((c) => [c.channelId, c])),
    [subscribedChannels]
  );

  // Unified Home items combining My Subscriptions + HN Recommended according to homeSource
  const isHomeMode = activeSection === 'home' && !selectedChannel && selectedEra === 'all';
  const effectiveHomeSource: HomeFeedSource = isHomeMode ? homeSource : 'hn';

  const homeFeedItems = useMemo<HomeFeedItem[]>(() => {
    if (effectiveHomeSource === 'hn') {
      return displayedVideos.map((video) => ({ kind: 'hn', video }));
    }
    if (effectiveHomeSource === 'subs') {
      return subFeedVideos.map((video) => ({ kind: 'sub', video }));
    }
    // 'mix': interleave 2 fresh subscribed uploads : 1 timeless HN classic (deduped by video ID)
    const out: HomeFeedItem[] = [];
    const seen = new Set<string>();
    let si = 0;
    let hi = 0;
    while (si < subFeedVideos.length || hi < displayedVideos.length) {
      for (let k = 0; k < 2 && si < subFeedVideos.length; k++) {
        const v = subFeedVideos[si++];
        if (!seen.has(v.id)) {
          seen.add(v.id);
          out.push({ kind: 'sub', video: v });
        }
      }
      if (hi < displayedVideos.length) {
        const v = displayedVideos[hi++];
        if (!seen.has(v.id)) {
          seen.add(v.id);
          out.push({ kind: 'hn', video: v });
        }
      }
    }
    return out;
  }, [effectiveHomeSource, displayedVideos, subFeedVideos]);

  const sectionHeading = useMemo(() => {
    if (selectedChannel) return `Channel: ${selectedChannel}`;
    switch (activeSection) {
      case 'hall-of-fame':
        return 'HN Hall of Fame (40+ Recommendations)';
      case 'multi-year':
        return 'Multi-Year Classics (8+ Distinct Years on HN)';
      case 'history':
        return 'Watch History';
      case 'watch-later':
        return 'Watch Later';
      case 'liked':
        return 'Liked Videos';
      default:
        if (selectedEra !== 'all') return `HN Classics First Recommended ${selectedEra}`;
        if (homeSource === 'subs') return 'My Subscribed Channels';
        if (homeSource === 'mix' && subscribedChannels.length > 0) {
          return 'Home · My Subscriptions + HN Classics';
        }
        return 'Repeatedly Recommended on Hacker News';
    }
  }, [activeSection, selectedChannel, selectedEra, homeSource, subscribedChannels.length]);

  const isOverlaySidebar = Boolean(activeVideoId || activeSubVideo) || isMobileViewport;

  return (
    <div className="min-h-screen bg-[var(--yt-bg)] text-[var(--yt-text)] flex flex-col">
      <Header
        searchQuery={searchInput}
        onSearchChange={(q) => {
          setSearchInput(q);
          if (activeVideoId || activeSubVideo) navigateHome(false);
        }}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onGoHome={() => navigateHome(true)}
        onOpenGateModal={() => setGateModalOpen(true)}
        onOpenWatchLater={() => {
          navigateHome(false);
          setActiveSection('watch-later');
          setSelectedChannel('');
        }}
        watchLaterCount={watchLaterIds.length}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <div className="flex flex-1 min-w-0">
        <Sidebar
          isOpen={sidebarOpen}
          isOverlay={isOverlaySidebar}
          activeSection={activeSection}
          selectedEra={selectedEra}
          selectedChannel={selectedChannel}
          channels={stats?.topChannels ?? []}
          subscribedChannels={subscribedChannels}
          selectedSubChannelId={selectedSubChannelId}
          stats={stats}
          historyCount={historyIds.length}
          watchLaterCount={watchLaterIds.length}
          likedCount={likedIds.length}
          onSelectSection={(sec) => {
            navigateHome(false);
            setActiveSection(sec);
            setSelectedChannel('');
            if (sec === 'subscriptions') setSelectedSubChannelId('');
            if (sec !== 'home') setSelectedEra('all');
          }}
          onSelectEra={(era) => {
            navigateHome(false);
            setActiveSection('home');
            setSelectedEra(era);
          }}
          onSelectChannel={(ch) => {
            navigateHome(false);
            setActiveSection('home');
            setSelectedChannel(ch);
          }}
          onSelectSubChannel={(cid) => {
            navigateHome(false);
            setActiveSection('subscriptions');
            setSelectedSubChannelId(cid);
          }}
          onCloseOverlay={() => setSidebarOpen(false)}
          onOpenGateModal={() => setGateModalOpen(true)}
        />

        {/* Main Content Area */}
        <main className="flex-1 min-w-0">
          {activeSubVideo ? (
            <SubscriptionWatchView
              video={activeSubVideo}
              channelAvatarUrl={
                subscribedChannels.find((c) => c.channelId === activeSubVideo.channelId)?.avatarUrl
              }
              upNext={subFeedVideos}
              onSelectVideo={(vid) => {
                setActiveSubVideo(vid);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onBackToSubscriptions={() => {
                setActiveSubVideo(null);
              }}
              onUnsubscribe={(cid) => void handleRemoveSubscription(cid)}
              onNotify={showToast}
            />
          ) : activeVideoId ? (
            loadingWatch ? (
              <div className="flex flex-col items-center justify-center py-28 gap-3 text-[var(--yt-text-secondary)]">
                <Loader2 className="w-8 h-8 animate-spin text-[#ff6600]" />
                <p className="text-sm">Loading verified HN video & discussions…</p>
              </div>
            ) : watchError || !videoDetail ? (
              <div className="max-w-lg mx-auto my-20 p-6 rounded-2xl bg-[var(--yt-surface)] border border-[var(--yt-border)] text-center">
                <ShieldCheck className="w-10 h-10 text-[#ff6600] mx-auto mb-3" />
                <h2 className="text-lg font-bold">Restricted by MyTube HN Gate</h2>
                <p className="mt-2 text-sm text-[var(--yt-text-secondary)]">
                  {watchError ||
                    'This video is not in MyTube’s catalog of repeatedly recommended Hacker News videos.'}
                </p>
                <div className="mt-5 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigateHome(false)}
                    className="px-4 py-2 rounded-full bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-sm font-medium cursor-pointer"
                  >
                    Back to Feed
                  </button>
                  <button
                    type="button"
                    onClick={() => setGateModalOpen(true)}
                    className="px-4 py-2 rounded-full bg-[#ff6600] hover:bg-[#e55b00] text-white text-sm font-semibold cursor-pointer"
                  >
                    Check on HN Gate
                  </button>
                </div>
              </div>
            ) : (
              <WatchView
                video={videoDetail}
                related={relatedVideos}
                isLiked={likedIds.includes(videoDetail.id)}
                isInWatchLater={watchLaterIds.includes(videoDetail.id)}
                isChannelSubscribed={subscribedChannels.some(
                  (c) => c.name.toLowerCase() === videoDetail.channel.toLowerCase()
                )}
                isRefreshing={isRefreshingHn}
                onToggleLike={toggleLike}
                onToggleWatchLater={toggleWatchLater}
                onSubscribeChannel={(chUrl) => {
                  void handleAddSubscription(chUrl).catch((err) =>
                    showToast(err instanceof Error ? err.message : 'Could not subscribe to channel')
                  );
                }}
                onSelectVideo={navigateToVideo}
                onSelectChannel={(ch) => {
                  navigateHome(false);
                  setActiveSection('home');
                  setSelectedChannel(ch);
                }}
                onSelectCategory={(cat) => {
                  navigateHome(false);
                  setActiveSection('home');
                  setSelectedChannel('');
                  setSelectedCategory(cat);
                }}
                onBackHome={() => navigateHome(false)}
                onRefreshHn={handleRefreshHn}
                onNotify={showToast}
              />
            )
          ) : activeSection === 'subscriptions' ? (
            <SubscriptionsView
              channels={subscribedChannels}
              videos={subFeedVideos}
              selectedChannelId={selectedSubChannelId}
              hideShorts={hideShorts}
              loading={loadingSubs}
              refreshing={refreshingSubs}
              error={subsError}
              googleOAuthConfigured={googleOAuthConfigured}
              googleRedirectUri={googleRedirectUri}
              onSelectChannelId={setSelectedSubChannelId}
              onToggleHideShorts={() => setHideShorts((prev) => !prev)}
              onRefresh={() => {
                setRefreshingSubs(true);
                forceSubsRefreshRef.current = true;
                setSubsReloadTick((n) => n + 1);
              }}
              onAddChannel={handleAddSubscription}
              onImportCsv={handleImportSubscriptionsCsv}
              onExtensionSynced={({ found, added, total }) => {
                showToast(
                  `Synced from YouTube! Found ${found} channels (+${added} new, ${total} total)`
                );
                setSubsReloadTick((n) => n + 1);
                void reloadStats();
              }}
              onRemoveChannel={handleRemoveSubscription}
              onWatchVideo={(vid) => {
                setActiveSubVideo(vid);
                setSidebarOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : (
            <div className="w-full">
              {/* Sticky Home Source Switcher + Category Chips Strip */}
              {!isPersonalSection && (
                <div className="sticky top-14 z-30 bg-[var(--yt-bg)]/95 backdrop-blur-md border-b border-[var(--yt-border)] px-4 sm:px-6 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
                  {isHomeMode && (
                    <>
                      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--yt-surface)] border border-[var(--yt-border)] shrink-0">
                        <button
                          type="button"
                          onClick={() => setHomeSource('mix')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            homeSource === 'mix'
                              ? 'bg-[#ff6600] text-white'
                              : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
                          }`}
                        >
                          <Layers className="w-3.5 h-3.5" />
                          All (Mix)
                        </button>
                        <button
                          type="button"
                          onClick={() => setHomeSource('subs')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            homeSource === 'subs'
                              ? 'bg-emerald-600 text-white'
                              : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
                          }`}
                        >
                          <Rss className="w-3.5 h-3.5" />
                          My Subscriptions
                          {subscribedChannels.length > 0 && (
                            <span className="opacity-80">({subscribedChannels.length})</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHomeSource('hn')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            homeSource === 'hn'
                              ? 'bg-[#ff6600] text-white'
                              : 'text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
                          }`}
                        >
                          <Flame className="w-3.5 h-3.5" />
                          HN Recommended
                        </button>
                      </div>
                      <span className="h-5 w-px bg-[var(--yt-border)] shrink-0 mx-0.5" />
                    </>
                  )}

                  {effectiveHomeSource !== 'subs' ? (
                    categories.map((cat) => {
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3 py-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--yt-chip-active-bg)] text-[var(--yt-chip-active-text)]'
                              : 'bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)]'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHideShorts((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                          hideShorts
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                            : 'bg-[var(--yt-chip-bg)] text-[var(--yt-text-secondary)] border-transparent'
                        }`}
                      >
                        {hideShorts && <Check className="w-3.5 h-3.5" />}
                        Hide Shorts
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection('subscriptions')}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--yt-chip-bg)] hover:bg-[var(--yt-chip-hover)] text-[var(--yt-text)] whitespace-nowrap cursor-pointer"
                      >
                        Sync / Manage Channels →
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="px-4 sm:px-6 pt-5 pb-14 max-w-[1800px] mx-auto">
                {/* Compact HN Curated Banner */}
                {activeSection === 'home' &&
                  effectiveHomeSource === 'hn' &&
                  !hasActiveFilters &&
                  stats && (
                    <div className="mb-5 p-4 rounded-2xl bg-gradient-to-r from-[#ff6600]/15 via-[var(--yt-surface)] to-[var(--yt-surface)] border border-[#ff6600]/25 flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#ff6600]">
                          <Flame className="w-4 h-4" />
                          Hacker News Perennial Video Archive
                        </div>
                        <p className="mt-1 text-sm text-[var(--yt-text)]/90 max-w-2xl">
                          Zero algorithm slop. Only the{' '}
                          <strong>{stats.totalVideos} timeless talks, lectures &amp; deep dives</strong>{' '}
                          that Hacker News readers keep citing year after year (
                          {stats.earliestYear}–{stats.latestYear},{' '}
                          {stats.totalRecommendations.toLocaleString()}+ verified HN mentions).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGateModalOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#ff6600] hover:bg-[#e55b00] text-white text-xs font-semibold transition-colors cursor-pointer shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        Test a YouTube URL
                      </button>
                    </div>
                  )}

                {/* Feed Heading + Duration & Sort Controls */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center flex-wrap gap-2">
                    <h1 className="text-base sm:text-lg font-bold tracking-tight">
                      {sectionHeading}
                    </h1>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] font-medium">
                      {homeFeedItems.length} {homeFeedItems.length === 1 ? 'video' : 'videos'}
                    </span>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => navigateHome(true)}
                        className="inline-flex items-center gap-1 text-xs text-[#ff6600] hover:underline ml-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset filters
                      </button>
                    )}
                  </div>

                  {!isPersonalSection && effectiveHomeSource !== 'subs' && (
                    <div className="flex items-center flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--yt-surface)] border border-[var(--yt-border)] text-xs">
                        <Filter className="w-3.5 h-3.5 text-[var(--yt-text-secondary)]" />
                        <select
                          value={selectedDuration}
                          onChange={(e) => setSelectedDuration(e.target.value)}
                          aria-label="Filter by duration"
                          className="bg-transparent text-[var(--yt-text)] focus:outline-none cursor-pointer"
                        >
                          {DURATION_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              className="bg-[var(--yt-surface)] text-[var(--yt-text)]"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--yt-surface)] border border-[var(--yt-border)] text-xs">
                        <ArrowUpDown className="w-3.5 h-3.5 text-[var(--yt-text-secondary)]" />
                        <select
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value as SortOption)}
                          aria-label="Sort videos"
                          className="bg-transparent text-[var(--yt-text)] focus:outline-none cursor-pointer"
                        >
                          {SORT_OPTIONS.map((opt) => (
                            <option
                              key={opt.value}
                              value={opt.value}
                              className="bg-[var(--yt-surface)] text-[var(--yt-text)]"
                            >
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                {/* Video Grid / States */}
                {(effectiveHomeSource === 'subs' && loadingSubs) ||
                (effectiveHomeSource !== 'subs' && loadingFeed) ? (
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
                ) : feedError && effectiveHomeSource !== 'subs' ? (
                  <div className="p-8 rounded-2xl bg-[var(--yt-surface)] border border-red-500/30 text-center max-w-lg mx-auto my-10">
                    <p className="text-sm font-semibold text-red-400">{feedError}</p>
                    <p className="mt-2 text-xs text-[var(--yt-text-secondary)]">
                      Make sure the MyTube Rust backend server is running on port 3001.
                    </p>
                  </div>
                ) : homeFeedItems.length === 0 ? (
                  <div className="py-20 text-center max-w-md mx-auto">
                    {effectiveHomeSource === 'subs' ? (
                      <>
                        <Rss className="w-9 h-9 text-emerald-400 mx-auto mb-3" />
                        <p className="text-base font-semibold">
                          {subscribedChannels.length === 0
                            ? 'No YouTube channels synced yet'
                            : 'No matching videos found'}
                        </p>
                        <p className="mt-1.5 text-sm text-[var(--yt-text-secondary)]">
                          {subscribedChannels.length === 0
                            ? 'Click below to sync 1-click from YouTube or search and add your favorite channels.'
                            : 'Try turning off Hide Shorts or clearing your search query.'}
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveSection('subscriptions')}
                            className="px-4 py-2 rounded-full bg-[#ff0000] hover:bg-[#d90000] text-white text-xs font-semibold cursor-pointer"
                          >
                            Sync / Add YouTube Channels →
                          </button>
                          <button
                            type="button"
                            onClick={() => setHomeSource('hn')}
                            className="px-4 py-2 rounded-full bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-xs font-semibold cursor-pointer"
                          >
                            Browse HN Recommended
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-base font-semibold">No matching HN-verified videos</p>
                        <p className="mt-1.5 text-sm text-[var(--yt-text-secondary)]">
                          {isPersonalSection
                            ? `Your ${sectionHeading.toLowerCase()} list is empty.`
                            : 'Try clearing a filter, or test a YouTube URL directly against the MyTube HN Gate.'}
                        </p>
                        <div className="mt-4 flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigateHome(true)}
                            className="px-4 py-2 rounded-full bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-xs font-semibold cursor-pointer"
                          >
                            Show All Classics
                          </button>
                          <button
                            type="button"
                            onClick={() => setGateModalOpen(true)}
                            className="px-4 py-2 rounded-full bg-[#ff6600] hover:bg-[#e55b00] text-white text-xs font-semibold cursor-pointer"
                          >
                            Check URL on HN Gate
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
                    {homeFeedItems.map((item) =>
                      item.kind === 'sub' ? (
                        <SubscriptionVideoCard
                          key={`sub-${item.video.id}`}
                          video={item.video}
                          channelMeta={subChannelMap.get(item.video.channelId)}
                          onWatch={(vid) => {
                            setActiveSubVideo(vid);
                            setSidebarOpen(false);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          onSelectChannel={(cid) => {
                            setActiveSection('subscriptions');
                            setSelectedSubChannelId(cid);
                          }}
                        />
                      ) : (
                        <VideoCard
                          key={`hn-${item.video.id}`}
                          video={item.video}
                          isInWatchLater={watchLaterIds.includes(item.video.id)}
                          onSelect={navigateToVideo}
                          onToggleWatchLater={toggleWatchLater}
                          onSelectChannel={(ch) => {
                            setActiveSection('home');
                            setSelectedChannel(ch);
                          }}
                        />
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Live HN Gate Modal */}
      <HnGateModal
        isOpen={gateModalOpen}
        onClose={() => setGateModalOpen(false)}
        onVideoAdded={(vid) => {
          showToast(`Added "${vid.title}" to MyTube!`);
          void reloadStats();
          navigateToVideo(vid.id);
          setGateModalOpen(false);
        }}
        onWatchVideo={(vidId) => navigateToVideo(vidId)}
      />

      {/* Bottom Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#212121] text-white text-xs font-medium shadow-xl border border-white/10">
          {toast}
        </div>
      )}
    </div>
  );
}
