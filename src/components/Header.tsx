import { useEffect, useRef } from 'react';
import {
  Clock,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  onOpenGateModal: () => void;
  onOpenWatchLater: () => void;
  watchLaterCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function Header({
  searchQuery,
  onSearchChange,
  onToggleSidebar,
  onGoHome,
  onOpenGateModal,
  onOpenWatchLater,
  watchLaterCount,
  isDark,
  onToggleTheme,
}: HeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-40 h-14 px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-4 bg-[var(--yt-bg)]/95 backdrop-blur-md border-b border-[var(--yt-border)]">
      {/* Left: Hamburger + MyTube Brand */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle navigation menu"
          className="p-2 rounded-full hover:bg-[var(--yt-bg-elevated)] transition-colors cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-1.5 group cursor-pointer"
          title="MyTube Home — HN Perennial Videos"
        >
          <span className="relative inline-flex items-center justify-center w-8 h-[22px] rounded-[6px] bg-[#ff0000] shadow-sm">
            <span className="w-0 h-0 border-t-[4.5px] border-t-transparent border-b-[4.5px] border-b-transparent border-l-[8px] border-l-white ml-0.5" />
          </span>
          <span className="text-[19px] font-bold tracking-tight leading-none">
            MyTube
          </span>
          <span className="text-[10px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#ff6600] text-white leading-none -mt-2">
            HN
          </span>
        </button>
      </div>

      {/* Center: YouTube-style pill Search Bar */}
      <div className="flex-1 max-w-[600px] flex items-center">
        <div className="flex w-full items-center rounded-full border border-[var(--yt-border)] bg-[var(--yt-surface)] focus-within:border-[#3ea6ff] overflow-hidden transition-colors">
          <div className="relative flex-1 flex items-center">
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search HN classics, speakers, topics… (Press /)"
              className="w-full bg-transparent pl-4 pr-8 py-2 text-sm text-[var(--yt-text)] placeholder:text-[var(--yt-text-secondary)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2 p-1 rounded-full text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] hover:bg-[var(--yt-bg-elevated)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="px-4 py-2 bg-[var(--yt-bg-elevated)] border-l border-[var(--yt-border)] text-[var(--yt-text-secondary)] flex items-center justify-center">
            <Search className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Right: HN Gate Verifier + Watch Later + Theme */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenGateModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs sm:text-sm font-medium bg-[#ff6600]/15 text-[#ff6600] hover:bg-[#ff6600]/25 border border-[#ff6600]/30 transition-colors cursor-pointer"
          title="Check if a YouTube video meets MyTube's Hacker News recurrence gate"
        >
          <ShieldCheck className="w-4 h-4" />
          <span className="hidden md:inline">HN Gate</span>
        </button>

        <button
          type="button"
          onClick={onOpenWatchLater}
          aria-label="Watch Later"
          title="Watch Later"
          className="relative p-2 rounded-full hover:bg-[var(--yt-bg-elevated)] transition-colors cursor-pointer"
        >
          <Clock className="w-5 h-5" />
          {watchLaterCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ff6600] text-white text-[10px] font-bold flex items-center justify-center">
              {watchLaterCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="p-2 rounded-full hover:bg-[var(--yt-bg-elevated)] transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      </div>
    </header>
  );
}
