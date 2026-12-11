/**
 * MyTube 1-Click Chrome Extension (Manifest V3 Service Worker)
 * Reads subscribed channels from your already logged-in YouTube session
 * via https://www.youtube.com/feed/channels and pushes them to MyTube.
 */

const DEFAULT_MYTUBE_ORIGIN = 'http://localhost:3001';

function extractJsonObjectAfter(html, marker) {
  const idx = html.indexOf(marker);
  if (idx === -1) return null;
  let pos = idx + marker.length;
  // Find first '{'
  while (pos < html.length && html[pos] !== '{') pos++;
  if (pos >= html.length) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  const start = pos;

  for (; pos < html.length; pos++) {
    const ch = html[pos];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, pos + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function collectChannelsFromTree(node, byId) {
  if (!node || typeof node !== 'object') return;

  if (Array.isArray(node)) {
    for (const item of node) {
      collectChannelsFromTree(item, byId);
    }
    return;
  }

  // Standard channelRenderer on /feed/channels
  if (node.channelRenderer && typeof node.channelRenderer === 'object') {
    const cr = node.channelRenderer;
    const cid = cr.channelId;
    if (typeof cid === 'string' && cid.startsWith('UC') && cid.length === 24) {
      const name =
        cr.title?.simpleText ||
        (Array.isArray(cr.title?.runs) ? cr.title.runs.map((r) => r.text).join('') : '') ||
        cid;
      const thumbs = cr.thumbnail?.thumbnails || [];
      let avatarUrl = thumbs.length > 0 ? thumbs[thumbs.length - 1].url || '' : '';
      if (avatarUrl.startsWith('//')) avatarUrl = 'https:' + avatarUrl;

      if (!byId.has(cid)) {
        byId.set(cid, {
          channelId: cid,
          name: String(name).trim(),
          url: `https://www.youtube.com/channel/${cid}`,
          avatarUrl,
        });
      }
    }
  }

  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      collectChannelsFromTree(val, byId);
    }
  }
}

function findContinuationToken(node) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const tok = findContinuationToken(item);
      if (tok) return tok;
    }
    return null;
  }
  if (typeof node.continuationCommand?.token === 'string') {
    return node.continuationCommand.token;
  }
  for (const val of Object.values(node)) {
    if (val && typeof val === 'object') {
      const tok = findContinuationToken(val);
      if (tok) return tok;
    }
  }
  return null;
}

async function fetchSubscribedChannelsFromYouTube() {
  const resp = await fetch('https://www.youtube.com/feed/channels', {
    credentials: 'include',
    redirect: 'follow',
  });

  if (!resp.ok) {
    throw new Error(`YouTube returned HTTP ${resp.status}. Please check your internet connection.`);
  }

  const html = await resp.text();
  const initialData = extractJsonObjectAfter(html, 'var ytInitialData =');
  if (!initialData) {
    throw new Error('Could not parse YouTube channels page. Make sure you are signed in at youtube.com.');
  }

  const byId = new Map();
  collectChannelsFromTree(initialData, byId);

  // Follow pagination tokens if user has 100+ subscribed channels (up to 5 extra pages)
  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const clientVersionMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
  let continuation = findContinuationToken(initialData);

  if (continuation && apiKeyMatch && clientVersionMatch) {
    const apiKey = apiKeyMatch[1];
    const clientVersion = clientVersionMatch[1];
    for (let page = 0; page < 20 && continuation; page++) {
      try {
        const contResp = await fetch(
          `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              context: {
                client: {
                  clientName: 'WEB',
                  clientVersion,
                },
              },
              continuation,
            }),
          }
        );
        if (!contResp.ok) break;
        const contJson = await contResp.json();
        const prevSize = byId.size;
        collectChannelsFromTree(contJson, byId);
        continuation = findContinuationToken(contJson);
        if (byId.size === prevSize) break;
      } catch {
        break;
      }
    }
  }

  const channels = Array.from(byId.values());
  if (channels.length === 0) {
    throw new Error(
      'No subscribed channels found — make sure you are signed into YouTube in Chrome, or use "Add Channel" inside MyTube.'
    );
  }
  return channels;
}

function validateLocalOrigin(origin) {
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error('Invalid MyTube origin.');
  }
  const allowedHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'http:' || !allowedHost) {
    throw new Error(`Blocked sync to non-local origin: ${parsed.origin}`);
  }
  return parsed.origin;
}

async function syncToMyTube(origin = DEFAULT_MYTUBE_ORIGIN) {
  const safeOrigin = validateLocalOrigin(origin);
  const channels = await fetchSubscribedChannelsFromYouTube();

  let importResp;
  try {
    importResp = await fetch(`${safeOrigin}/api/subscriptions/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: JSON.stringify(channels) }),
    });
  } catch {
    throw new Error(
      `Could not reach MyTube server at ${safeOrigin}. Make sure mytube-server is running.`
    );
  }

  const body = await importResp.json().catch(() => ({}));
  if (!importResp.ok) {
    throw new Error(body.error || `MyTube API returned HTTP ${importResp.status}`);
  }

  return {
    ok: true,
    found: channels.length,
    added: body.added ?? 0,
    total: body.total ?? channels.length,
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'MYTUBE_SYNC') {
    syncToMyTube(msg.origin || DEFAULT_MYTUBE_ORIGIN)
      .then((result) => sendResponse(result))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      );
    return true; // keep message channel open for async response
  }
  return false;
});
