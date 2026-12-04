# Security Policy

## Supported Versions

Security fixes are applied to the latest commit on the `main` branch.

| Version / Branch | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older commits | No |

## Scope

We take security seriously across all parts of **MyTube**, including:
- **Rust Backend (`backend/`)**: HTTP handlers, URL/query parsing, HN Gate verification, YouTube RSS/channel parsing, static file serving, and Google OAuth2 CSRF/callback handling.
- **Frontend (`src/`)**: XSS prevention, safe rendering of external metadata (titles, HN excerpts, channel descriptions), and embed handling.
- **Chrome Extension (`extension/`)**: Minimal host permissions, message-passing origin checks (`window.postMessage`), and cookie/session safety.

## Reporting a Vulnerability

**Please do not disclose security vulnerabilities in public GitHub issues.**

Instead, report them privately via one of the following channels:
1. **GitHub Private Vulnerability Reporting**: Use the *Security → Report a vulnerability* button on the [bthanhtung/mytube](https://github.com/bthanhtung/mytube/security) repository.
2. **Email**: Send a detailed report to **bthanhtung.se@gmail.com** with `[MyTube Security]` in the subject line.

### What to Include
- A clear description of the vulnerability and its potential impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected files, endpoints, or extension scripts (if known).

## Response Timeline

- **Acknowledgment**: Within **72 hours** of receiving your report.
- **Triage & Fix**: Critical and high-severity issues are prioritized for patching as quickly as possible.
- **Disclosure**: Coordinated public disclosure once a fix is merged on `main`.

## Security Design Notes

- **No stored Google tokens**: Optional Google OAuth2 uses read-only scope (`youtube.readonly`), validates a one-time cryptographic CSRF `state`, imports subscribed channels, and discards the access token immediately.
- **Local-first by default**: The Rust server binds to `127.0.0.1` by default and never transmits your local subscriptions or watch history to third-party analytics services.
