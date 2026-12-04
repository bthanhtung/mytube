import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { HnGateResult, HnVideoDetail } from '../types';
import { verifyVideoOnHnGate } from '../lib/api';
import { getYearRangeLabel } from '../lib/format';

interface HnGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVideoAdded: (video: HnVideoDetail) => void;
  onWatchVideo: (videoId: string) => void;
}

const DEMO_CHECKS = [
  {
    label: 'Test HN Classic (Simple Made Easy)',
    value: 'https://www.youtube.com/watch?v=SxdOUGdseq4',
  },
  {
    label: 'Test HN Classic (3Blue1Brown Fourier)',
    value: 'https://www.youtube.com/watch?v=spUNpyF58BY',
  },
  {
    label: 'Test Mainstream Pop Video (Will Reject)',
    value: 'https://www.youtube.com/watch?v=JGwWNGJdvx8',
  },
];

export function HnGateModal({
  isOpen,
  onClose,
  onVideoAdded,
  onWatchVideo,
}: HnGateModalProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<HnGateResult | null>(null);

  if (!isOpen) return null;

  const runCheck = async (targetInput: string) => {
    const clean = targetInput.trim();
    if (!clean) return;
    setInput(clean);
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await verifyVideoOnHnGate(clean, false);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddToCatalog = async () => {
    if (!result || !result.qualified) return;
    setAdding(true);
    setError(null);
    try {
      const res = await verifyVideoOnHnGate(result.videoId, true);
      setResult(res);
      if (res.addedVideo) {
        onVideoAdded(res.addedVideo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add video.');
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-[var(--yt-surface)] border border-[var(--yt-border)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--yt-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#ff6600]/15 text-[#ff6600]">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold">MyTube Strict HN Gate</h2>
              <p className="text-xs text-[var(--yt-text-secondary)]">
                Verify any YouTube URL live against Hacker News history via our Rust backend
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-full hover:bg-[var(--yt-bg-elevated)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 flex flex-col gap-4 max-h-[80vh] overflow-y-auto yt-scroll">
          <div className="p-3 rounded-xl bg-[var(--yt-bg)] border border-[var(--yt-border)] text-xs text-[var(--yt-text-secondary)] leading-relaxed">
            <strong className="text-[var(--yt-text)]">Admission Rule:</strong> A YouTube video is
            only admitted into MyTube if Hacker News users have repeatedly recommended it across{' '}
            <strong className="text-[#ff6600]">at least 2 distinct years</strong> with{' '}
            <strong className="text-[#ff6600]">5+ total HN stories or comment mentions</strong>,
            and it is verified embeddable.
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCheck(input);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste YouTube URL or 11-char ID (e.g. https://youtu.be/SxdOUGdseq4)"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--yt-bg)] border border-[var(--yt-border)] text-sm text-[var(--yt-text)] placeholder:text-[var(--yt-text-secondary)] focus:outline-none focus:border-[#ff6600]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#ff6600] hover:bg-[#e55b00] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify'}
            </button>
          </form>

          {/* Quick Demo Buttons */}
          <div className="flex flex-wrap gap-1.5">
            {DEMO_CHECKS.map((demo) => (
              <button
                key={demo.value}
                type="button"
                disabled={loading}
                onClick={() => void runCheck(demo.value)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--yt-bg-elevated)] hover:bg-[var(--yt-bg-hover)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)] transition-colors cursor-pointer"
              >
                {demo.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-400">
              {error}
            </div>
          )}

          {result && (
            <div
              className={`p-4 rounded-xl border ${
                result.qualified
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-red-500/10 border-red-500/35'
              }`}
            >
              <div className="flex items-start gap-3">
                {result.qualified ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">
                    {result.qualified ? 'APPROVED — Meets HN Gate' : 'REJECTED — Restricted by MyTube'}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--yt-text)]/85">
                    {result.reason}
                  </p>
                </div>
              </div>

              {result.title && (
                <div className="mt-3 p-3 rounded-lg bg-[var(--yt-bg)]/80 flex gap-3 items-center">
                  <img
                    src={`https://i.ytimg.com/vi/${result.videoId}/hqdefault.jpg`}
                    alt={result.title}
                    className="w-24 aspect-video rounded object-cover bg-black shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold line-clamp-2">{result.title}</div>
                    <div className="text-[11px] text-[var(--yt-text-secondary)] mt-0.5">
                      {result.channel}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-[var(--yt-text-secondary)]">
                      <span>{result.hnTotalRecommendations}× HN mentions</span>
                      <span>•</span>
                      <span>
                        {result.yearsRecommended.length > 0
                          ? `${result.yearsRecommended.length} yrs (${getYearRangeLabel(result.yearsRecommended)})`
                          : '0 years'}
                      </span>
                      <span>•</span>
                      <span>{result.hnStoryCount} stories</span>
                    </div>
                  </div>
                </div>
              )}

              {result.topThreads.length > 0 && (
                <div className="mt-3 flex flex-col gap-1">
                  <div className="text-[11px] font-semibold text-[var(--yt-text-secondary)]">
                    Verified HN Evidence:
                  </div>
                  {result.topThreads.slice(0, 2).map((th) => (
                    <a
                      key={th.id}
                      href={`https://news.ycombinator.com/item?id=${th.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#ff6600] hover:underline inline-flex items-center gap-1 truncate"
                    >
                      <span className="truncate">
                        [{th.year}] {th.title} ({th.points} pts)
                      </span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {result.qualified && (
                <div className="mt-4 flex items-center justify-end gap-2">
                  {result.alreadyInCatalog ? (
                    <button
                      type="button"
                      onClick={() => {
                        onWatchVideo(result.videoId);
                        onClose();
                      }}
                      className="px-4 py-2 rounded-full bg-[#ff6600] hover:bg-[#e55b00] text-white text-xs font-semibold cursor-pointer"
                    >
                      Watch on MyTube
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={adding}
                      onClick={() => void handleAddToCatalog()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {adding ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      Add to MyTube & Watch
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
