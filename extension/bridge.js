/**
 * Content script bridge injected ONLY on MyTube pages.
 * Lets MyTube's "Sync from your YouTube profile" button trigger 1-click sync directly!
 */
(() => {
  document.documentElement.dataset.mytubeExtension = '1';
  window.dispatchEvent(new CustomEvent('mytube-extension-ready'));

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.type !== 'MYTUBE_SYNC_REQUEST') {
      return;
    }

    chrome.runtime.sendMessage(
      { type: 'MYTUBE_SYNC', origin: window.location.origin },
      (response) => {
        if (chrome.runtime.lastError) {
          window.postMessage(
            {
              type: 'MYTUBE_SYNC_RESULT',
              ok: false,
              error: chrome.runtime.lastError.message || 'Extension communication failed.',
            },
            window.location.origin
          );
          return;
        }
        window.postMessage(
          {
            type: 'MYTUBE_SYNC_RESULT',
            ...(response || { ok: false, error: 'No response from extension.' }),
          },
          window.location.origin
        );
      }
    );
  });
})();
