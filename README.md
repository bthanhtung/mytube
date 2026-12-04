# MyTube

**A clean, distraction-free YouTube alternative — restricted to timeless videos repeatedly recommended on Hacker News over the years, plus your own clean Subscriptions feed.**

Powered by an ultra-lean **Rust backend** (~2.5 MB stripped single binary, **~3.3 MB RAM** at idle) and a fast **React + TypeScript + Tailwind CSS** frontend.

![MyTube Demo Preview](./docs/preview.svg)

---

## Why MyTube?

Modern YouTube optimizes for watch-time addiction — flooding your home page with clickbait, low-effort spam channels, endless Shorts, and algorithmic rabbit holes.

**MyTube** flips that completely:

- **Zero Algorithm Slop & Zero Junk Channels** — Your home feed contains *only* high-signal talks, lectures, demos, and deep dives that Hacker News readers have repeatedly recommended across multiple years (`2007–2026`).
- **Proof of Longevity (HN Gate)** — Every video shows *why* it earned its spot: total HN recommendations, a **2007–2026 year-by-year recurrence timeline**, clickable links to real `news.ycombinator.com` threads, and verified HN comment excerpts. Paste any YouTube URL into the **HN Gate** to verify live — non-HN fluff is strictly rejected.
- **Clean, Chronological Subscriptions (No Shorts Clutter)** — Follow only the YouTube channels you actually care about:
  - **Not logged into YouTube?** Search any channel name directly inside MyTube (zero API key, zero login) and click **Subscribe**.
  - **Already logged into YouTube on Chrome?** Use the bundled **1-Click Chrome Extension** (`extension/`) — or optional Google OAuth2 — to sync all your subscribed channels directly from your YouTube profile in 1 click.
  - **Hide Shorts** is enabled by default so short-form clutter stays out of your way.
- **Privacy-First & Transparent Playback (Ads Policy)** —
  - **MyTube itself is 100% ad-free**: zero banners, zero trackers, zero sponsored cards, zero algorithmic spam.
  - **Inside the video player**: videos stream via YouTube's official privacy-enhanced `youtube-nocookie.com` embed — removing homepage, sidebar, feed, and Shorts ads as well as ad-personalization cookies. Because playback uses the official YouTube embed (keeping the Rust server ultra-lightweight and compliant), monetized channels may still show occasional YouTube pre-roll ads unless viewed with Brave, uBlock Origin, or YouTube Premium.
  - Includes Theater Mode (`T`), Watch Later, Watch History, Liked Videos, and a distraction-free *Up Next* rail sourced strictly from HN classics or your own subscriptions.
- **Ultra-Low RAM & CPU Usage** — Designed in Rust to run effortlessly on a laptop, Raspberry Pi, or tiny VPS:
  - Single-threaded Tokio event loop (`Builder::new_current_thread`) — no wasted worker thread stacks or background polling.
  - Compile-time embedded catalog with pre-lowercased search index (`Box<str>`) and pre-computed perennial scores.
  - Compact summary DTOs, bounded in-memory TTL caches, gzip compression, and immutable static asset caching served directly from one **~2.5 MB** release binary (no Node.js runtime required in production).
  - Live RSS RAM & CPU telemetry built into `/api/health` and `/api/stats`.

---

## Performance & Resource Footprint (Measured)

Measured directly on the compiled single-binary release (`mytube-server`, macOS arm64, single-threaded Tokio event loop, zero background polling):

| Workload / Metric | Measured Result |
| --- | --- |
| **Release Binary Size** | **2.6 MB** (LTO + `opt-level = "s"` + stripped, includes embedded HN catalog + TLS + SPA server) |
| **Frontend Bundle (gzip)** | **~100 KB** (`93.1 KB` JS + `7.5 KB` CSS) |
| **Idle Startup RAM (RSS)** | **~3.3–3.8 MB** |
| **Idle CPU Usage** | **0.0%** (`3.2 ms` total startup CPU time, zero background timers) |
| **100 Local API Requests** *(search + filter + detail)* | **0.29 ms/req** (`28.5 ms` total) · **6.2 MB RAM** · `11.8 ms` cumulative CPU |
| **After Live Outbound HTTPS/TLS** *(HN Algolia / YouTube RSS / Channel Search)* | **~12–15 MB RAM** · **0.0% idle CPU** once requests finish |

Live process metrics (`rssMb`, `cpuTimeMs`, `uptimeSecs`) are exposed directly via `GET /api/health` and `GET /api/stats`, and shown in real time in the MyTube sidebar (`Rust API · X.X MB RAM`).

---

## Tech Stack

