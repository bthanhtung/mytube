import { useRef, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  KeyRound,
  Loader2,
  Sparkles,
  Upload,
  X,
  Youtube,
} from 'lucide-react';

interface YouTubeSyncModalProps {
  isOpen: boolean;
  redirectUri: string;
  onClose: () => void;
  onImportData: (rawText: string) => Promise<void>;
}

export function YouTubeSyncModal({
  isOpen,
  redirectUri,
  onClose,
  onImportData,
}: YouTubeSyncModalProps) {
  const [tab, setTab] = useState<'extension' | 'oauth' | 'csv'>('extension');
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const extensionPath = './extension (inside your MyTube project folder)';
  const envSnippet = `GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com\nGOOGLE_CLIENT_SECRET=your_client_secret\nGOOGLE_REDIRECT_URI=${redirectUri}`;

  const copyText = async (text: string, which: 'path' | 'env') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'path') {
        setCopiedPath(true);
        setTimeout(() => setCopiedPath(false), 2000);
      } else {
        setCopiedEnv(true);
        setTimeout(() => setCopiedEnv(false), 2000);
      }
    } catch {
      setError('Could not copy automatically — please copy manually.');
    }
  };

  const handleImportText = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setImporting(true);
    setError(null);
    try {
      await onImportData(clean);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sync channels.');
    } finally {
      setImporting(false);
    }
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = '';
    await handleImportText(text);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />

      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-[var(--yt-surface)] border border-[var(--yt-border)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--yt-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-red-500/15 text-red-500">
              <Youtube className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold">Sync from your YouTube Profile</h2>
              <p className="text-xs text-[var(--yt-text-secondary)]">
                Import all channels you&apos;ve subscribed to on Chrome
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

        {/* Clean 3-tab selector */}
        <div className="px-5 pt-3 flex items-center gap-1.5 border-b border-[var(--yt-border)] pb-3">
          <button
            type="button"
            onClick={() => setTab('extension')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'extension'
                ? 'bg-[#ff6600] text-white'
                : 'bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Chrome Extension (1-Click)
          </button>
          <button
            type="button"
            onClick={() => setTab('oauth')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'oauth'
                ? 'bg-[#ff6600] text-white'
                : 'bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Google OAuth (Production)
          </button>
          <button
            type="button"
            onClick={() => setTab('csv')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'csv'
                ? 'bg-[#ff6600] text-white'
                : 'bg-[var(--yt-bg-elevated)] text-[var(--yt-text-secondary)] hover:text-[var(--yt-text)]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            CSV File
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4 max-h-[75vh] overflow-y-auto yt-scroll text-xs">
          {tab === 'extension' && (
            <div className="flex flex-col gap-3 leading-relaxed">
              <p className="text-[var(--yt-text)]/90 text-sm">
                Install the <strong>MyTube Sync Extension</strong> in Chrome once (no Google Cloud, no API key needed) — then click <strong>Sync from your YouTube profile</strong> to sync in <strong>1 click</strong>!
              </p>
              <ol className="list-decimal list-inside space-y-2 text-[var(--yt-text-secondary)]">
                <li>
                  Open a new tab and go to: <code className="px-1.5 py-0.5 rounded bg-[var(--yt-bg-elevated)] text-[var(--yt-text)]">chrome://extensions</code>
                </li>
                <li>
                  Enable <strong>Developer mode</strong> in the top-right corner.
                </li>
                <li>
                  Click <strong>Load unpacked</strong> → select this extension directory:
                  <div className="mt-1.5 flex items-center gap-2">
                    <code className="flex-1 px-2.5 py-2 rounded-lg bg-[var(--yt-bg)] border border-[var(--yt-border)] font-mono text-[11px] truncate text-[var(--yt-text)]">
                      {extensionPath}
                    </code>
                    <button
                      type="button"
                      onClick={() => void copyText(extensionPath, 'path')}
                      className="px-2.5 py-2 rounded-lg bg-[#ff6600] hover:bg-[#e55b00] text-white font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {copiedPath ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                      {copiedPath ? 'Copied!' : 'Copy path'}
                    </button>
                  </div>
                </li>
                <li>
                  Return to MyTube and press <strong>F5 (Refresh)</strong> — from now on, clicking <strong>Sync from your YouTube profile</strong> syncs automatically in 1 click!
                </li>
              </ol>
            </div>
          )}

          {tab === 'oauth' && (
            <div className="flex flex-col gap-3 leading-relaxed">
              <p className="text-[var(--yt-text)]/90">
                When deploying MyTube for multiple users, add your <strong>Google OAuth Client ID &amp; Secret</strong> to <code>.env</code> — clicking <strong>Sync from your YouTube profile</strong> will then open the Google account chooser and sync in <strong>1 click</strong> (skipping this modal).
              </p>
              <ol className="list-decimal list-inside space-y-1.5 text-[var(--yt-text-secondary)]">
                <li>
                  Enable{' '}
                  <a
                    href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#ff6600] underline"
                  >
                    YouTube Data API v3
                  </a>{' '}
                  in Google Cloud Console.
                </li>
                <li>
                  Create a Web OAuth Client ID with Redirect URI: <code>{redirectUri}</code>
                </li>
                <li>Create a <code>.env</code> file in the MyTube directory and restart <code>mytube-server</code>:</li>
              </ol>
              <div className="relative">
                <pre className="p-3 rounded-xl bg-[var(--yt-bg)] border border-[var(--yt-border)] font-mono text-[11px] overflow-x-auto">
                  {envSnippet}
                </pre>
                <button
                  type="button"
                  onClick={() => void copyText(envSnippet, 'env')}
                  className="absolute top-2 right-2 px-2 py-1 rounded bg-[var(--yt-bg-elevated)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedEnv ? <Check className="w-3 h-3 text-emerald-400" /> : <ClipboardCopy className="w-3 h-3" />}
                  {copiedEnv ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}

          {tab === 'csv' && (
            <div className="py-4 text-center flex flex-col items-center gap-3">
              <p className="text-[var(--yt-text-secondary)] max-w-md">
                Already have a <code>subscriptions.csv</code> file from Google Takeout? Select it below to import all your channels at once:
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.json"
                onChange={(e) => void handleCsvFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={importing}
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-full bg-[#ff6600] hover:bg-[#e55b00] text-white font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                Choose subscriptions.csv
              </button>
              {error && <p className="text-red-400">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
