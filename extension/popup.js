const syncBtn = document.getElementById('syncBtn');
const statusEl = document.getElementById('status');

syncBtn.addEventListener('click', () => {
  syncBtn.disabled = true;
  syncBtn.textContent = 'Syncing YouTube channels…';
  statusEl.className = 'status';
  statusEl.textContent = '';

  chrome.runtime.sendMessage(
    { type: 'MYTUBE_SYNC', origin: 'http://localhost:3001' },
    (res) => {
      syncBtn.disabled = false;
      syncBtn.textContent = 'Sync from your YouTube profile';

      if (chrome.runtime.lastError || !res) {
        statusEl.className = 'status err';
        statusEl.textContent = chrome.runtime.lastError?.message || 'Unknown extension error.';
        return;
      }

      if (res.ok) {
        statusEl.className = 'status ok';
        statusEl.textContent = `Đã đồng bộ xong! Tìm thấy ${res.found} kênh (+${res.added} kênh mới, tổng ${res.total} kênh trên MyTube).`;
      } else {
        statusEl.className = 'status err';
        statusEl.textContent = res.error || 'Sync failed.';
      }
    }
  );
});