| Layer | Technology | Highlights |
| --- | --- | --- |
| **Backend** | Rust (`axum`, single-thread `tokio`, `reqwest` + `rustls`, `tower-http`) | ~2.5 MB LTO stripped binary, ~3.3 MB startup RSS, zero Node.js in production |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react` | Familiar YouTube dark/light UI, lazy-loaded thumbnails, keyboard shortcuts (`/` search, `T` theater mode) |
| **Sync Extension** | Chrome Extension (Manifest V3) in [`extension/`](./extension) | 1-click sync from your logged-in Chrome YouTube session, zero API keys required |

---

## Quick Start

### 1. Run in Production Mode (Single Rust Binary — Lowest RAM & CPU)

Prerequisites: **Node.js 20+**, **pnpm**, and **Rust (`cargo`)**.

```bash
git clone https://github.com/bthanhtung/mytube.git
cd mytube

# Build the frontend bundle into dist/
pnpm install && pnpm build

# Compile the optimized Rust release binary
cd backend && cargo build --release && cd ..

# Start MyTube (serves both API + frontend on http://localhost:3001)
./backend/target/release/mytube-server
```

Open **http://localhost:3001** in your browser.

### 2. Development Mode (Vite HMR + Rust API)

```bash
# Terminal 1: Start Rust API on :3001
cd backend && cargo run --release

# Terminal 2: Start Vite dev server on :5173 (proxies /api -> :3001)
pnpm dev
```

---

## 1-Click Sync from Your Chrome YouTube Profile

### Option A: Bundled Chrome Extension (Zero Setup, Zero API Keys)
1. Open `chrome://extensions` in Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder inside this repository.
3. Refresh MyTube, open the **Subscriptions** tab, and click **Sync from your YouTube profile** — all your subscribed channels (with avatars) sync in 1 click.

### Option B: Google OAuth2 (Recommended for Public Multi-User Deployments)
Copy `.env.example` to `.env`, add your Google Cloud OAuth credentials (with **YouTube Data API v3** enabled and scope `youtube.readonly`), and restart `mytube-server`:

```env
GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3001/api/auth/google/callback
```

MyTube only uses the access token once to import your channel list and immediately discards it (zero Google tokens stored on disk).

---

## REST API Reference

| Endpoint | Description |
| --- | --- |
| `GET /api/videos` | Filter & sort HN-verified videos (`q`, `category`, `channel`, `era`, `duration`, `sort`, `section`) |
| `GET /api/videos/:id` | Full video details, real HN threads, verified HN comment excerpts, and related HN videos |
| `POST /api/videos/:id/refresh` | Sync latest HN counts & discussions live from HN Algolia |
| `POST /api/verify` | Run any YouTube URL/ID through the strict **HN Gate** (`>= 2` distinct years & `>= 5` HN mentions) |
| `GET /api/channels/search?q=` | Zero-API-key YouTube channel search (returns channel ID, handle, subscribers, avatar) |
| `GET /api/subscriptions` | List your subscribed channels |
| `POST /api/subscriptions` | Subscribe by channel ID, `@handle`, channel URL, or video URL |
| `POST /api/subscriptions/import` | Bulk-import channels from Chrome Extension JSON, Google Takeout `subscriptions.csv`, or `@handle` list |
| `GET /api/subscriptions/feed` | Chronological RSS feed across subscribed channels (`hideShorts=true`, `channelId`, `q`, `refresh`) |
| `DELETE /api/subscriptions/:id` | Unsubscribe from a channel |
| `GET /api/auth/google/*` | Optional Google OAuth2 read-only YouTube sync (`status`, `start`, `callback`) |
| `GET /api/stats` & `GET /api/health` | Catalog stats and live Rust process RSS RAM & CPU telemetry |

---

## Project Structure

```text
MyTube/
├── backend/                  # Ultra-low-RAM Rust server (axum + single-thread tokio)
│   ├── data/videos.json      # 80 verified perennial HN videos (2007–2026)
│   └── src/
│       ├── main.rs           # HTTP router, static SPA serving, gzip, graceful shutdown
│       ├── catalog.rs        # Pre-indexed in-memory HN video search & ranking
│       ├── hn_gate.rs        # Live HN Algolia + YouTube oEmbed verifier & TTL cache
│       ├── subscriptions.rs  # Zero-key YouTube channel search, Atom RSS parser & cache
│       ├── google_oauth.rs   # Optional Google OAuth2 read-only YouTube sync
│       └── metrics.rs        # POSIX/macOS/Linux live RSS RAM & CPU measurement
├── extension/                # Manifest V3 Chrome Extension for 1-click YouTube sync
├── src/                      # React 19 + TypeScript + Tailwind CSS frontend
├── .env.example              # Optional Google OAuth2 configuration template
└── README.md
```

## License

Copyright (c) 2026 **TungDaDev** ([@bthanhtung](https://github.com/bthanhtung)).

Licensed under the **[PolyForm Noncommercial License 1.0.0](./LICENSE)** (`PolyForm-Noncommercial-1.0.0`):
- **Free for noncommercial use**: You may read, run, modify, and share this project for personal, educational, and noncommercial purposes.
- **Commercial use prohibited without permission**: Any commercial use (including selling, hosting as a paid service, or internal commercial business use) is strictly prohibited without prior written permission from the author. For commercial licensing inquiries, contact `bthanhtung.se@gmail.com`.
