# Contributing to MyTube

Thank you for your interest in improving **MyTube**! We welcome bug reports, performance improvements, UI refinements, and curated Hacker News classic video suggestions.

## Ways to Contribute

- **Report bugs**: Open an issue with reproduction steps, OS/browser details, and any relevant console or server logs.
- **Propose features**: Describe the problem you want to solve and how it fits MyTube's core goals—zero algorithm slop, clean UX, and minimal RAM/CPU usage.
- **Improve code or docs**: Fork the repository, make focused changes, and open a Pull Request.

## Local Development Setup

### Prerequisites
- **Node.js 20+** and **pnpm**
- **Rust** (`rustc` + `cargo`, Edition 2024)

### Run Locally
```bash
# Install frontend dependencies
pnpm install

# Terminal 1: Start the Rust API server on :3001
cd backend && cargo run --release

# Terminal 2: Start Vite frontend dev server on :5173 (proxies /api -> :3001)
pnpm dev
```

### Build & Verify Before Opening a PR
```bash
# Typecheck and build the frontend bundle
pnpm build

# Compile the optimized Rust release binary (must produce zero warnings)
cd backend && cargo build --release && cd ..

# Syntax-check the Chrome Extension scripts
node --check extension/background.js
node --check extension/bridge.js
node --check extension/popup.js
```

## Engineering Guidelines

1. **Respect the low-RAM / low-CPU philosophy**
   - Keep the Rust backend single-threaded (`Builder::new_current_thread`) with minimal crates, bounded caches, and zero unnecessary background polling.
   - Avoid adding heavy runtime dependencies when lightweight standard-library or zero-allocation approaches work cleanly.
2. **Keep HN Feed strictly curated**
   - Videos added to `backend/data/videos.json` must be verified embeddable via YouTube oEmbed and repeatedly recommended across multiple distinct years on Hacker News.
3. **Privacy & Security**
   - Never commit `.env`, API keys, personal subscriptions (`data/subscriptions.json`), or local user paths.
4. **Conventional Commits**
   - Use clear, scoped commit messages such as `feat(ui): ...`, `fix(backend): ...`, `perf(rust): ...`, `docs: ...`.

## Pull Request Checklist

- [ ] Code compiles cleanly (`pnpm build` and `cargo build --release` with zero warnings).
- [ ] Changes are focused and split into logical commits.
- [ ] Documentation (`README.md`) is updated if behavior, endpoints, or setup changed.
- [ ] No personal data, secrets, or build artifacts are included in the diff.

## License Agreement

By contributing to MyTube, you agree that your contributions will be licensed under the repository's **[PolyForm Noncommercial License 1.0.0](./LICENSE)** (`PolyForm-Noncommercial-1.0.0`).
