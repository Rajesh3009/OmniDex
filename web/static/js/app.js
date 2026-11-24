// OmniDex frontend application
let currentTorrents = [];
let lastTotalPages = 1;
let currentViewMode = localStorage.getItem('view_mode') || 'table';
let focusedIndex = -1;

const filterState = {
  query: '',
  category: 'all',
  source: 'all',
  resolution: 'all',
  codec: 'all',
  quality: 'all',
  releaseGroup: '',
  includeSuspicious: false,
  groupByTitle: true,
  sizePreset: 'all',
  minSize: 0,
  maxSize: 0,
  sort: 'created_desc',
  page: 1,
  limit: 20,
  offset: 0
};

// ============================================================================
// Modern In-App Toast Notifications (Completely replaces browser popup alerts)
// ============================================================================
function showToast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠️',
    info: 'ℹ️'
  };

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const iconSpan = document.createElement('span');
  iconSpan.className = 'toast-icon';
  iconSpan.textContent = icons[type] || 'ℹ️';

  const bodyDiv = document.createElement('div');
  bodyDiv.className = 'toast-body';
  bodyDiv.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close';
  closeBtn.title = 'Dismiss notification';
  closeBtn.innerHTML = '&times;';

  toast.appendChild(iconSpan);
  toast.appendChild(bodyDiv);
  toast.appendChild(closeBtn);

  let dismissTimer = null;

  const removeToast = () => {
    if (dismissTimer) clearTimeout(dismissTimer);
    toast.classList.remove('show');
    toast.classList.add('hide');
    setTimeout(() => {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 250);
  };

  closeBtn.addEventListener('click', removeToast);

  container.appendChild(toast);
  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  if (duration > 0) {
    dismissTimer = setTimeout(removeToast, duration);
  }
}

// Intercept native window.alert to guarantee no disruptive browser popup alerts are shown
window.alert = function(msg) {
  showToast(String(msg), 'info', 4000);
};

window.showToast = showToast;

/**
 * Universal clipboard copy helper with transparent fallback for non-secure HTTP contexts.
 */
async function copyTextToClipboard(text) {
  if (!text) return false;
  // Try modern Clipboard API if supported and in secure context
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn('navigator.clipboard.writeText failed, using fallback:', err);
    }
  }

  // Fallback for HTTP / local non-secure contexts / blocked permissions
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.width = '2em';
    textArea.style.height = '2em';
    textArea.style.padding = '0';
    textArea.style.border = 'none';
    textArea.style.outline = 'none';
    textArea.style.boxShadow = 'none';
    textArea.style.background = 'transparent';
    textArea.style.opacity = '0';
    textArea.setAttribute('readonly', '');
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    textArea.setSelectionRange(0, text.length);
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    return successful;
  } catch (err) {
    console.error('copyTextToClipboard fallback failed:', err);
    return false;
  }
}

window.copyTextToClipboard = copyTextToClipboard;

document.addEventListener('DOMContentLoaded', () => {
  initEventListeners();
  initStatsToggle();
  initViewModeSwitcher();
  initKeyboardNavigation();
  initMobileFilterDrawer();
  initShortcutsModal();
  loadStats();
  loadConfig();
  loadSources();
  performSearch();
  checkUrlHash();

  // Auto-refresh metrics every 3 seconds
  setInterval(loadStats, 3000);

  window.addEventListener('hashchange', checkUrlHash);
});

function initEventListeners() {
  const searchInput = document.getElementById('search-input');
  const btnSearch = document.getElementById('btn-search');

  btnSearch.addEventListener('click', () => {
    filterState.query = searchInput.value;
    filterState.page = 1;
    performSearch();
  });

  // Debounced live as-you-type search (250ms)
  let searchDebounceTimer = null;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      filterState.query = searchInput.value;
      filterState.page = 1;
      performSearch();
    }, 250);
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      clearTimeout(searchDebounceTimer);
      filterState.query = searchInput.value;
      filterState.page = 1;
      performSearch();
    }
  });

  // Clicking on OmniDex brand redirects to clean homepage
  const brandHome = document.getElementById('brand-home-btn');
  if (brandHome) {
    const returnHome = () => {
      if (window.location.hash) {
        history.pushState(null, '', window.location.pathname);
      }
      document.querySelectorAll('.modal-overlay.active').forEach(m => closeModal(m.id));
      resetFilters();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    brandHome.addEventListener('click', returnHome);
    brandHome.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') returnHome();
    });
  }

  // Category filter pills
  document.querySelectorAll('#category-pills .pill-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const category = btn.getAttribute('data-category');
      filterState.page = 1;
      setCategoryFilter(category);
    });
  });

  // Source selector
  const sourceSelect = document.getElementById('filter-source');
  if (sourceSelect) {
    sourceSelect.addEventListener('change', () => {
      filterState.source = sourceSelect.value;
      filterState.page = 1;
      performSearch();
    });
  }

  // Size range selector
  const sizeSelect = document.getElementById('filter-size');
  if (sizeSelect) {
    sizeSelect.addEventListener('change', () => {
      setSizePreset(sizeSelect.value);
      filterState.page = 1;
      performSearch();
    });
  }

  // Resolution selector
  const resSelect = document.getElementById('filter-res');
  if (resSelect) {
    resSelect.addEventListener('change', () => {
      filterState.resolution = resSelect.value;
      filterState.page = 1;
      performSearch();
    });
  }

  // Codec selector
  const codecSelect = document.getElementById('filter-codec');
  if (codecSelect) {
    codecSelect.addEventListener('change', () => {
      filterState.codec = codecSelect.value;
      filterState.page = 1;
      performSearch();
    });
  }

  // Quality selector
  const qualSelect = document.getElementById('filter-quality');
  if (qualSelect) {
    qualSelect.addEventListener('change', () => {
      filterState.quality = qualSelect.value;
      filterState.page = 1;
      performSearch();
    });
  }

  // Suspicious checkbox
  const checkSuspicious = document.getElementById('check-include-suspicious');
  if (checkSuspicious) {
    checkSuspicious.addEventListener('change', () => {
      filterState.includeSuspicious = checkSuspicious.checked;
      filterState.page = 1;
      performSearch();
    });
  }

  // Smart Grouping checkbox
  const checkGrouping = document.getElementById('check-group-releases');
  if (checkGrouping) {
    checkGrouping.addEventListener('change', () => {
      filterState.groupByTitle = checkGrouping.checked;
      renderResults(currentTorrents);
    });
  }

  // Empty State recovery buttons
  document.getElementById('btn-empty-clear-filters')?.addEventListener('click', () => {
    resetFilters();
  });
  document.getElementById('btn-empty-search-prowlarr')?.addEventListener('click', () => {
    const checkProwlarr = document.getElementById('check-prowlarr-live');
    if (checkProwlarr) checkProwlarr.checked = true;
    performSearch(filterState.query, true);
  });

  // Sort selector
  const sortSelect = document.getElementById('sort-select');
  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      filterState.sort = sortSelect.value;
      filterState.page = 1;
      updateSortIndicators();
      performSearch();
    });
  }

  // Table header sort clicks
  document.querySelectorAll('.th-sortable').forEach(th => {
    th.addEventListener('click', () => {
      const key = th.getAttribute('data-sort-key');
      filterState.page = 1;
      handleHeaderSort(key);
    });
  });

  // Reset filters button
  const btnReset = document.getElementById('btn-reset-filters');
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      resetFilters();
    });
  }

  // Pagination limit selector
  const limitSelect = document.getElementById('select-page-limit');
  if (limitSelect) {
    limitSelect.addEventListener('change', () => {
      filterState.limit = parseInt(limitSelect.value, 10) || 20;
      filterState.page = 1;
      performSearch();
    });
  }

  // Pagination navigation buttons
  document.getElementById('btn-page-first')?.addEventListener('click', () => {
    if (filterState.page > 1) {
      goToPage(1);
    }
  });

  document.getElementById('btn-page-prev')?.addEventListener('click', () => {
    if (filterState.page > 1) {
      goToPage(filterState.page - 1);
    }
  });

  document.getElementById('btn-page-next')?.addEventListener('click', () => {
    if (filterState.page < lastTotalPages) {
      goToPage(filterState.page + 1);
    }
  });

  document.getElementById('btn-page-last')?.addEventListener('click', () => {
    if (filterState.page < lastTotalPages) {
      goToPage(lastTotalPages);
    }
  });

  // Modal controls

  document.getElementById('btn-clean-dead')?.addEventListener('click', () => {
    openModal('modal-prune-dead');
    updatePrunePreview();
  });

  document.getElementById('btn-quick-free-ram')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerMemoryShrink();
  });

  document.getElementById('btn-janitor-shrink')?.addEventListener('click', () => {
    triggerMemoryShrink();
  });

  document.getElementById('btn-show-feed')?.addEventListener('click', () => {
    const origin = window.location.origin;
    const rssEl = document.getElementById('feed-rss-url');
    if (rssEl) rssEl.textContent = `${origin}/api/v1/feed/rss`;
    const atomEl = document.getElementById('feed-atom-url');
    if (atomEl) atomEl.textContent = `${origin}/api/v1/feed/atom`;
    openModal('modal-feed');
  });

  document.getElementById('btn-show-torznab').addEventListener('click', () => {
    document.getElementById('torznab-key-display')?.classList.remove('unmasked');
    const toggleBtn = document.querySelector('.btn-toggle-mask[data-target="torznab-key-display"]');
    if (toggleBtn) {
      toggleBtn.textContent = '👁️';
      toggleBtn.title = 'Show value';
    }
    openModal('modal-torznab');
  });

  document.getElementById('btn-show-logs')?.addEventListener('click', () => {
    openModal('modal-logs');
    fetchLogs();
    startLogPolling();
  });

  document.getElementById('btn-dismiss-crash-alert')?.addEventListener('click', () => {
    const banner = document.getElementById('crash-alert-banner');
    if (banner) banner.style.display = 'none';
  });

  initLogViewer();
  checkCrashStatus();

  const btnSettings = document.getElementById('btn-show-settings');
  if (btnSettings && btnSettings.tagName === 'BUTTON') {
    btnSettings.addEventListener('click', () => {
      window.location.href = '/settings';
    });
  }

  // Toggle API key visibility without browser password prompts
  document.querySelectorAll('.btn-toggle-mask').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isMasked = !input.classList.contains('unmasked');
      if (isMasked) {
        input.classList.add('unmasked');
        btn.textContent = '🙈';
        btn.title = 'Hide value';
      } else {
        input.classList.remove('unmasked');
        btn.textContent = '👁️';
        btn.title = 'Show value';
      }
    });
  });

  // Copy API key to clipboard
  document.querySelectorAll('.btn-copy-key').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      const targetId = btn.getAttribute('data-target');
      const targetEl = document.getElementById(targetId);
      if (!targetEl) return;
      const value = targetEl.value !== undefined ? targetEl.value : targetEl.textContent;
      if (!value) {
        showToast('No API key to copy', 'error');
        return;
      }
      try {
        const ok = await copyTextToClipboard(value.trim());
        if (ok) {
          const origText = btn.textContent;
          btn.textContent = '✓';
          btn.style.color = '#34d399';
          showToast('API key copied to clipboard!', 'success');
          setTimeout(() => {
            btn.textContent = origText;
            btn.style.color = '';
          }, 1500);
        } else {
          showToast('Failed to copy API key', 'error');
        }
      } catch (err) {
        showToast('Failed to copy API key', 'error');
      }
    });
  });

  // Settings Tabs
  document.querySelectorAll('.settings-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.settings-tabs .tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.style.display = 'none');
      btn.classList.add('active');
      const targetId = btn.getAttribute('data-tab');
      const panel = document.getElementById(targetId);
      if (panel) panel.style.display = 'block';
      if (targetId === 'tab-feeds') {
        loadFeedsList();
      } else if (targetId === 'tab-filter') {
        updateFilterPreview();
      } else if (targetId === 'tab-scraper') {
        loadScraperStats();
      }
    });
  });

  // Retention & Rules Listeners
  ['cfg-filter-enabled', 'cfg-filter-category-mode'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', updateFilterPreview);
  });
  document.querySelectorAll('.filter-cat-check').forEach(cb => {
    cb.addEventListener('change', updateFilterPreview);
  });
  let filterKwTimer = null;
  document.getElementById('cfg-filter-keywords')?.addEventListener('input', () => {
    clearTimeout(filterKwTimer);
    filterKwTimer = setTimeout(updateFilterPreview, 350);
  });
  document.getElementById('btn-preview-filter-purge')?.addEventListener('click', updateFilterPreview);
  document.getElementById('btn-execute-filter-purge')?.addEventListener('click', handleExecuteFilterPurge);
  document.getElementById('btn-open-filter-rules')?.addEventListener('click', () => {
    closeModal('modal-prune-dead');
    window.location.href = '/settings#filter';
  });

  // Clean Dead Torrents Form & Preview
  ['prune-days-select', 'prune-source-select', 'prune-include-spam'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', updatePrunePreview);
  });

  let isPruningDead = false;
  async function handleExecutePrune(e) {
    if (e) e.preventDefault();
    if (isPruningDead) return;

    const btn = document.getElementById('btn-execute-prune');
    const msg = document.getElementById('prune-status-msg');
    const daysEl = document.getElementById('prune-days-select');
    const sourceEl = document.getElementById('prune-source-select');
    const spamEl = document.getElementById('prune-include-spam');

    const days = daysEl ? parseInt(daysEl.value, 10) : 14;
    const source = sourceEl ? sourceEl.value : 'all';
    const pruneSpam = spamEl ? spamEl.checked : false;

    isPruningDead = true;
    if (btn) {
      btn.disabled = true;
      btn.dataset.originalText = btn.innerHTML;
      btn.innerHTML = '⏳ Purging Torrents...';
    }
    if (msg) {
      msg.style.display = 'block';
      msg.style.background = 'rgba(6, 182, 212, 0.15)';
      msg.style.color = 'var(--accent-cyan)';
      msg.textContent = 'Purging dead torrents and optimizing SQLite database...';
    }

    try {
      const res = await fetch('/api/v1/torrents/prune', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days, max_seeders: 0, source, prune_spam: pruneSpam })
      });
      const data = await res.json();
      if (res.ok) {
        if (msg) {
          msg.style.background = 'rgba(16, 185, 129, 0.15)';
          msg.style.color = '#34d399';
          msg.textContent = `✓ Successfully deleted ${data.deleted} dead torrent${data.deleted === 1 ? '' : 's'}!`;
        }
        updatePrunePreview();
        performSearch(undefined, false);
        loadStats();
        setTimeout(() => {
          closeModal('modal-prune-dead');
          if (msg) msg.style.display = 'none';
        }, 1500);
      } else {
        throw new Error(data.error || 'Failed to prune torrents');
      }
    } catch (err) {
      if (msg) {
        msg.style.background = 'rgba(239, 68, 68, 0.15)';
        msg.style.color = '#f87171';
        msg.textContent = 'Error: ' + err.message;
      }
    } finally {
      isPruningDead = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = btn.dataset.originalText || '🗑️ Purge Matching Torrents';
      }
    }
  }

  document.getElementById('prune-dead-form')?.addEventListener('submit', handleExecutePrune);
  document.getElementById('btn-execute-prune')?.addEventListener('click', handleExecutePrune);

  // Direct Torrent Import & CSV Bulk Ingest
  document.getElementById('btn-upload-csv')?.addEventListener('click', () => {
    document.getElementById('import-csv-file')?.click();
  });

  document.getElementById('import-csv-file')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      const inputEl = document.getElementById('import-input');
      if (inputEl) {
        inputEl.value = content;
        showToast(`Loaded ${file.name} (${formatBytes(file.size)})`, 'info');
      }
    };
    reader.readAsText(file);
  });

  document.getElementById('btn-execute-import')?.addEventListener('click', async () => {
    const inputEl = document.getElementById('import-input');
    const nameEl = document.getElementById('import-name');
    const msg = document.getElementById('import-status-msg');
    const inputVal = inputEl?.value.trim();
    if (!inputVal) {
      showToast('Please enter a magnet link, infohash, or CSV dump', 'warning');
      return;
    }

    if (msg) {
      msg.style.display = 'block';
      msg.style.background = 'rgba(6, 182, 212, 0.15)';
      msg.style.color = 'var(--accent-cyan)';
      msg.textContent = 'Importing data...';
    }

    try {
      const res = await fetch('/api/v1/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: inputVal, name: nameEl?.value.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        msg.style.background = 'rgba(16, 185, 129, 0.15)';
        msg.style.color = '#34d399';
        if (data.mode === 'csv') {
          msg.textContent = `✓ ${data.message || `Imported ${data.imported} torrents from CSV`}`;
          showToast(`Bulk CSV imported: ${data.imported} torrents`, 'success');
        } else {
          msg.textContent = `✓ Imported: ${data.torrent.name}`;
          showToast(`Imported: ${data.torrent.name}`, 'success');
        }
        if (inputEl) inputEl.value = '';
        if (nameEl) nameEl.value = '';
        performSearch(undefined, false);
        loadStats();
      } else {
        throw new Error(data.error || 'Import failed');
      }
    } catch (err) {
      if (msg) {
        msg.style.background = 'rgba(239, 68, 68, 0.15)';
        msg.style.color = '#f87171';
        msg.textContent = 'Error: ' + err.message;
      }
      showToast('Import error: ' + err.message, 'error');
    }
  });

  // Feeds Management Listeners
  document.getElementById('btn-sync-all-feeds')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-sync-all-feeds');
    if (btn) btn.textContent = '🔄 Syncing...';
    try {
      const res = await fetch('/api/v1/feeds/sync', { method: 'POST' });
      const data = await res.json();
      showToast(`Sync finished! Added ${data.added} new torrents.`, 'success');
      loadFeedsList();
      performSearch(undefined, false);
      loadStats();
    } catch (e) {
      showToast('Sync failed: ' + e.message, 'error');
    } finally {
      if (btn) btn.textContent = '🔄 Sync All Feeds Now';
    }
  });

  document.getElementById('btn-add-feed')?.addEventListener('click', async () => {
    const name = document.getElementById('new-feed-name')?.value.trim();
    const type = document.getElementById('new-feed-type')?.value;
    const url = document.getElementById('new-feed-url')?.value.trim();
    const apiKey = document.getElementById('new-feed-apikey')?.value.trim();
    const interval = parseInt(document.getElementById('new-feed-interval')?.value, 10) || 30;

    if (!name || !url) {
      showToast('Please provide both Feed Name and Feed URL', 'warning');
      return;
    }

    try {
      const res = await fetch('/api/v1/feeds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, type, url, api_key: apiKey, interval_minutes: interval, enabled: true })
      });
      if (res.ok) {
        document.getElementById('new-feed-name').value = '';
        document.getElementById('new-feed-url').value = '';
        document.getElementById('new-feed-apikey').value = '';
        loadFeedsList();
        showToast(`Feed "${name}" added successfully`, 'success');
      } else {
        showToast('Failed to add feed', 'error');
      }
    } catch (e) {
      showToast('Error adding feed: ' + e.message, 'error');
    }
  });

  // Single Torrent Details Delete Button
  document.getElementById('btn-delete-torrent')?.addEventListener('click', () => {
    if (currentDetailTorrent) {
      deleteTorrentPrompt(currentDetailTorrent.info_hash, currentDetailTorrent.name);
    }
  });

  // Confirm Delete Torrent Modal Listeners
  document.getElementById('btn-cancel-delete-torrent')?.addEventListener('click', () => {
    closeModal('modal-confirm-delete-torrent');
    pendingDeleteTorrentHash = null;
    pendingDeleteTorrentName = null;
  });

  document.getElementById('btn-confirm-delete-torrent')?.addEventListener('click', async () => {
    const hash = pendingDeleteTorrentHash;
    if (!hash) return;
    const btn = document.getElementById('btn-confirm-delete-torrent');
    if (btn) btn.textContent = 'Deleting...';
    try {
      await executeDeleteTorrent(hash);
    } finally {
      if (btn) btn.textContent = 'Delete Torrent';
      closeModal('modal-confirm-delete-torrent');
      pendingDeleteTorrentHash = null;
      pendingDeleteTorrentName = null;
    }
  });

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.getAttribute('data-close');
      closeModal(modalId);
    });
  });

  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeModal(overlay.id);
      }
    });
  });

  // Settings form submission
  document.getElementById('settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dlKb = parseFloat(document.getElementById('cfg-max-download-rate')?.value) || 0;
    const ulKb = parseFloat(document.getElementById('cfg-max-upload-rate')?.value) || 0;
    const monthlyGb = parseFloat(document.getElementById('cfg-monthly-data-limit')?.value) || 0;

    const filterCats = [];
    document.querySelectorAll('.filter-cat-check:checked').forEach(cb => filterCats.push(cb.value));
    const rawKeywords = document.getElementById('cfg-filter-keywords')?.value || '';
    const filterKeywords = rawKeywords.split(',').map(s => s.trim()).filter(s => s.length > 0);

    const payload = {
      prowlarr_url: document.getElementById('cfg-prowlarr-url').value,
      prowlarr_api_key: document.getElementById('cfg-prowlarr-key').value,
      torznab_api_key: document.getElementById('cfg-torznab-key').value,
      dht_workers: parseInt(document.getElementById('cfg-dht-workers').value, 10) || 15,
      max_download_rate: Math.max(0, Math.round(dlKb * 1024)),
      max_upload_rate: Math.max(0, Math.round(ulKb * 1024)),
      monthly_data_limit_bytes: Math.max(0, Math.round(monthlyGb * 1024 * 1024 * 1024)),
      auto_prune_dead: document.getElementById('cfg-auto-prune-dead')?.checked || false,
      auto_prune_days: parseInt(document.getElementById('cfg-auto-prune-days')?.value, 10) || 30,
      filter_enabled: document.getElementById('cfg-filter-enabled')?.checked || false,
      filter_category_mode: document.getElementById('cfg-filter-category-mode')?.value || 'allowlist',
      filter_categories: filterCats,
      filter_keywords: filterKeywords,
      scraper_enabled: document.getElementById('cfg-scraper-enabled')?.checked || false,
      scraper_interval_min: parseInt(document.getElementById('cfg-scraper-interval')?.value, 10) || 30,
      scraper_batch_size: parseInt(document.getElementById('cfg-scraper-batch-size')?.value, 10) || 50,
      scraper_auto_update_trackers: document.getElementById('cfg-scraper-autoupdate')?.checked || false,
      scraper_trackers_url: document.getElementById('cfg-scraper-trackers-url')?.value?.trim() || '',
      scraper_trackers: (document.getElementById('cfg-scraper-trackers')?.value || '')
        .split('\n')
        .map(t => t.trim())
        .filter(t => t.startsWith('udp://'))
    };

    try {
      const resp = await fetch('/api/v1/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (resp.ok) {
        closeModal('modal-settings');
        loadConfig();
        loadStats();
        showToast('Settings saved successfully', 'success');
      } else {
        const errText = await resp.text();
        showToast('Failed to update config: ' + errText, 'error');
      }
    } catch (err) {
      showToast('Error updating config: ' + err.message, 'error');
    }
  });
}

function setSourceFilter(source) {
  filterState.source = source;
  filterState.page = 1;
  const select = document.getElementById("filter-source");
  if (select) {
    let opt = select.querySelector(`option[value="${source}"]`);
    if (!opt) {
      opt = document.createElement("option");
      opt.value = source;
      opt.textContent = source;
      select.appendChild(opt);
    }
    select.value = source;
  }
  performSearch();
}

async function loadSources() {
  try {
    const res = await fetch("/api/v1/sources");
    if (!res.ok) return;
    const sources = await res.json();
    if (!Array.isArray(sources)) return;

    populateSourceSelect("filter-source", "filter-source-trending-group", "filter-source-feeds-group", sources);
    populateSourceSelect("prune-source-select", "prune-source-trending-group", "prune-source-feeds-group", sources);
  } catch (err) {
    console.warn("Failed to load sources list:", err);
  }
}

function populateSourceSelect(selectId, trendingGroupId, feedsGroupId, sources) {
  const select = document.getElementById(selectId);
  const trendingGroup = document.getElementById(trendingGroupId);
  const feedsGroup = document.getElementById(feedsGroupId);
  if (!select) return;

  const trendingSources = [];
  const feedSources = [];

  sources.forEach(src => {
    const str = String(src).trim();
    if (!str) return;
    const lower = str.toLowerCase();
    if (lower === "dht" || lower === "prowlarr" || lower === "manual" || lower === "all") {
      return;
    }
    if (lower.startsWith("trending:")) {
      trendingSources.push(str);
    } else {
      feedSources.push(str);
    }
  });

  if (trendingGroup) {
    trendingGroup.innerHTML = "";
    trendingSources.forEach(src => {
      const provider = src.replace(/^trending:/i, "");
      const opt = document.createElement("option");
      opt.value = src;
      opt.textContent = `Trending: ${provider.toUpperCase()}`;
      trendingGroup.appendChild(opt);
    });
    trendingGroup.style.display = trendingSources.length > 0 ? "" : "none";
  }

  if (feedsGroup) {
    feedsGroup.innerHTML = "";
    feedSources.forEach(src => {
      const opt = document.createElement("option");
      opt.value = src;
      opt.textContent = `Feed: ${src}`;
      feedsGroup.appendChild(opt);
    });
    feedsGroup.style.display = feedSources.length > 0 ? "" : "none";
  }

  if (selectId === "filter-source" && filterState.source) {
    select.value = filterState.source;
  }
}

function setCategoryFilter(category) {
  filterState.category = category;
  document.querySelectorAll('#category-pills .pill-btn').forEach(btn => {
    if (btn.getAttribute('data-category') === category) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
  performSearch();
}

function filterByTag(tagType, val) {
  filterState.page = 1;
  if (tagType === 'resolution') {
    filterState.resolution = val;
    const el = document.getElementById('filter-res');
    if (el) el.value = val;
  } else if (tagType === 'codec') {
    filterState.codec = val;
    const el = document.getElementById('filter-codec');
    if (el) el.value = val;
  } else if (tagType === 'quality') {
    filterState.quality = val;
    const el = document.getElementById('filter-quality');
    if (el) el.value = val;
  } else if (tagType === 'releaseGroup') {
    filterState.releaseGroup = val;
  }
  performSearch();
}

function setSizePreset(preset) {
  filterState.sizePreset = preset;
  switch (preset) {
    case 'tiny':
      filterState.minSize = 0;
      filterState.maxSize = 500 * 1024 * 1024;
      break;
    case 'small':
      filterState.minSize = 500 * 1024 * 1024;
      filterState.maxSize = 2 * 1024 * 1024 * 1024;
      break;
    case 'medium':
      filterState.minSize = 2 * 1024 * 1024 * 1024;
      filterState.maxSize = 10 * 1024 * 1024 * 1024;
      break;
    case 'large':
      filterState.minSize = 10 * 1024 * 1024 * 1024;
      filterState.maxSize = 0;
      break;
    default:
      filterState.minSize = 0;
      filterState.maxSize = 0;
      break;
  }
}

function handleHeaderSort(key) {
  const current = filterState.sort;
  if (key === 'created') {
    filterState.sort = current === 'created_desc' ? 'created_asc' : 'created_desc';
  } else if (key === 'size') {
    filterState.sort = current === 'size_desc' ? 'size_asc' : 'size_desc';
  } else if (key === 'name') {
    filterState.sort = current === 'name_asc' ? 'name_desc' : 'name_asc';
  } else if (key === 'category') {
    filterState.sort = current === 'name_asc' ? 'name_desc' : 'name_asc';
  } else if (key === 'seeders') {
    filterState.sort = current === 'seeders_desc' ? 'seeders_asc' : 'seeders_desc';
  } else if (key === 'source') {
    filterState.sort = current === 'seeders_desc' ? 'created_desc' : 'seeders_desc';
  }
  updateSortIndicators();
  performSearch();
}

function updateSortIndicators() {
  const sort = filterState.sort;
  const sortSelect = document.getElementById('sort-select');
  if (sortSelect && sortSelect.value !== sort) {
    sortSelect.value = sort;
  }

  const icons = {
    name: document.getElementById('sort-icon-name'),
    category: document.getElementById('sort-icon-category'),
    size: document.getElementById('sort-icon-size'),
    seeders: document.getElementById('sort-icon-seeders'),
    source: document.getElementById('sort-icon-source'),
    created: document.getElementById('sort-icon-created'),
  };

  Object.keys(icons).forEach(k => {
    const icon = icons[k];
    if (!icon) return;
    icon.classList.remove('active');
    icon.textContent = '↕';
  });

  if (sort === 'created_desc' && icons.created) {
    icons.created.classList.add('active');
    icons.created.textContent = '▼';
  } else if (sort === 'created_asc' && icons.created) {
    icons.created.classList.add('active');
    icons.created.textContent = '▲';
  } else if (sort === 'size_desc' && icons.size) {
    icons.size.classList.add('active');
    icons.size.textContent = '▼';
  } else if (sort === 'size_asc' && icons.size) {
    icons.size.classList.add('active');
    icons.size.textContent = '▲';
  } else if (sort === 'name_asc' && icons.name) {
    icons.name.classList.add('active');
    icons.name.textContent = '▲';
  } else if (sort === 'name_desc' && icons.name) {
    icons.name.classList.add('active');
    icons.name.textContent = '▼';
  } else if (sort === 'seeders_desc' && icons.seeders) {
    icons.seeders.classList.add('active');
    icons.seeders.textContent = '▼';
  } else if (sort === 'seeders_asc' && icons.seeders) {
    icons.seeders.classList.add('active');
    icons.seeders.textContent = '▲';
  }
}

function resetFilters() {
  filterState.query = '';
  filterState.category = 'all';
  filterState.source = 'all';
  filterState.resolution = 'all';
  filterState.codec = 'all';
  filterState.quality = 'all';
  filterState.releaseGroup = '';
  filterState.includeSuspicious = false;
  filterState.sort = 'created_desc';
  filterState.page = 1;
  filterState.limit = 20;
  setSizePreset('all');

  document.getElementById('search-input').value = '';
  const filterSource = document.getElementById('filter-source');
  if (filterSource) filterSource.value = 'all';
  const filterSize = document.getElementById('filter-size');
  if (filterSize) filterSize.value = 'all';
  const filterRes = document.getElementById('filter-res');
  if (filterRes) filterRes.value = 'all';
  const filterCodec = document.getElementById('filter-codec');
  if (filterCodec) filterCodec.value = 'all';
  const filterQual = document.getElementById('filter-quality');
  if (filterQual) filterQual.value = 'all';
  const checkSuspicious = document.getElementById('check-include-suspicious');
  if (checkSuspicious) checkSuspicious.checked = false;
  const sortSelect = document.getElementById('sort-select');
  if (sortSelect) sortSelect.value = 'created_desc';
  const limitSelect = document.getElementById('select-page-limit');
  if (limitSelect) limitSelect.value = '20';

  document.querySelectorAll('#category-pills .pill-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-category') === 'all');
  });

  updateSortIndicators();
  performSearch();
}

function renderActiveFilterBadges() {
  const container = document.getElementById('active-filter-badges');
  if (!container) return;
  container.innerHTML = '';

  if (filterState.query.trim()) {
    createBadge(container, `Search: "${filterState.query.trim()}"`, () => {
      document.getElementById('search-input').value = '';
      filterState.query = '';
      performSearch();
    });
  }

  if (filterState.category !== 'all') {
    createBadge(container, `Category: ${filterState.category}`, () => {
      setCategoryFilter('all');
    });
  }

  if (filterState.source !== 'all') {
    createBadge(container, `Source: ${filterState.source === 'dht' ? 'DHT Wire' : 'Prowlarr'}`, () => {
      document.getElementById('filter-source').value = 'all';
      filterState.source = 'all';
      performSearch();
    });
  }

  if (filterState.includeSuspicious) {
    createBadge(container, `⚠️ Showing Suspicious`, () => {
      const el = document.getElementById('check-include-suspicious');
      if (el) el.checked = false;
      filterState.includeSuspicious = false;
      performSearch();
    });
  }

  if (filterState.resolution !== 'all') {
    createBadge(container, `Res: ${filterState.resolution}`, () => {
      const el = document.getElementById('filter-res');
      if (el) el.value = 'all';
      filterState.resolution = 'all';
      performSearch();
    });
  }

  if (filterState.codec !== 'all') {
    createBadge(container, `Codec: ${filterState.codec}`, () => {
      const el = document.getElementById('filter-codec');
      if (el) el.value = 'all';
      filterState.codec = 'all';
      performSearch();
    });
  }

  if (filterState.quality !== 'all') {
    createBadge(container, `Quality: ${filterState.quality}`, () => {
      const el = document.getElementById('filter-quality');
      if (el) el.value = 'all';
      filterState.quality = 'all';
      performSearch();
    });
  }

  if (filterState.releaseGroup) {
    createBadge(container, `Group: ${filterState.releaseGroup}`, () => {
      filterState.releaseGroup = '';
      performSearch();
    });
  }

  if (filterState.sizePreset !== 'all') {
    const labels = {
      tiny: '< 500 MB',
      small: '500 MB – 2 GB',
      medium: '2 GB – 10 GB',
      large: '> 10 GB'
    };
    createBadge(container, `Size: ${labels[filterState.sizePreset] || filterState.sizePreset}`, () => {
      document.getElementById('filter-size').value = 'all';
      setSizePreset('all');
      performSearch();
    });
  }

  if (typeof updateMobileFilterBadge === 'function') {
    updateMobileFilterBadge();
  }
}

function createBadge(container, labelText, onRemove) {
  const badge = document.createElement('span');
  badge.className = 'active-filter-badge';
  badge.innerHTML = `<span>${escapeHtml(labelText)}</span><button title="Remove filter">&times;</button>`;
  badge.querySelector('button').addEventListener('click', (e) => {
    e.stopPropagation();
    onRemove();
  });
  container.appendChild(badge);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add('active');
    el.style.display = 'flex';
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.classList.remove('active');
    modal.style.display = '';
  }
  if (id === 'modal-details' && window.location.hash) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

let lastKnownTorrentCount = null;

async function loadStats() {
  try {
    const res = await fetch('/api/v1/stats');
    if (!res.ok) return;
    const data = await res.json();

    const totalTorrents = data.db.total_torrents;
    document.getElementById('stat-total-torrents').textContent = totalTorrents.toLocaleString();
    document.getElementById('stat-total-size').textContent = formatBytes(data.db.total_size_bytes) + ' cataloged';
    document.getElementById('stat-dht-count').textContent = data.db.dht_count.toLocaleString();
    document.getElementById('stat-dht-announces').textContent = `${data.dht.announces_received.toLocaleString()} KRPC announces`;
    document.getElementById('stat-prowlarr-count').textContent = data.db.prowlarr_count.toLocaleString();
    
    const dhtNodesEl = document.getElementById('stat-dht-nodes');
    if (dhtNodesEl) {
      dhtNodesEl.textContent = `${data.dht.good_nodes || 0} Nodes`;
    }
    document.getElementById('stat-queue-len').textContent = `${data.dht.good_nodes || 0} good / ${data.dht.total_nodes || 0} total routing nodes`;

    const dbSizeEl = document.getElementById('stat-db-size');
    if (dbSizeEl && data.db.db_size_bytes !== undefined) {
      dbSizeEl.textContent = formatBytes(data.db.db_size_bytes);
    }

    const ramEl = document.getElementById('stat-ram-usage');
    const ramSubEl = document.getElementById('stat-ram-sub');
    if (ramEl && data.memory) {
      const mem = data.memory;
      const displayRam = mem.rss_bytes || mem.alloc_bytes;
      ramEl.textContent = formatBytes(displayRam);

      const minRam = mem.min_rss_bytes || displayRam;
      const maxRam = mem.max_rss_bytes || mem.peak_rss_bytes || displayRam;

      if (ramSubEl) {
        ramSubEl.textContent = `Min: ${formatBytes(minRam)} · Max: ${formatBytes(maxRam)}`;
        const card = ramEl.closest('.stat-card');
        if (card) {
          card.title = `Current RAM (Working Set): ${formatBytes(displayRam)}\nMinimum Observed: ${formatBytes(minRam)}\nMaximum / Peak: ${formatBytes(maxRam)}\nGo Heap Allocated: ${formatBytes(mem.alloc_bytes)}\nOS Virtual Sys: ${formatBytes(mem.sys_bytes)}\nActive Goroutines: ${mem.num_goroutine}\nGC Cycles: ${mem.num_gc}`;
        }
      }
    }

    // Bandwidth Download & Upload Stats
    const dlRateEl = document.getElementById('stat-dl-rate');
    const dlTotalEl = document.getElementById('stat-dl-total');
    const ulRateEl = document.getElementById('stat-ul-rate');
    const ulTotalEl = document.getElementById('stat-ul-total');

    if (data.dht) {
      const dhtMetrics = data.dht;
      const monthlyLimitActive = dhtMetrics.monthly_data_limit_bytes > 0;
      const monthlyLimitFormatted = monthlyLimitActive ? formatBytes(dhtMetrics.monthly_data_limit_bytes) : 'None';
      const monthlyUsageFormatted = formatBytes(dhtMetrics.monthly_total_used || 0);

      if (dlRateEl) {
        if (dhtMetrics.monthly_limit_exceeded) {
          dlRateEl.innerHTML = `<span style="color: #ef4444;" title="Monthly internet data limit reached! DHT metadata indexing paused.">PAUSED</span>`;
        } else {
          dlRateEl.textContent = `${formatBytes(dhtMetrics.download_bytes_rate || 0)}/s`;
        }
      }
      if (dlTotalEl) {
        const dlLimitText = dhtMetrics.max_download_rate > 0 ? `${formatBytes(dhtMetrics.max_download_rate)}/s` : 'None';
        if (monthlyLimitActive) {
          dlTotalEl.textContent = `Month: ${formatBytes(dhtMetrics.monthly_downloaded || 0)} / ${monthlyLimitFormatted}`;
        } else {
          dlTotalEl.textContent = `Total: ${formatBytes(dhtMetrics.total_downloaded || 0)} · Rate Limit: ${dlLimitText}`;
        }
        const dlCard = document.getElementById('stat-card-download');
        if (dlCard) {
          dlCard.title = `Live Download Rate: ${formatBytes(dhtMetrics.download_bytes_rate || 0)}/s\nSession Inbound: ${formatBytes(dhtMetrics.session_downloaded || 0)}\nThis Month (${dhtMetrics.current_month || 'Current'}): ${formatBytes(dhtMetrics.monthly_downloaded || 0)}\nAll-Time Persistent: ${formatBytes(dhtMetrics.total_downloaded || 0)}\nConfigured Rate Limit: ${dlLimitText}\nMonthly Cap: ${monthlyLimitFormatted} (Used: ${monthlyUsageFormatted})${dhtMetrics.monthly_limit_exceeded ? '\n⚠️ MONTHLY LIMIT REACHED - CRAWLER PAUSED' : ''}`;
        }
      }

      if (ulRateEl) {
        if (dhtMetrics.monthly_limit_exceeded) {
          ulRateEl.innerHTML = `<span style="color: #ef4444;" title="Monthly internet data limit reached! DHT metadata indexing paused.">PAUSED</span>`;
        } else {
          ulRateEl.textContent = `${formatBytes(dhtMetrics.upload_bytes_rate || 0)}/s`;
        }
      }
      if (ulTotalEl) {
        const ulLimitText = dhtMetrics.max_upload_rate > 0 ? `${formatBytes(dhtMetrics.max_upload_rate)}/s` : 'None';
        if (monthlyLimitActive) {
          ulTotalEl.textContent = `Month: ${formatBytes(dhtMetrics.monthly_uploaded || 0)} / ${monthlyLimitFormatted}`;
        } else {
          ulTotalEl.textContent = `Total: ${formatBytes(dhtMetrics.total_uploaded || 0)} · Rate Limit: ${ulLimitText}`;
        }
        const ulCard = document.getElementById('stat-card-upload');
        if (ulCard) {
          ulCard.title = `Live Upload Rate: ${formatBytes(dhtMetrics.upload_bytes_rate || 0)}/s\nSession Outbound: ${formatBytes(dhtMetrics.session_uploaded || 0)}\nThis Month (${dhtMetrics.current_month || 'Current'}): ${formatBytes(dhtMetrics.monthly_uploaded || 0)}\nAll-Time Persistent: ${formatBytes(dhtMetrics.total_uploaded || 0)}\nConfigured Rate Limit: ${ulLimitText}\nMonthly Cap: ${monthlyLimitFormatted} (Used: ${monthlyUsageFormatted})${dhtMetrics.monthly_limit_exceeded ? '\n⚠️ MONTHLY LIMIT REACHED - CRAWLER PAUSED' : ''}`;
        }
      }
    }

    // Update Collapsed Stats Ticker elements
    const tickerTorrents = document.getElementById('ticker-torrents');
    if (tickerTorrents) tickerTorrents.textContent = totalTorrents.toLocaleString();
    const tickerSize = document.getElementById('ticker-size');
    if (tickerSize) tickerSize.textContent = formatBytes(data.db ? data.db.total_bytes : 0);
    const tickerNodes = document.getElementById('ticker-dht-nodes');
    if (tickerNodes && data.dht) tickerNodes.textContent = (data.dht.good_nodes || 0).toLocaleString();
    const tickerRam = document.getElementById('ticker-ram');
    if (tickerRam && data.memory) tickerRam.textContent = `${Math.round(data.memory.rss_bytes / (1024 * 1024))} MB`;
    const tickerDl = document.getElementById('ticker-dl');
    if (tickerDl && data.dht) tickerDl.textContent = `${formatBytes(data.dht.download_bytes_rate || 0)}/s`;
    const tickerUl = document.getElementById('ticker-ul');
    if (tickerUl && data.dht) tickerUl.textContent = `${formatBytes(data.dht.upload_bytes_rate || 0)}/s`;

    // Dynamic list update: If new torrents have been indexed (via DHT or Prowlarr)
    // and user is viewing page 1 with no active modal or editing in progress, refresh page 1 silently!
    if (lastKnownTorrentCount !== null && totalTorrents !== lastKnownTorrentCount) {
      const isModalOpen = !!document.querySelector('.modal-overlay.active');
      const searchInput = document.getElementById('search-input');
      const isTyping = searchInput && document.activeElement === searchInput;
      if (filterState.page === 1 && !isModalOpen && !isTyping) {
        // Silently update page 1 list without disrupting user
        performSearch(undefined, false, true);
      }
    }
    lastKnownTorrentCount = totalTorrents;
  } catch (e) {
    console.error('Stats error:', e);
  }
}

function initStatsToggle() {
  const btnToggle = document.getElementById('btn-toggle-stats');
  const statsGrid = document.querySelector('.stats-grid');
  const ticker = document.getElementById('stats-ticker');
  const toggleText = document.getElementById('toggle-stats-text');
  const btnExpandTicker = document.getElementById('btn-expand-ticker');
  if (!btnToggle || !statsGrid) return;

  const updateState = (hidden) => {
    statsGrid.classList.toggle('stats-hidden', hidden);
    if (ticker) ticker.style.display = hidden ? 'flex' : 'none';
    btnToggle.classList.toggle('is-hidden', hidden);
    if (toggleText) toggleText.textContent = hidden ? 'Show Stats' : 'Hide Stats';
    localStorage.setItem('hide_stats', hidden ? 'true' : 'false');
  };

  const isHiddenSaved = localStorage.getItem('hide_stats') === 'true';
  updateState(isHiddenSaved);

  btnToggle.addEventListener('click', () => {
    const isHidden = !statsGrid.classList.contains('stats-hidden');
    updateState(isHidden);
  });

  if (btnExpandTicker) {
    btnExpandTicker.addEventListener('click', () => {
      updateState(false);
    });
  }
}

async function loadConfig() {
  try {
    const res = await fetch('/api/v1/config');
    if (!res.ok) return;
    const cfg = await res.json();

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.value = val ?? '';
    };

    setVal('cfg-prowlarr-url', cfg.prowlarr_url);
    setVal('cfg-prowlarr-key', cfg.prowlarr_api_key);
    setVal('cfg-torznab-key', cfg.torznab_api_key);
    setVal('cfg-dht-workers', cfg.dht_workers || 15);

    const dlRateInput = document.getElementById('cfg-max-download-rate');
    if (dlRateInput) {
      dlRateInput.value = cfg.max_download_rate ? Math.round(cfg.max_download_rate / 1024) : 0;
    }
    const ulRateInput = document.getElementById('cfg-max-upload-rate');
    if (ulRateInput) {
      ulRateInput.value = cfg.max_upload_rate ? Math.round(cfg.max_upload_rate / 1024) : 0;
    }
    const monthlyLimitInput = document.getElementById('cfg-monthly-data-limit');
    if (monthlyLimitInput) {
      monthlyLimitInput.value = cfg.monthly_data_limit_bytes ? (cfg.monthly_data_limit_bytes / (1024 * 1024 * 1024)).toFixed(1) : 0;
    }

    const torznabKeyDisplay = document.getElementById('torznab-key-display');
    if (torznabKeyDisplay) torznabKeyDisplay.textContent = cfg.torznab_api_key || 'N/A';
    const torznabUrlDisplay = document.getElementById('torznab-url-display');
    if (torznabUrlDisplay) torznabUrlDisplay.textContent = `${window.location.origin}/api/v1/torznab`;

    const autoPruneCheck = document.getElementById('cfg-auto-prune-dead');
    if (autoPruneCheck) {
      autoPruneCheck.checked = !!cfg.auto_prune_dead;
    }
    const autoPruneDays = document.getElementById('cfg-auto-prune-days');
    if (autoPruneDays && cfg.auto_prune_days) {
      autoPruneDays.value = cfg.auto_prune_days;
    }

    const filterEnabledCheck = document.getElementById('cfg-filter-enabled');
    if (filterEnabledCheck) {
      filterEnabledCheck.checked = !!cfg.filter_enabled;
    }
    const filterModeSelect = document.getElementById('cfg-filter-category-mode');
    if (filterModeSelect && cfg.filter_category_mode) {
      filterModeSelect.value = cfg.filter_category_mode;
    }
    const activeCats = new Set((cfg.filter_categories || []).map(c => c.toLowerCase()));
    document.querySelectorAll('.filter-cat-check').forEach(cb => {
      cb.checked = activeCats.has(cb.value.toLowerCase());
    });
    const filterKwInput = document.getElementById('cfg-filter-keywords');
    if (filterKwInput) {
      filterKwInput.value = (cfg.filter_keywords || []).join(', ');
    }
    if (typeof updateFilterPreview === 'function' && document.getElementById('filter-unmatched-badge')) {
      updateFilterPreview();
    }

    const scraperEnabled = document.getElementById('cfg-scraper-enabled');
    if (scraperEnabled) scraperEnabled.checked = cfg.scraper_enabled !== false;
    const scraperInterval = document.getElementById('cfg-scraper-interval');
    if (scraperInterval) scraperInterval.value = cfg.scraper_interval_min || 30;
    const scraperBatch = document.getElementById('cfg-scraper-batch-size');
    if (scraperBatch) scraperBatch.value = cfg.scraper_batch_size || 50;
    const scraperAutoupdate = document.getElementById('cfg-scraper-autoupdate');
    if (scraperAutoupdate) scraperAutoupdate.checked = cfg.scraper_auto_update_trackers !== false;
    const scraperUrl = document.getElementById('cfg-scraper-trackers-url');
    if (scraperUrl) scraperUrl.value = cfg.scraper_trackers_url || '';
    const scraperTrackers = document.getElementById('cfg-scraper-trackers');
    if (scraperTrackers && cfg.scraper_trackers) scraperTrackers.value = cfg.scraper_trackers.join('\n');
    if (typeof loadScraperStats === 'function' && document.getElementById('scraper-stat-total')) {
      loadScraperStats();
    }
  } catch (e) {
    console.error('Config fetch error:', e);
  }
}

let prowlarrSearchSeq = 0;
let prowlarrAbortCtrl = null;

async function triggerBackgroundProwlarrSearch(query) {
  const indicator = document.getElementById('prowlarr-live-indicator');
  if (!indicator) return;

  const currentSeq = ++prowlarrSearchSeq;
  if (prowlarrAbortCtrl) {
    try { prowlarrAbortCtrl.abort(); } catch (e) {}
  }
  prowlarrAbortCtrl = new AbortController();

  indicator.className = 'prowlarr-status-pill';
  indicator.textContent = '📡 Querying Prowlarr in background...';
  indicator.style.display = 'inline-flex';

  try {
    const res = await fetch(`/api/v1/prowlarr/search?q=${encodeURIComponent(query)}&limit=30`, {
      signal: prowlarrAbortCtrl.signal
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();

    if (currentSeq !== prowlarrSearchSeq) return;

    if (data.status === 'unconfigured') {
      indicator.style.display = 'none';
      return;
    }

    if (data.added > 0) {
      indicator.className = 'prowlarr-status-pill success';
      indicator.textContent = `✓ Prowlarr added ${data.added} new torrent${data.added > 1 ? 's' : ''}`;
      // Refresh local results immediately to display newly ingested items in the table
      if (filterState.query.trim().toLowerCase() === query.trim().toLowerCase()) {
        performSearch(filterState.query, false);
      }
      setTimeout(() => {
        if (currentSeq === prowlarrSearchSeq) {
          indicator.style.display = 'none';
        }
      }, 4000);
    } else {
      indicator.className = 'prowlarr-status-pill dim';
      indicator.textContent = data.count > 0 ? `✓ Prowlarr checked (${data.count} already indexed)` : `✓ Prowlarr checked (no external results)`;
      if (data.count > 0 && filterState.query.trim().toLowerCase() === query.trim().toLowerCase()) {
        // In case items were indexed in background or previously, refresh results list
        performSearch(filterState.query, false);
      }
      setTimeout(() => {
        if (currentSeq === prowlarrSearchSeq) {
          indicator.style.display = 'none';
        }
      }, 2500);
    }
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (currentSeq !== prowlarrSearchSeq) return;
    indicator.style.display = 'none';
  }
}

async function performSearch(overrideQuery, triggerProwlarr = true, silent = false) {
  const loading = document.getElementById('loading-spinner');
  const countText = document.getElementById('results-count-text');
  const emptyState = document.getElementById('empty-state');
  const skeleton = document.getElementById('skeleton-container');
  const tableWrap = document.getElementById('torrent-table-wrap');
  const cardsWrap = document.getElementById('torrents-cards');
  const checkProwlarr = document.getElementById('check-prowlarr-live');
  // Default to true when checkbox is absent — always query Prowlarr in the background
  const queryProwlarr = checkProwlarr ? checkProwlarr.checked : true;

  if (overrideQuery !== undefined) {
    filterState.query = overrideQuery;
  }

  if (loading && !silent) loading.style.display = 'inline-block';
  if (skeleton && !silent) {
    if (!skeleton.innerHTML.trim()) {
      skeleton.innerHTML = Array(6).fill('<div class="skeleton-row"></div>').join('');
    }
    skeleton.style.display = 'flex';
    if (tableWrap) tableWrap.style.display = 'none';
    if (cardsWrap) cardsWrap.style.display = 'none';
    if (emptyState) emptyState.style.display = 'none';
  }
  renderActiveFilterBadges();

  try {
    const params = new URLSearchParams({
      q: filterState.query,
      category: filterState.category !== 'all' ? filterState.category : '',
      source: filterState.source !== 'all' ? filterState.source : '',
      resolution: filterState.resolution !== 'all' ? filterState.resolution : '',
      codec: filterState.codec !== 'all' ? filterState.codec : '',
      quality: filterState.quality !== 'all' ? filterState.quality : '',
      release_group: filterState.releaseGroup || '',
      include_suspicious: filterState.includeSuspicious ? 'true' : 'false',
      sort: filterState.sort,
      min_size: filterState.minSize > 0 ? filterState.minSize.toString() : '',
      max_size: filterState.maxSize > 0 ? filterState.maxSize.toString() : '',
      page: filterState.page.toString(),
      limit: filterState.limit.toString(),
      offset: ((filterState.page - 1) * filterState.limit).toString(),
      prowlarr: 'false', // Local search is always non-blocking
      _t: Date.now().toString()
    });

    const res = await fetch(`/api/v1/search?${params.toString()}`);
    const data = await res.json();

    currentTorrents = data.items || [];
    if (skeleton) skeleton.style.display = 'none';

    if (currentTorrents.length === 0) {
      if (emptyState) emptyState.style.display = 'block';
      if (tableWrap) tableWrap.style.display = 'none';
      if (cardsWrap) cardsWrap.style.display = 'none';
    } else {
      if (emptyState) emptyState.style.display = 'none';
      renderResults(currentTorrents);
    }
    focusedIndex = -1;

    const total = data.total || 0;
    const limit = filterState.limit;
    const page = filterState.page;
    const totalPages = data.total_pages || Math.max(1, Math.ceil(total / limit));
    lastTotalPages = totalPages;

    if (countText) {
      if (filterState.query.trim() === '') {
        countText.textContent = `Showing ${currentTorrents.length} of ${total.toLocaleString()} torrents (Page ${page} of ${totalPages})`;
      } else {
        countText.textContent = `Found ${total.toLocaleString()} results for "${filterState.query}" (Page ${page} of ${totalPages})`;
      }
    }

    renderPagination(total, page, limit, totalPages);

    // After instant local search finishes, if Prowlarr is enabled, query in background
    if (triggerProwlarr && queryProwlarr && filterState.query.trim() !== '' && filterState.page === 1) {
      triggerBackgroundProwlarrSearch(filterState.query.trim());
    }
  } catch (err) {
    console.error('Search error:', err);
    if (countText && !silent) countText.textContent = 'Error fetching search results';
    if (skeleton) skeleton.style.display = 'none';
  } finally {
    if (loading && !silent) loading.style.display = 'none';
    if (skeleton) skeleton.style.display = 'none';
  }
}

function goToPage(p) {
  if (p < 1 || (lastTotalPages && p > lastTotalPages)) return;
  filterState.page = p;
  filterState.offset = (p - 1) * filterState.limit;
  performSearch();
  const target = document.querySelector('.results-header') || document.querySelector('.results-section');
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function renderPagination(total, page, limit, totalPages) {
  const paginationBar = document.getElementById('pagination-bar');
  if (!paginationBar) return;

  if (total <= 0) {
    paginationBar.style.display = 'none';
    return;
  }
  paginationBar.style.display = 'flex';

  const start = (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  const startEl = document.getElementById('page-start');
  const endEl = document.getElementById('page-end');
  const totalEl = document.getElementById('page-total');
  if (startEl) startEl.textContent = start.toLocaleString();
  if (endEl) endEl.textContent = end.toLocaleString();
  if (totalEl) totalEl.textContent = total.toLocaleString();

  const btnFirst = document.getElementById('btn-page-first');
  const btnPrev = document.getElementById('btn-page-prev');
  const btnNext = document.getElementById('btn-page-next');
  const btnLast = document.getElementById('btn-page-last');

  if (btnFirst) btnFirst.disabled = page <= 1;
  if (btnPrev) btnPrev.disabled = page <= 1;
  if (btnNext) btnNext.disabled = page >= totalPages;
  if (btnLast) btnLast.disabled = page >= totalPages;

  const pageNums = document.getElementById('page-numbers');
  if (pageNums) {
    pageNums.innerHTML = '';
    const maxButtons = 5;
    let startPage = Math.max(1, page - 2);
    let endPage = Math.min(totalPages, startPage + maxButtons - 1);
    if (endPage - startPage < maxButtons - 1) {
      startPage = Math.max(1, endPage - maxButtons + 1);
    }

    if (startPage > 1) {
      addPageBtn(pageNums, 1, page === 1);
      if (startPage > 2) {
        addEllipsis(pageNums);
      }
    }

    for (let i = startPage; i <= endPage; i++) {
      addPageBtn(pageNums, i, page === i);
    }

    if (endPage < totalPages) {
      if (endPage < totalPages - 1) {
        addEllipsis(pageNums);
      }
      addPageBtn(pageNums, totalPages, page === totalPages);
    }
  }
}

function addPageBtn(container, pageNum, isActive) {
  const btn = document.createElement('button');
  btn.className = `btn-page ${isActive ? 'active' : ''}`;
  btn.textContent = pageNum;
  if (!isActive) {
    btn.addEventListener('click', () => goToPage(pageNum));
  }
  container.appendChild(btn);
}

function addEllipsis(container) {
  const span = document.createElement('span');
  span.className = 'page-ellipsis';
  span.textContent = '…';
  container.appendChild(span);
}

function cleanTitleKey(name) {
  if (!name) return '';
  let s = name.toLowerCase();
  // Remove file extensions
  s = s.replace(/\.(mkv|mp4|avi|iso|zip|rar|7z|tar|gz|exe|epub|pdf)$/i, '');
  // Remove bracketed info [xxx] or (xxx)
  s = s.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ');
  // Remove resolution, quality, codec, release info
  const removeTerms = [
    '2160p', '4k', 'uhd', '1080p', '1080i', '720p', '480p', '576p',
    'bluray', 'bdrip', 'brrip', 'remux', 'web-dl', 'webdl', 'webrip', 'web', 'hdtv', 'pdtv', 'cam', 'ts',
    'x265', 'h265', 'hevc', 'x264', 'h264', 'avc', 'av1', 'xvid', 'divx',
    '10bit', '8bit', 'hdr10+', 'hdr10', 'hdr', 'dovi', 'dv',
    'dts-hd', 'truehd', 'atmos', 'dts', 'dd5.1', 'ac3', 'eac3', 'aac', 'flac', 'mp3',
    'yts', 'yify', 'rarbg', 'tgx', 'psa', 'flux', 'ntb', 'galaxyrg'
  ];
  for (const t of removeTerms) {
    const reg = new RegExp(`\\b${t}\\b`, 'gi');
    s = s.replace(reg, ' ');
  }
  // Replace dots, underscores, dashes with spaces
  s = s.replace(/[-_.]+/g, ' ');
  return s.trim().replace(/\s+/g, ' ');
}

function renderTable(items) {
  const tbody = document.getElementById('torrents-tbody');
  tbody.innerHTML = '';

  if (!filterState.groupByTitle || items.length === 0) {
    items.forEach((item, index) => {
      renderTorrentRow(tbody, item, index, null);
    });
    scheduleBackgroundSwarmRefresh(items);
    return;
  }

  // Group items by cleaned title key
  const groups = new Map();
  items.forEach((item, index) => {
    const key = cleanTitleKey(item.name);
    if (!key || key.length < 3) {
      // If title cannot be meaningfully normalized, treat as individual group
      groups.set(item.info_hash, [{ item, index }]);
    } else {
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push({ item, index });
    }
  });

  let groupCounter = 0;
  groups.forEach((groupItems) => {
    groupCounter++;
    const primary = groupItems[0];
    const subItems = groupItems.slice(1);
    const groupId = `grp-${groupCounter}`;

    renderTorrentRow(tbody, primary.item, primary.index, {
      groupId: groupId,
      totalReleases: groupItems.length,
      hasChildren: subItems.length > 0
    });

    if (subItems.length > 0) {
      subItems.forEach(sub => {
        renderTorrentRow(tbody, sub.item, sub.index, {
          groupId: groupId,
          isChild: true
        });
      });
    }
  });

  // Staggered non-blocking background auto-refresh for torrents not scraped within 1 hour
  scheduleBackgroundSwarmRefresh(items);
}

function renderTorrentRow(tbody, item, index, groupMeta) {
  const tr = document.createElement('tr');
  tr.className = 'torrent-row';

  if (groupMeta && groupMeta.isChild) {
    tr.className += ` child-release-row child-of-${groupMeta.groupId}`;
    tr.style.display = 'none'; // Initially collapsed
  }

  let sourceBadge = `<span class="badge badge-dht btn-filter-source" style="cursor: pointer;" data-source="dht" title="Filter by DHT Wire">DHT Wire</span>`;
  if (item.source === 'prowlarr') {
    sourceBadge = `<span class="badge badge-prowlarr btn-filter-source" style="cursor: pointer;" data-source="prowlarr" title="Filter by Prowlarr">Prowlarr</span>`;
  } else if (item.source === 'manual') {
    sourceBadge = `<span class="badge btn-filter-source" style="color: #38bdf8; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.3); cursor: pointer;" data-source="manual" title="Filter by Manual">Manual</span>`;
  } else if (item.source && item.source.startsWith('trending:')) {
    const prov = item.source.replace(/^trending:/i, '').toUpperCase();
    sourceBadge = `<span class="badge btn-filter-source" style="color: #ec4899; background: rgba(236, 72, 153, 0.15); border: 1px solid rgba(236, 72, 153, 0.3); cursor: pointer;" data-source="${escapeHtml(item.source)}" title="Filter by ${escapeHtml(item.source)}">⚡ ${escapeHtml(prov)}</span>`;
  } else if (item.source && item.source !== 'dht') {
    sourceBadge = `<span class="badge btn-filter-source" style="color: #fb923c; background: rgba(251, 146, 60, 0.15); border: 1px solid rgba(251, 146, 60, 0.3); cursor: pointer;" data-source="${escapeHtml(item.source)}" title="Filter by ${escapeHtml(item.source)}">${escapeHtml(item.source)}</span>`;
  }

  const magnet = item.magnet_uri || `magnet:?xt=urn:btih:${item.info_hash}&dn=${encodeURIComponent(item.name)}`;

  const cat = item.category || 'Other';
  let catColor = '#94a3b8';
  let catBg = 'rgba(148, 163, 184, 0.15)';
  let catBorder = 'rgba(148, 163, 184, 0.3)';
  if (cat === 'Video') {
    catColor = '#c084fc';
    catBg = 'rgba(168, 85, 247, 0.15)';
    catBorder = 'rgba(168, 85, 247, 0.3)';
  } else if (cat === 'Audio') {
    catColor = '#f472b6';
    catBg = 'rgba(236, 72, 153, 0.15)';
    catBorder = 'rgba(236, 72, 153, 0.3)';
  } else if (cat === 'Software') {
    catColor = '#facc15';
    catBg = 'rgba(234, 179, 8, 0.15)';
    catBorder = 'rgba(234, 179, 8, 0.3)';
  } else if (cat === 'Books') {
    catColor = '#34d399';
    catBg = 'rgba(16, 185, 129, 0.15)';
    catBorder = 'rgba(16, 185, 129, 0.3)';
  } else if (cat === 'XXX') {
    catColor = '#fb7185';
    catBg = 'rgba(244, 63, 94, 0.15)';
    catBorder = 'rgba(244, 63, 94, 0.35)';
  }
  const catBadge = `<span class="badge btn-filter-cat" style="color: ${catColor}; background: ${catBg}; border: 1px solid ${catBorder}; cursor: pointer;" data-cat="${escapeHtml(cat)}" title="Filter by ${escapeHtml(cat)}">${escapeHtml(cat)}</span>`;

  let tagsHtml = '';
  const tagBadges = [];
  if (item.resolution) {
    const safeRes = String(item.resolution);
    const cls = `tag-res-${escapeHtml(safeRes).toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
    tagBadges.push(`<span class="tag-badge ${cls} btn-filter-tag" data-tag-type="resolution" data-tag-val="${escapeHtml(safeRes)}">${escapeHtml(safeRes)}</span>`);
  }
  if (item.codec) {
    const safeCodec = String(item.codec);
    tagBadges.push(`<span class="tag-badge tag-codec btn-filter-tag" data-tag-type="codec" data-tag-val="${escapeHtml(safeCodec)}">${escapeHtml(safeCodec)}</span>`);
  }
  if (item.quality) {
    const safeQuality = String(item.quality);
    tagBadges.push(`<span class="tag-badge tag-quality btn-filter-tag" data-tag-type="quality" data-tag-val="${escapeHtml(safeQuality)}">${escapeHtml(safeQuality)}</span>`);
  }
  if (item.hdr) {
    tagBadges.push(`<span class="tag-badge tag-hdr">${escapeHtml(item.hdr)}</span>`);
  }
  if (item.audio) {
    tagBadges.push(`<span class="tag-badge tag-audio">${escapeHtml(item.audio)}</span>`);
  }
  if (item.release_group) {
    const safeGroup = String(item.release_group);
    tagBadges.push(`<span class="tag-badge tag-group btn-filter-tag" data-tag-type="releaseGroup" data-tag-val="${escapeHtml(safeGroup)}">${escapeHtml(safeGroup)}</span>`);
  }
  if (item.is_suspicious) {
    tagBadges.push(`<span class="tag-badge tag-spam" title="${escapeHtml(item.spam_reasons || 'Flagged by anti-spam heuristics')}">⚠️ Suspicious (${item.spam_score}%)</span>`);
  }
  if (tagBadges.length > 0) {
    tagsHtml = `<div class="tags-row">${tagBadges.join('')}</div>`;
  }

  // Release group badge toggle for parent row
  let groupBadgeHtml = '';
  if (groupMeta && groupMeta.hasChildren) {
    groupBadgeHtml = `
      <button class="btn-group-toggle" data-group-id="${escapeHtml(groupMeta.groupId)}">
        <span class="group-toggle-arrow">▶</span>
        <span>${groupMeta.totalReleases} releases</span>
      </button>
    `;
  } else if (groupMeta && groupMeta.isChild) {
    groupBadgeHtml = `<span class="child-indicator">↳</span>`;
  }

  tr.setAttribute('data-hash', item.info_hash);
  const seeders = item.seeders || 0;
  const leechers = item.leechers || 0;
  const seedersClass = seeders === 0 ? 'seeders-badge zero' : 'seeders-badge';
  const leechersClass = leechers === 0 ? 'leechers-badge zero' : 'leechers-badge';
  const healthClass = getHealthClass(seeders);
  const healthLabel = getHealthLabel(seeders);
  const scrapedText = item.last_scraped ? `Scraped ${formatTimeAgo(item.last_scraped)}` : 'Unscraped';

  let safeMagnet = (item.magnet_uri || `magnet:?xt=urn:btih:${item.info_hash}&dn=${encodeURIComponent(item.name || '')}`);
  if (!safeMagnet.startsWith('magnet:?')) {
    safeMagnet = `magnet:?xt=urn:btih:${encodeURIComponent(item.info_hash)}&dn=${encodeURIComponent(item.name || '')}`;
  }

  tr.innerHTML = `
    <td class="col-title torrent-title-cell" data-label="Title">
      <div style="display: flex; align-items: flex-start; gap: 6px;">
        ${groupBadgeHtml}
        <div style="flex: 1; min-width: 0;">
          <a href="javascript:void(0)" class="torrent-title btn-row-details" data-index="${index}">${escapeHtml(item.name)}</a>
          ${tagsHtml}
          <div class="torrent-hash">${escapeHtml(item.info_hash)}</div>
        </div>
      </div>
    </td>
    <td class="col-category" data-label="Category">${catBadge}</td>
    <td class="col-size" data-label="Size">${item.size > 0 ? formatBytes(item.size) : `<button class="btn-fetch-meta btn-row-fetch-meta" data-hash="${escapeHtml(item.info_hash)}" title="Fetch metadata via BEP-9 peers">⚡ Fetch Size</button>`}</td>
    <td class="col-files" data-label="Files">
      <button class="btn-files-badge btn-row-files" data-index="${index}" title="View files in this torrent">
        📁 ${item.file_count || 1} ${item.file_count === 1 ? 'file' : 'files'}
      </button>
    </td>
    <td class="col-peers peers-cell" data-label="Peers">
      <div class="peer-badges" style="display: flex; flex-direction: column; gap: 4px; align-items: flex-start;">
        <div style="display: flex; align-items: center; gap: 4px; flex-wrap: nowrap;">
          <span class="${seedersClass}" title="${seeders} Seeders">▲ ${seeders}</span>
          <span class="${leechersClass}" title="${leechers} Leechers">▼ ${leechers}</span>
          <span class="health-badge ${healthClass}" title="Swarm Health: ${healthLabel}">${healthLabel}</span>
        </div>
        <div class="scrape-meta-tip" style="font-size: 0.7rem; color: var(--text-muted); white-space: nowrap;">${escapeHtml(scrapedText)}</div>
      </div>
    </td>
    <td class="col-source" data-label="Source">${sourceBadge}</td>
    <td class="col-date" data-label="Added" style="color: var(--text-dim); font-size: 0.8rem;">${formatDate(item.created_time)}</td>
    <td class="col-actions torrent-actions-cell" data-label="Actions" style="text-align: right;">
      <div class="action-btns" style="justify-content: flex-end;">
        <button class="btn-icon btn-row-send-client" data-index="${index}" data-hash="${escapeHtml(item.info_hash)}" title="Send to BitTorrent Download Client">🚀</button>
        <button class="btn-icon btn-icon-scrape btn-row-scrape" id="scrape-btn-${escapeHtml(item.info_hash)}" data-hash="${escapeHtml(item.info_hash)}" title="Refresh Live Peers via UDP Trackers">🔄</button>
        <a href="${escapeHtml(safeMagnet)}" class="btn-icon btn-icon-magnet" title="Magnet Download">🧲</a>
        <button class="btn-icon btn-icon-delete btn-row-delete" data-hash="${escapeHtml(item.info_hash)}" data-index="${index}" title="Delete from database">🗑️</button>
      </div>
    </td>
  `;
  tbody.appendChild(tr);

  // Safely attach event handlers without inline attribute evaluation
  tr.querySelectorAll('.btn-row-details').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); showDetails(parseInt(el.dataset.index, 10)); });
  });
  tr.querySelectorAll('.btn-row-files').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); showFiles(parseInt(el.dataset.index, 10)); });
  });
  tr.querySelectorAll('.btn-filter-source').forEach(el => {
      el.addEventListener('click', (e) => { e.stopPropagation(); setSourceFilter(el.dataset.source); });
    });
    tr.querySelectorAll('.btn-filter-cat').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); setCategoryFilter(el.dataset.cat); });
  });
  tr.querySelectorAll('.btn-filter-tag').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); filterByTag(el.dataset.tagType, el.dataset.tagVal); });
  });
  tr.querySelectorAll('.btn-group-toggle').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); toggleReleaseGroup(el.dataset.groupId, el); });
  });
  tr.querySelectorAll('.btn-row-fetch-meta').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); triggerResolveMetadata(el.dataset.hash, el); });
  });
  tr.querySelectorAll('.btn-row-send-client').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const it = currentTorrents[parseInt(el.dataset.index, 10)];
      if (it) openQuickSendModal(it);
    });
  });
  tr.querySelectorAll('.btn-row-scrape').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); triggerScrape(el.dataset.hash, el); });
  });
  tr.querySelectorAll('.btn-row-delete').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const it = currentTorrents[parseInt(el.dataset.index, 10)];
      deleteTorrentPrompt(el.dataset.hash, it ? it.name : '');
    });
  });
}

function toggleReleaseGroup(groupId, btn) {
  const childRows = document.querySelectorAll(`.child-of-${groupId}`);
  const isExpanded = btn.classList.toggle('expanded');
  const arrow = btn.querySelector('.group-toggle-arrow');
  if (arrow) {
    arrow.textContent = isExpanded ? '▼' : '▶';
  }
  childRows.forEach(row => {
    row.style.display = isExpanded ? 'table-row' : 'none';
  });
}

function renderResults(items) {
  const tableWrap = document.getElementById('torrent-table-wrap');
  const cardsWrap = document.getElementById('torrents-cards');
  if (currentViewMode === 'cards') {
    if (tableWrap) tableWrap.style.display = 'none';
    if (cardsWrap) cardsWrap.style.display = 'grid';
    renderCards(items);
  } else {
    if (tableWrap) tableWrap.style.display = 'block';
    if (cardsWrap) cardsWrap.style.display = 'none';
    renderTable(items);
  }
}

function renderCards(items) {
  const container = document.getElementById('torrents-cards');
  if (!container) return;
  container.innerHTML = '';

  if (!filterState.groupByTitle || items.length === 0) {
    items.forEach((item, index) => {
      renderTorrentCard(container, item, index, null);
    });
    scheduleBackgroundSwarmRefresh(items);
    return;
  }

  // Group items by cleaned title key
  const groups = new Map();
  items.forEach((item, index) => {
    const key = cleanTitleKey(item.name);
    if (!key || key.length < 3) {
      groups.set(item.info_hash, [{ item, index }]);
    } else {
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push({ item, index });
    }
  });

  let groupCounter = 0;
  groups.forEach((groupItems) => {
    groupCounter++;
    const primary = groupItems[0];
    const subItems = groupItems.slice(1);
    const groupId = `card-grp-${groupCounter}`;

    renderTorrentCard(container, primary.item, primary.index, {
      groupId: groupId,
      totalReleases: groupItems.length,
      hasChildren: subItems.length > 0,
      childItems: subItems
    });
  });

  scheduleBackgroundSwarmRefresh(items);
}

function renderTorrentCard(container, item, index, groupMeta) {
  const card = document.createElement('div');
  const cat = item.category || 'Other';
  let catClass = 'cat-other';
  if (cat === 'Video') catClass = 'cat-video';
  else if (cat === 'Audio') catClass = 'cat-audio';
  else if (cat === 'Software') catClass = 'cat-software';
  else if (cat === 'Books') catClass = 'cat-books';
  else if (cat === 'XXX') catClass = 'cat-xxx';

  card.className = `torrent-card ${catClass}`;
  card.setAttribute('data-index', index);
  card.setAttribute('data-hash', item.info_hash);

  // Category badge colors
  let catColor = '#94a3b8';
  let catBg = 'rgba(148, 163, 184, 0.15)';
  let catBorder = 'rgba(148, 163, 184, 0.3)';
  if (cat === 'Video') { catColor = '#c084fc'; catBg = 'rgba(168, 85, 247, 0.15)'; catBorder = 'rgba(168, 85, 247, 0.3)'; }
  else if (cat === 'Audio') { catColor = '#f472b6'; catBg = 'rgba(236, 72, 153, 0.15)'; catBorder = 'rgba(236, 72, 153, 0.3)'; }
  else if (cat === 'Software') { catColor = '#facc15'; catBg = 'rgba(234, 179, 8, 0.15)'; catBorder = 'rgba(234, 179, 8, 0.3)'; }
  else if (cat === 'Books') { catColor = '#34d399'; catBg = 'rgba(16, 185, 129, 0.15)'; catBorder = 'rgba(16, 185, 129, 0.3)'; }
  else if (cat === 'XXX') { catColor = '#fb7185'; catBg = 'rgba(244, 63, 94, 0.15)'; catBorder = 'rgba(244, 63, 94, 0.35)'; }

  // Source badge
  let sourceBadge = `<span class="badge badge-dht btn-filter-source" style="cursor: pointer;" data-source="dht" title="Filter by DHT Wire">DHT Wire</span>`;
  if (item.source === 'prowlarr') {
    sourceBadge = `<span class="badge badge-prowlarr btn-filter-source" style="cursor: pointer;" data-source="prowlarr" title="Filter by Prowlarr">Prowlarr</span>`;
  } else if (item.source === 'manual') {
    sourceBadge = `<span class="badge btn-filter-source" style="color: #38bdf8; background: rgba(56, 189, 248, 0.15); border: 1px solid rgba(56, 189, 248, 0.3); cursor: pointer;" data-source="manual" title="Filter by Manual">Manual</span>`;
  } else if (item.source && item.source.startsWith('trending:')) {
    const prov = item.source.replace(/^trending:/i, '').toUpperCase();
    sourceBadge = `<span class="badge btn-filter-source" style="color: #ec4899; background: rgba(236, 72, 153, 0.15); border: 1px solid rgba(236, 72, 153, 0.3); cursor: pointer;" data-source="${escapeHtml(item.source)}" title="Filter by ${escapeHtml(item.source)}">⚡ ${escapeHtml(prov)}</span>`;
  } else if (item.source && item.source !== 'dht') {
    sourceBadge = `<span class="badge btn-filter-source" style="color: #fb923c; background: rgba(251, 146, 60, 0.15); border: 1px solid rgba(251, 146, 60, 0.3); cursor: pointer;" data-source="${escapeHtml(item.source)}" title="Filter by ${escapeHtml(item.source)}">${escapeHtml(item.source)}</span>`;
  }

  // Tags
  const tagBadges = [];
  if (item.resolution) {
    const safeRes = String(item.resolution);
    const cls = `tag-res-${escapeHtml(safeRes).toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
    tagBadges.push(`<span class="tag-badge ${cls} btn-filter-tag" data-tag-type="resolution" data-tag-val="${escapeHtml(safeRes)}">${escapeHtml(safeRes)}</span>`);
  }
  if (item.codec) {
    const safeCodec = String(item.codec);
    tagBadges.push(`<span class="tag-badge tag-codec btn-filter-tag" data-tag-type="codec" data-tag-val="${escapeHtml(safeCodec)}">${escapeHtml(safeCodec)}</span>`);
  }
  if (item.quality) {
    const safeQuality = String(item.quality);
    tagBadges.push(`<span class="tag-badge tag-quality btn-filter-tag" data-tag-type="quality" data-tag-val="${escapeHtml(safeQuality)}">${escapeHtml(safeQuality)}</span>`);
  }
  if (item.hdr) {
    tagBadges.push(`<span class="tag-badge tag-hdr">${escapeHtml(item.hdr)}</span>`);
  }
  if (item.audio) {
    tagBadges.push(`<span class="tag-badge tag-audio">${escapeHtml(item.audio)}</span>`);
  }
  if (item.release_group) {
    const safeGroup = String(item.release_group);
    tagBadges.push(`<span class="tag-badge tag-group btn-filter-tag" data-tag-type="releaseGroup" data-tag-val="${escapeHtml(safeGroup)}">${escapeHtml(safeGroup)}</span>`);
  }
  if (item.is_suspicious) {
    tagBadges.push(`<span class="tag-badge tag-spam" title="${escapeHtml(item.spam_reasons || 'Flagged by anti-spam heuristics')}">⚠️ Suspicious</span>`);
  }

  const seeders = item.seeders || 0;
  const leechers = item.leechers || 0;
  const healthClass = getHealthClass(seeders);
  const healthLabel = getHealthLabel(seeders);

  let safeMagnet = (item.magnet_uri || `magnet:?xt=urn:btih:${item.info_hash}&dn=${encodeURIComponent(item.name || '')}`);
  if (!safeMagnet.startsWith('magnet:?')) {
    safeMagnet = `magnet:?xt=urn:btih:${encodeURIComponent(item.info_hash)}&dn=${encodeURIComponent(item.name || '')}`;
  }

  const sizeText = item.size > 0 ? formatBytes(item.size) : `<button class="btn-fetch-meta btn-card-fetch-meta" data-hash="${escapeHtml(item.info_hash)}" title="Fetch metadata via BEP-9 peers">⚡ Fetch Size</button>`;

  let variantsHtml = '';
  if (groupMeta && groupMeta.hasChildren) {
    const rows = groupMeta.childItems.map(c => {
      let childMagnet = (c.item.magnet_uri || `magnet:?xt=urn:btih:${c.item.info_hash}&dn=${encodeURIComponent(c.item.name || '')}`);
      if (!childMagnet.startsWith('magnet:?')) {
        childMagnet = `magnet:?xt=urn:btih:${encodeURIComponent(c.item.info_hash)}&dn=${encodeURIComponent(c.item.name || '')}`;
      }
      const label = c.item.resolution || c.item.quality || 'Release';
      return `
        <div class="card-variant-row">
          <span style="font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px;" title="${escapeHtml(c.item.name)}">${escapeHtml(label)} (${formatBytes(c.item.size)})</span>
          <div style="display: flex; gap: 6px; align-items: center;">
            <span style="color: #10b981; font-size: 0.75rem;">▲ ${c.item.seeders || 0}</span>
            <a href="${escapeHtml(childMagnet)}" class="btn-icon" title="Magnet" style="padding: 2px 6px; font-size: 0.75rem;">🧲</a>
            <button class="btn-icon btn-card-sub-send" data-index="${c.index}" title="Send to download client" style="padding: 2px 6px; font-size: 0.75rem;">🚀</button>
          </div>
        </div>
      `;
    }).join('');

    variantsHtml = `
      <div style="margin-top: 8px;">
        <button class="btn btn-ghost btn-xs btn-card-group-toggle" data-target="${groupMeta.groupId}" style="width: 100%; justify-content: center; font-size: 0.75rem; padding: 4px 8px;">
          📦 +${groupMeta.childItems.length} other ${groupMeta.childItems.length === 1 ? 'quality' : 'qualities'} ▾
        </button>
        <div class="card-variants-wrap" id="${groupMeta.groupId}" style="display: none;">
          ${rows}
        </div>
      </div>
    `;
  }

  card.innerHTML = `
    <div>
      <div class="card-top">
        <span class="card-category-badge btn-filter-cat" style="color: ${catColor}; background: ${catBg}; border: 1px solid ${catBorder}; cursor: pointer;" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</span>
        <div style="display: flex; gap: 6px; align-items: center;">
          ${sourceBadge}
          <span class="health-badge ${healthClass}" title="Swarm Health: ${healthLabel}">${healthLabel}</span>
        </div>
      </div>

      <a href="javascript:void(0)" class="card-title btn-card-details" data-index="${index}" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</a>

      ${tagBadges.length > 0 ? `<div class="card-tags">${tagBadges.join('')}</div>` : ''}

      <div class="card-meta-row">
        <div>${sizeText}</div>
        <button class="btn-files-badge btn-card-files" data-index="${index}" title="View files in this torrent">📁 ${item.file_count || 1} files</button>
        <div class="card-health">
          <span class="seeds" title="Seeders">▲ ${seeders}</span>
          <span class="leeches" title="Leechers">▼ ${leechers}</span>
        </div>
      </div>

      <div style="font-family: monospace; font-size: 0.7rem; color: var(--text-dim); margin-bottom: 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
        ${escapeHtml(item.info_hash)}
      </div>

      ${variantsHtml}
    </div>

    <div class="card-actions">
      <div class="card-actions-left" style="font-size: 0.72rem; color: var(--text-dim);">
        ${formatDate(item.created_time)}
      </div>
      <div class="card-actions-right">
        <button class="btn-icon btn-card-send" data-index="${index}" title="Send to BitTorrent Download Client">🚀</button>
        <button class="btn-icon btn-icon-scrape btn-card-scrape" data-hash="${escapeHtml(item.info_hash)}" title="Refresh Live Peers via UDP Trackers">🔄</button>
        <a href="${escapeHtml(safeMagnet)}" class="btn-icon btn-icon-magnet" title="Magnet Download">🧲</a>
        <button class="btn-icon btn-icon-delete btn-card-delete" data-hash="${escapeHtml(item.info_hash)}" data-index="${index}" title="Delete from database">🗑️</button>
      </div>
    </div>
  `;

  container.appendChild(card);

  // Attach card event listeners
  card.querySelector('.btn-card-details')?.addEventListener('click', (e) => {
    e.stopPropagation();
    showDetails(index);
  });
  card.querySelector('.btn-card-files')?.addEventListener('click', (e) => {
    e.stopPropagation();
    showFiles(index);
  });
  card.querySelectorAll('.btn-filter-cat').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); setCategoryFilter(el.dataset.cat); });
  });
  card.querySelectorAll('.btn-filter-source').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); setSourceFilter(el.dataset.source); });
  });
  card.querySelectorAll('.btn-filter-tag').forEach(el => {
    el.addEventListener('click', (e) => { e.stopPropagation(); filterByTag(el.dataset.tagType, el.dataset.tagVal); });
  });
  card.querySelector('.btn-card-fetch-meta')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerResolveMetadata(item.info_hash, e.currentTarget);
  });
  card.querySelector('.btn-card-send')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openQuickSendModal(item);
  });
  card.querySelector('.btn-card-scrape')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerScrape(item.info_hash, e.currentTarget);
  });
  card.querySelector('.btn-card-delete')?.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteTorrentPrompt(item.info_hash, item.name);
  });
  card.querySelector('.btn-card-group-toggle')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const btn = e.currentTarget;
    const targetId = btn.dataset.target;
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      const isExpanded = targetEl.style.display !== 'none';
      targetEl.style.display = isExpanded ? 'none' : 'block';
      btn.textContent = isExpanded
        ? `📦 +${groupMeta.childItems.length} other ${groupMeta.childItems.length === 1 ? 'quality' : 'qualities'} ▾`
        : `📦 Hide qualities ▴`;
    }
  });
  card.querySelectorAll('.btn-card-sub-send').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const subIdx = parseInt(el.dataset.index, 10);
      if (currentTorrents[subIdx]) {
        openQuickSendModal(currentTorrents[subIdx]);
      }
    });
  });
}

function getFileIcon(filename) {
  if (!filename) return '📄';
  const ext = filename.split('.').pop().toLowerCase();
  const video = ['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'webm', 'm4v', 'ts', 'vob', 'iso'];
  const audio = ['mp3', 'flac', 'wav', 'aac', 'ogg', 'm4a', 'wma', 'opus'];
  const subtitle = ['srt', 'sub', 'ass', 'vtt', 'idx', 'smi'];
  const archive = ['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'tgz'];
  const image = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'];
  const doc = ['pdf', 'epub', 'mobi', 'azw3', 'txt', 'nfo', 'doc', 'docx', 'cbz', 'cbr'];
  const app = ['exe', 'msi', 'apk', 'dmg', 'pkg', 'deb', 'sh', 'bat'];

  if (video.includes(ext)) return '🎬';
  if (audio.includes(ext)) return '🎵';
  if (subtitle.includes(ext)) return '📝';
  if (archive.includes(ext)) return '📦';
  if (image.includes(ext)) return '🖼️';
  if (doc.includes(ext)) return '📚';
  if (app.includes(ext)) return '💻';
  return '📄';
}

let activeDetailFiles = [];
let currentDetailTorrent = null;

async function openTorrentDetails(item) {
  if (!item) return;
  currentDetailTorrent = item;

  document.getElementById('detail-title').textContent = item.name;
  document.getElementById('detail-hash').textContent = item.info_hash;

  // Metadata Overview Bar
  const sizeEl = document.getElementById('detail-meta-size');
  if (sizeEl) {
    if (item.size > 0) {
      sizeEl.textContent = `💾 ${formatBytes(item.size)}`;
      sizeEl.classList.remove('meta-pill-fetch');
      sizeEl.title = '';
      sizeEl.onclick = null;
    } else {
      sizeEl.textContent = `⚡ 0 B (Fetch)`;
      sizeEl.classList.add('meta-pill-fetch');
      sizeEl.title = 'Click to resolve size and files via BEP-9 peers';
      sizeEl.onclick = () => triggerResolveMetadata(item.info_hash, sizeEl);
    }
  }

  const btnResolveMeta = document.getElementById('btn-resolve-metadata');
  if (btnResolveMeta) {
    if (item.size <= 0) {
      btnResolveMeta.style.display = 'inline-block';
      btnResolveMeta.onclick = () => triggerResolveMetadata(item.info_hash, btnResolveMeta);
    } else {
      btnResolveMeta.style.display = 'none';
    }
  }

  const seedersEl = document.getElementById('detail-meta-seeders');
  if (seedersEl) seedersEl.textContent = `▲ ${item.seeders || 0} Seeders`;

  const leechersEl = document.getElementById('detail-meta-leechers');
  if (leechersEl) leechersEl.textContent = `▼ ${item.leechers || 0} Leechers`;

  const catEl = document.getElementById('detail-meta-category');
  if (catEl) catEl.textContent = `🏷️ ${item.category || 'Other'}`;

  const sourceEl = document.getElementById('detail-meta-source');
  if (sourceEl) sourceEl.textContent = `📡 ${item.source === 'prowlarr' ? 'Prowlarr' : 'DHT Wire'}`;

  const dateEl = document.getElementById('detail-meta-date');
  if (dateEl) dateEl.textContent = `🕒 ${formatDate(item.created_time)}`;

  const scrapedEl = document.getElementById('detail-meta-scraped');
  if (scrapedEl) {
    const scText = item.last_scraped ? `🔄 Scraped ${formatTimeAgo(item.last_scraped)}` : '🔄 Scrape Swarm';
    scrapedEl.textContent = scText;
    scrapedEl.onclick = () => triggerScrape(item.info_hash, scrapedEl);
  }

  const btnSendClient = document.getElementById('btn-send-to-client');
  if (btnSendClient) {
    btnSendClient.onclick = () => openQuickSendModal(item);
  }

  const btnScrapeTorrent = document.getElementById('btn-scrape-torrent');
  if (btnScrapeTorrent) {
    btnScrapeTorrent.onclick = () => triggerScrape(item.info_hash, btnScrapeTorrent);
  }

  // Populate detail tags
  const tagsRow = document.getElementById('detail-tags-row');
  if (tagsRow) {
    tagsRow.innerHTML = '';
    const badges = [];
        if (item.resolution) {
      const cls = `tag-res-${escapeHtml(item.resolution).toLowerCase().replace(/[^a-z0-9_-]/g, '')}`;
      badges.push(`<span class="tag-badge ${cls}">📺 ${escapeHtml(item.resolution)}</span>`);
    }
    if (item.codec) badges.push(`<span class="tag-badge tag-codec">🎞️ ${escapeHtml(item.codec)}</span>`);
    if (item.quality) badges.push(`<span class="tag-badge tag-quality">✨ ${escapeHtml(item.quality)}</span>`);
    if (item.hdr) badges.push(`<span class="tag-badge tag-hdr">🌈 ${escapeHtml(item.hdr)}</span>`);
    if (item.audio) badges.push(`<span class="tag-badge tag-audio">🔊 ${escapeHtml(item.audio)}</span>`);
    if (item.release_group) badges.push(`<span class="tag-badge tag-group">👥 ${escapeHtml(item.release_group)}</span>`);
    if (item.is_suspicious) badges.push(`<span class="tag-badge tag-spam" title="${escapeHtml(item.spam_reasons || 'Flagged by anti-spam heuristics')}">⚠️ Suspicious Risk (${item.spam_score}%): ${escapeHtml(item.spam_reasons || 'Unverified content')}</span>`);
    tagsRow.innerHTML = badges.join('');
    tagsRow.style.display = badges.length > 0 ? 'flex' : 'none';
  }
  
  let safeDetailMagnet = item.magnet_uri || `magnet:?xt=urn:btih:${encodeURIComponent(item.info_hash)}&dn=${encodeURIComponent(item.name || '')}`;
  if (!safeDetailMagnet.startsWith('magnet:?')) {
    safeDetailMagnet = `magnet:?xt=urn:btih:${encodeURIComponent(item.info_hash)}&dn=${encodeURIComponent(item.name || '')}`;
  }
  const detailMagnetBox = document.getElementById('detail-magnet');
  if (detailMagnetBox) {
    detailMagnetBox.textContent = safeDetailMagnet;
    detailMagnetBox.title = 'Click to copy Magnet link';
    detailMagnetBox.style.cursor = 'pointer';
    detailMagnetBox.onclick = async () => {
      const ok = await copyTextToClipboard(safeDetailMagnet);
      if (ok) {
        showToast('Magnet link copied to clipboard!', 'success');
      }
    };
  }

  const magnetLink = document.getElementById('detail-magnet-link');
  if (magnetLink) {
    magnetLink.href = safeDetailMagnet;
  }

  const btnCopyMagnet = document.getElementById('btn-copy-magnet');
  if (btnCopyMagnet) {
    btnCopyMagnet.onclick = async (e) => {
      e.preventDefault();
      const ok = await copyTextToClipboard(safeDetailMagnet);
      if (ok) {
        const orig = btnCopyMagnet.textContent;
        btnCopyMagnet.textContent = '✓ Copied!';
        btnCopyMagnet.style.borderColor = 'var(--accent-green, #10b981)';
        btnCopyMagnet.style.color = '#34d399';
        showToast('Magnet link copied to clipboard!', 'success');
        setTimeout(() => {
          btnCopyMagnet.textContent = orig;
          btnCopyMagnet.style.borderColor = '';
          btnCopyMagnet.style.color = '';
        }, 1500);
      } else {
        showToast('Failed to copy magnet link to clipboard', 'error');
      }
    };
  }

  // Parse files
  let rawFiles = [];
  try {
    if (item.files_json) {
      rawFiles = typeof item.files_json === 'string' ? JSON.parse(item.files_json) : item.files_json;
    }
  } catch (e) {}

  activeDetailFiles = normalizeFiles(rawFiles, item.name);
  renderFilesList(activeDetailFiles);
  updatePrimaryMediaBanner(activeDetailFiles);

  const filterInput = document.getElementById('detail-files-filter');
  if (filterInput) {
    filterInput.value = '';
    filterInput.oninput = () => {
      const q = filterInput.value.trim().toLowerCase();
      if (!q) {
        renderFilesList(activeDetailFiles);
      } else {
        const filtered = activeDetailFiles.filter(f => f.path.toLowerCase().includes(q));
        renderFilesList(filtered);
      }
    };
  }

  const btnCopyFiles = document.getElementById('btn-copy-files');
  if (btnCopyFiles) {
    btnCopyFiles.onclick = async () => {
      const text = activeDetailFiles.map(f => f.path).join('\n');
      const ok = await copyTextToClipboard(text);
      if (ok) {
        const orig = btnCopyFiles.textContent;
        btnCopyFiles.textContent = '✓ Copied!';
        showToast('File list copied to clipboard!', 'success');
        setTimeout(() => btnCopyFiles.textContent = orig, 1500);
      } else {
        showToast('Failed to copy file list', 'error');
      }
    };
  }

  openModal('modal-details');

  // If item had empty or missing files_json, fetch single record to populate
  if (!rawFiles || rawFiles.length === 0) {
    const loadingEl = document.getElementById('detail-files-loading');
    if (loadingEl) loadingEl.style.display = 'inline';
    try {
      const res = await fetch(`/api/v1/torrent?hash=${encodeURIComponent(item.info_hash)}`);
      if (res.ok) {
        const fullItem = await res.json();
        if (fullItem && fullItem.files_json) {
          const fetchedFiles = typeof fullItem.files_json === 'string' ? JSON.parse(fullItem.files_json) : fullItem.files_json;
          activeDetailFiles = normalizeFiles(fetchedFiles, item.name);
          renderFilesList(activeDetailFiles);
          updatePrimaryMediaBanner(activeDetailFiles);
        }
      }
    } catch (e) {
      console.error('Failed to load files:', e);
    } finally {
      if (loadingEl) loadingEl.style.display = 'none';
    }
  }
}

function normalizeFiles(files, defaultName) {
  if (!files || files.length === 0) {
    return [{ path: defaultName || 'Unknown file', size: 0 }];
  }
  return files.map(f => {
    if (typeof f === 'string') {
      return { path: f, size: 0 };
    } else if (f && typeof f === 'object') {
      return { path: f.path || f.name || defaultName, size: f.size || 0 };
    }
    return { path: String(f), size: 0 };
  });
}

function renderFilesList(files) {
  const container = document.getElementById('detail-files-list');
  const countEl = document.getElementById('detail-files-count');
  if (countEl) countEl.textContent = files.length.toLocaleString();
  if (!container) return;

  container.innerHTML = '';
  if (files.length === 0) {
    container.innerHTML = '<div style="color: var(--text-dim); padding: 12px; text-align: center; font-size: 0.85rem;">No files matched the filter</div>';
    return;
  }

  files.forEach(f => {
    const row = document.createElement('div');
    row.className = 'file-row';
    const icon = getFileIcon(f.path);
    const sizeBadge = f.size > 0 ? `<span class="file-size-badge">${formatBytes(f.size)}</span>` : '';
    
    row.innerHTML = `
      <div class="file-row-left">
        <span class="file-icon">${icon}</span>
        <span class="file-path" title="${escapeHtml(f.path)}">${escapeHtml(f.path)}</span>
      </div>
      ${sizeBadge}
    `;
    container.appendChild(row);
  });
}

function showDetails(index) {
  const item = currentTorrents[index];
  if (item) {
    openTorrentDetails(item);
  }
}

function showFiles(index) {
  const item = currentTorrents[index];
  if (item) {
    openTorrentDetails(item);
    setTimeout(() => {
      const filterInput = document.getElementById('detail-files-filter');
      if (filterInput) filterInput.focus();
    }, 150);
  }
}

async function checkUrlHash() {
  const hash = (window.location.hash || '').replace(/^[#/]+/, '').trim();
  if (!hash || hash.length < 32) {
    return;
  }

  try {
    const res = await fetch(`/api/v1/torrent?hash=${encodeURIComponent(hash)}`);
    if (res.ok) {
      const item = await res.json();
      if (item && item.info_hash) {
        openTorrentDetails(item);
      }
    }
  } catch (e) {
    console.error('Error fetching torrent by hash:', e);
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDate(dateStr) {
  if (!dateStr || dateStr.startsWith('0001-01-01')) return 'Recently';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return 'Recently';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatTimeAgo(dateInput) {
  if (!dateInput) return 'Never';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (!d || isNaN(d.getTime()) || d.getFullYear() <= 1970) return 'Never';
  const now = new Date();
  const diffSec = Math.floor((now - d) / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

function getHealthClass(seeders) {
  const s = parseInt(seeders, 10) || 0;
  if (s >= 3) return 'health-good';
  if (s >= 1) return 'health-low';
  return 'health-dead';
}

function getHealthLabel(seeders) {
  const s = parseInt(seeders, 10) || 0;
  if (s >= 3) return 'Healthy';
  if (s >= 1) return 'Low';
  return 'Dead';
}

async function triggerResolveMetadata(infoHash, btn) {
  if (!infoHash) return;
  const button = btn || document.querySelector(`button.btn-fetch-meta[data-hash="${infoHash}"]`);
  const origHtml = button ? button.innerHTML : '';
  if (button) {
    button.classList.add('loading');
    button.innerHTML = '⚡ Resolving...';
  }

  try {
    const res = await fetch(`/api/v1/torrent/resolve-metadata?hash=${encodeURIComponent(infoHash)}`, {
      method: 'POST'
    });
    const data = await res.json();
    if (res.ok && data.success) {
      // Find row in table and update size, files, tags dynamically
      const row = document.querySelector(`tr[data-hash="${infoHash}"]`);
      if (row) {
        const sizeCell = row.querySelector('.col-size');
        if (sizeCell && data.size > 0) {
          sizeCell.textContent = formatBytes(data.size);
        }
        const fileBtn = row.querySelector('.btn-files-badge');
        if (fileBtn && data.file_count) {
          fileBtn.innerHTML = `📁 ${data.file_count} ${data.file_count === 1 ? 'file' : 'files'}`;
        }
      }

      // Update currentTorrents cache item if present
      const item = currentTorrents.find(t => t.info_hash.toLowerCase() === infoHash.toLowerCase());
      if (item) {
        item.size = data.size;
        item.file_count = data.file_count;
        if (data.files) item.files_json = data.files;
        if (data.category) item.category = data.category;
        if (data.resolution) item.resolution = data.resolution;
        if (data.codec) item.codec = data.codec;
        if (data.quality) item.quality = data.quality;
        if (data.audio) item.audio = data.audio;
        if (data.hdr) item.hdr = data.hdr;
      }

      // Update detail modal if open for this hash
      const detailHashEl = document.getElementById('detail-hash');
      if (detailHashEl && detailHashEl.textContent.trim().toLowerCase() === infoHash.toLowerCase()) {
        const sEl = document.getElementById('detail-meta-size');
        if (sEl) {
          sEl.textContent = `💾 ${formatBytes(data.size)}`;
          sEl.classList.remove('meta-pill-fetch', 'loading');
          sEl.title = '';
          sEl.onclick = null;
        }
        const fCountEl = document.getElementById('detail-files-count');
        if (fCountEl) fCountEl.textContent = data.file_count || 1;

        const btnResolve = document.getElementById('btn-resolve-metadata');
        if (btnResolve) btnResolve.style.display = 'none';

        if (data.files) {
          let files = [];
          try {
            files = typeof data.files === 'string' ? JSON.parse(data.files) : data.files;
          } catch(e) {}
          activeDetailFiles = files;
          renderDetailFiles(files);
        }

        // Re-render tags row if tags resolved
        if (item) {
          openTorrentDetails(item);
        }
      }

      showToast(`Metadata resolved: ${formatBytes(data.size)} (${data.file_count || 1} files)`, 'success');
    } else {
      showToast(`Metadata notice: ${data.error || 'Swarm peers did not return info dict yet (queued in background)'}`, 'warning');
      if (button) {
        button.innerHTML = '⚡ Queued';
        setTimeout(() => {
          if (button && button.innerHTML === '⚡ Queued') {
            button.innerHTML = origHtml || '⚡ Fetch Size';
          }
        }, 5000);
      }
    }
  } catch (err) {
    showToast(`Metadata resolution request failed: ${err.message}`, 'error');
    if (button) {
      button.innerHTML = origHtml || '⚡ Fetch Size';
    }
  } finally {
    if (button) {
      button.classList.remove('loading');
    }
  }
}

async function triggerScrape(infoHash, btn) {
  if (!infoHash) return;
  const button = btn || document.getElementById(`scrape-btn-${infoHash}`);
  if (button) {
    button.classList.add('spinning');
  }

  try {
    const res = await fetch(`/api/v1/torrent/scrape?hash=${encodeURIComponent(infoHash)}`, {
      method: 'POST'
    });
    const data = await res.json();
    if (res.ok && data.success) {
      // Find row in table and update peer counts and health badge dynamically
      const row = document.querySelector(`tr[data-hash="${infoHash}"]`);
      if (row) {
        const seedersBadge = row.querySelector('.seeders-badge');
        if (seedersBadge) {
          seedersBadge.textContent = `▲ ${data.seeders || 0}`;
          seedersBadge.title = `${data.seeders || 0} Seeders`;
          if ((data.seeders || 0) === 0) {
            seedersBadge.classList.add('zero');
          } else {
            seedersBadge.classList.remove('zero');
          }
        }
        const leechersBadge = row.querySelector('.leechers-badge');
        if (leechersBadge) {
          leechersBadge.textContent = `▼ ${data.leechers || 0}`;
          leechersBadge.title = `${data.leechers || 0} Leechers`;
          if ((data.leechers || 0) === 0) {
            leechersBadge.classList.add('zero');
          } else {
            leechersBadge.classList.remove('zero');
          }
        }
        const healthBadge = row.querySelector('.health-badge');
        if (healthBadge) {
          healthBadge.className = 'health-badge ' + getHealthClass(data.seeders);
          healthBadge.textContent = getHealthLabel(data.seeders);
        }
        const scrapeTip = row.querySelector('.scrape-meta-tip');
        if (scrapeTip) {
          scrapeTip.textContent = `Scraped just now`;
        }

        // Dynamically update size and file count if resolved from swarm metadata
        if (data.size > 0) {
          const sizeCell = row.querySelector('.col-size') || row.cells[2];
          if (sizeCell) {
            sizeCell.textContent = formatBytes(data.size);
          }
          const fileBtn = row.querySelector('.btn-files-badge');
          if (fileBtn && data.file_count) {
            fileBtn.innerHTML = `📁 ${data.file_count} ${data.file_count === 1 ? 'file' : 'files'}`;
          }
        }
      }

      // Also update detail modal if open for this hash
      const detailHashEl = document.getElementById('detail-hash');
      if (detailHashEl && detailHashEl.textContent.trim().toLowerCase() === infoHash.toLowerCase()) {
        const sEl = document.getElementById('detail-meta-seeders');
        if (sEl) sEl.textContent = `▲ ${data.seeders || 0} Seeders`;
        const lEl = document.getElementById('detail-meta-leechers');
        if (lEl) lEl.textContent = `▼ ${data.leechers || 0} Leechers`;
        const scEl = document.getElementById('detail-meta-scraped');
        if (scEl) scEl.textContent = `🔄 Scraped just now`;
      }

      const sizeNote = data.size > 0 ? ` (Size: ${formatBytes(data.size)})` : '';
      showToast(`Live swarm updated: ${data.seeders} seeders, ${data.leechers} leechers${sizeNote}`, 'success');
    } else {
      showToast(`Scrape notice: ${data.error || 'Trackers unresponsive'}`, 'warning');
    }
  } catch (err) {
    showToast(`Scrape request failed: ${err.message}`, 'error');
  } finally {
    if (button) {
      button.classList.remove('spinning');
    }
  }
}

// --- Live Multi-Torrent UDP Batch Scraper & Auto-Refresh ---

let activeSwarmBatchTimer = null;
let isRefreshingPageSwarm = false;

function applyBatchScrapeResults(resultsMap) {
  if (!resultsMap) return;
  for (const [hash, data] of Object.entries(resultsMap)) {
    if (!data) continue;
    // Update cached item if present
    const item = currentTorrents.find(t => t.info_hash.toLowerCase() === hash.toLowerCase());
    if (item && data.success) {
      item.seeders = data.seeders;
      item.leechers = data.leechers;
      item.last_scraped = data.last_scraped;
    }

    // Update row in DOM
    const row = document.querySelector(`tr[data-hash="${hash}"]`);
    if (row && data.success) {
      const seedersBadge = row.querySelector('.seeders-badge');
      if (seedersBadge) {
        seedersBadge.textContent = `▲ ${data.seeders || 0}`;
        seedersBadge.title = `${data.seeders || 0} Seeders`;
        if ((data.seeders || 0) === 0) {
          seedersBadge.classList.add('zero');
        } else {
          seedersBadge.classList.remove('zero');
        }
      }
      const leechersBadge = row.querySelector('.leechers-badge');
      if (leechersBadge) {
        leechersBadge.textContent = `▼ ${data.leechers || 0}`;
        leechersBadge.title = `${data.leechers || 0} Leechers`;
        if ((data.leechers || 0) === 0) {
          leechersBadge.classList.add('zero');
        } else {
          leechersBadge.classList.remove('zero');
        }
      }
      const healthBadge = row.querySelector('.health-badge');
      if (healthBadge) {
        healthBadge.className = 'health-badge ' + getHealthClass(data.seeders);
        healthBadge.textContent = getHealthLabel(data.seeders);
      }
      const scrapeTip = row.querySelector('.scrape-meta-tip');
      if (scrapeTip) {
        scrapeTip.textContent = 'Scraped just now';
      }
    }

    // Update detail modal if open for this hash
    const detailHashEl = document.getElementById('detail-hash');
    if (detailHashEl && detailHashEl.textContent.trim().toLowerCase() === hash.toLowerCase() && data.success) {
      const sEl = document.getElementById('detail-meta-seeders');
      if (sEl) sEl.textContent = `▲ ${data.seeders || 0} Seeders`;
      const lEl = document.getElementById('detail-meta-leechers');
      if (lEl) lEl.textContent = `▼ ${data.leechers || 0} Leechers`;
      const scEl = document.getElementById('detail-meta-scraped');
      if (scEl) scEl.textContent = `🔄 Scraped just now`;
    }
  }
}

async function scrapeBatchHashes(hashes) {
  if (!hashes || hashes.length === 0) return null;
  try {
    const res = await fetch('/api/v1/torrent/scrape-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hashes: hashes })
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.success && data.results) {
      applyBatchScrapeResults(data.results);
      return data;
    }
  } catch (err) {
    console.debug('Batch scrape error:', err);
  }
  return null;
}

function scheduleBackgroundSwarmRefresh(items) {
  if (activeSwarmBatchTimer) {
    clearTimeout(activeSwarmBatchTimer);
    activeSwarmBatchTimer = null;
  }
  if (!items || items.length === 0) return;

  // Stale threshold: 1 hour (3600000 ms)
  const oneHourAgo = Date.now() - 3600000;
  const staleHashes = items
    .filter(it => !it.last_scraped || new Date(it.last_scraped).getTime() < oneHourAgo)
    .map(it => it.info_hash);

  if (staleHashes.length === 0) return;

  // Staggered batching: 35 hashes per chunk, 3s throttle between chunks
  const chunkSize = 35;
  const chunks = [];
  for (let i = 0; i < staleHashes.length; i += chunkSize) {
    chunks.push(staleHashes.slice(i, i + chunkSize));
  }

  // Launch background staggered sequence
  activeSwarmBatchTimer = setTimeout(async () => {
    for (let i = 0; i < chunks.length; i++) {
      await scrapeBatchHashes(chunks[i]);
      if (i < chunks.length - 1) {
        await new Promise(r => setTimeout(r, 3000));
      }
    }
  }, 1000);
}

async function triggerPageSwarmScrape() {
  if (isRefreshingPageSwarm) return;
  const btn = document.getElementById('btn-refresh-page-swarm');
  const icon = btn ? btn.querySelector('.btn-refresh-icon') : null;

  const hashes = currentTorrents.map(t => t.info_hash).filter(Boolean);
  if (hashes.length === 0) {
    showToast('No torrents on page to refresh', 'warning');
    return;
  }

  isRefreshingPageSwarm = true;
  if (btn) btn.disabled = true;
  if (icon) icon.classList.add('spinning');

  try {
    const chunkSize = 35;
    let totalUpdated = 0;
    for (let i = 0; i < hashes.length; i += chunkSize) {
      const chunk = hashes.slice(i, i + chunkSize);
      const res = await scrapeBatchHashes(chunk);
      if (res && res.success_count) {
        totalUpdated += res.success_count;
      }
      if (i + chunkSize < hashes.length) {
        await new Promise(r => setTimeout(r, 1000));
      }
    }
    showToast(`Refreshed page swarm: ${totalUpdated} torrents updated from live trackers`, 'success');
  } catch (err) {
    showToast(`Swarm refresh failed: ${err.message}`, 'error');
  } finally {
    isRefreshingPageSwarm = false;
    if (btn) btn.disabled = false;
    if (icon) icon.classList.remove('spinning');
  }
}

async function loadScraperStats() {
  try {
    const res = await fetch('/api/v1/scraper/status');
    if (!res.ok) return;
    const s = await res.json();
    const totalEl = document.getElementById('scraper-stat-total');
    if (totalEl) totalEl.textContent = (s.total_scraped || 0).toLocaleString();
    const succEl = document.getElementById('scraper-stat-success');
    if (succEl) succEl.textContent = (s.successful || 0).toLocaleString();
    const trkEl = document.getElementById('scraper-stat-trackers');
    if (trkEl) trkEl.textContent = (s.active_trackers || 0);
    const lastEl = document.getElementById('scraper-stat-last');
    if (lastEl) {
      if (s.last_scrape_time && !s.last_scrape_time.startsWith('0001')) {
        lastEl.textContent = formatTimeAgo(new Date(s.last_scrape_time));
      } else {
        lastEl.textContent = 'Never';
      }
    }
    const badge = document.getElementById('scraper-live-status-badge');
    if (badge) {
      badge.textContent = s.running ? 'Active' : 'Disabled';
      badge.style.background = s.running ? 'rgba(34, 197, 94, 0.2)' : 'rgba(148, 163, 184, 0.2)';
      badge.style.color = s.running ? '#4ade80' : '#94a3b8';
    }
  } catch (err) {
    console.error('Scraper stats error:', err);
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, function(m) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m];
  });
}


let pendingDeleteTorrentHash = null;
let pendingDeleteTorrentName = null;

function deleteTorrentPrompt(hash, name) {
  pendingDeleteTorrentHash = hash;
  pendingDeleteTorrentName = name;
  const titleEl = document.getElementById('confirm-delete-torrent-title');
  const hashEl = document.getElementById('confirm-delete-torrent-hash');
  if (titleEl) titleEl.textContent = name || 'Untitled Torrent';
  if (hashEl) hashEl.textContent = hash;

  const modal = document.getElementById('modal-confirm-delete-torrent');
  if (modal) {
    openModal('modal-confirm-delete-torrent');
  } else {
    executeDeleteTorrent(hash);
  }
}

async function executeDeleteTorrent(hash) {
  try {
    const res = await fetch(`/api/v1/torrent?hash=${encodeURIComponent(hash)}`, { method: 'DELETE' });
    if (res.ok) {
      closeModal('modal-details');
      performSearch(undefined, false);
      loadStats();
      showToast('Torrent permanently deleted from database', 'success');
    } else {
      const err = await res.text();
      showToast('Failed to delete torrent: ' + err, 'error');
    }
  } catch (e) {
    showToast('Error deleting torrent: ' + e.message, 'error');
  }
}

async function triggerMemoryShrink() {
  const ramEl = document.getElementById('stat-ram-usage');
  const origText = ramEl ? ramEl.textContent : '';
  if (ramEl) ramEl.textContent = 'Freeing...';

  try {
    const res = await fetch('/api/v1/memory/shrink', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      loadStats();
      updateJanitorStats(data.memory);
    }
  } catch (e) {
    console.error('Memory shrink failed:', e);
    if (ramEl) ramEl.textContent = origText;
  }
}

function updateJanitorStats(mem) {
  if (!mem) return;
  const rssEl = document.getElementById('janitor-rss');
  const heapEl = document.getElementById('janitor-heap');
  const sysEl = document.getElementById('janitor-sys');
  const goroutinesEl = document.getElementById('janitor-goroutines');

  if (rssEl) rssEl.textContent = formatBytes(mem.rss_bytes || mem.alloc_bytes);
  if (heapEl) heapEl.textContent = formatBytes(mem.heap_inuse_bytes || mem.alloc_bytes);
  if (sysEl) sysEl.textContent = formatBytes(mem.sys_bytes);
  if (goroutinesEl) goroutinesEl.textContent = String(mem.num_goroutine);
}

async function updatePrunePreview() {
  const days = document.getElementById('prune-days-select')?.value || 14;
  const countEl = document.getElementById('prune-preview-count');
  if (countEl) countEl.textContent = 'Calculating...';

  try {
    const res = await fetch(`/api/v1/torrents/dead-count?days=${days}&max_seeders=0`);
    if (res.ok) {
      const data = await res.json();
      if (countEl) countEl.textContent = `${data.count.toLocaleString()} dead torrent${data.count === 1 ? '' : 's'}`;
    }
  } catch (e) {
    if (countEl) countEl.textContent = 'Error';
  }
}

async function updateFilterPreview() {
  const badge = document.getElementById('filter-unmatched-badge');
  if (!badge) return;

  const enabled = document.getElementById('cfg-filter-enabled')?.checked || false;
  const mode = document.getElementById('cfg-filter-category-mode')?.value || 'allowlist';
  const cats = [];
  document.querySelectorAll('.filter-cat-check:checked').forEach(cb => cats.push(cb.value));
  const rawKw = document.getElementById('cfg-filter-keywords')?.value || '';
  const kws = rawKw.split(',').map(s => s.trim()).filter(s => s.length > 0);

  const params = new URLSearchParams({
    enabled: enabled.toString(),
    category_mode: mode,
    categories: cats.join(','),
    keywords: kws.join(',')
  });

  try {
    const res = await fetch(`/api/v1/torrents/filter-preview?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      badge.textContent = `${data.violations.toLocaleString()} to purge`;
      if (data.violations > 0) {
        badge.style.background = 'rgba(239, 68, 68, 0.25)';
        badge.style.color = '#f87171';
      } else {
        badge.style.background = 'rgba(16, 185, 129, 0.2)';
        badge.style.color = '#34d399';
      }
    }
  } catch (e) {
    console.error('Filter preview error:', e);
  }
}

async function handleExecuteFilterPurge() {
  const btn = document.getElementById('btn-execute-filter-purge');
  const msg = document.getElementById('filter-purge-msg');
  const enabled = document.getElementById('cfg-filter-enabled')?.checked || false;
  const mode = document.getElementById('cfg-filter-category-mode')?.value || 'allowlist';
  const cats = [];
  document.querySelectorAll('.filter-cat-check:checked').forEach(cb => cats.push(cb.value));
  const rawKw = document.getElementById('cfg-filter-keywords')?.value || '';
  const kws = rawKw.split(',').map(s => s.trim()).filter(s => s.length > 0);

  if (btn) {
    btn.disabled = true;
    btn.dataset.origText = btn.textContent;
    btn.textContent = '⏳ Purging Unmatched...';
  }
  if (msg) {
    msg.style.display = 'block';
    msg.style.background = 'rgba(6, 182, 212, 0.15)';
    msg.style.color = 'var(--accent-cyan)';
    msg.textContent = 'Purging non-matching torrents and cleaning SQLite FTS index...';
  }

  try {
    const res = await fetch('/api/v1/torrents/filter-purge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filter_enabled: enabled,
        filter_category_mode: mode,
        filter_categories: cats,
        filter_keywords: kws
      })
    });
    const data = await res.json();
    if (res.ok) {
      if (msg) {
        msg.style.background = 'rgba(16, 185, 129, 0.15)';
        msg.style.color = '#34d399';
        msg.textContent = `✓ Successfully removed ${data.deleted.toLocaleString()} non-matching torrent${data.deleted === 1 ? '' : 's'}!`;
      }
      updateFilterPreview();
      performSearch(undefined, false);
      loadStats();
    } else {
      throw new Error(data.error || 'Failed to purge');
    }
  } catch (e) {
    if (msg) {
      msg.style.background = 'rgba(239, 68, 68, 0.15)';
      msg.style.color = '#f87171';
      msg.textContent = 'Error: ' + e.message;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = btn.dataset.origText || '🗑️ Purge Unmatched Now';
    }
  }
}

async function loadFeedsList() {
  const container = document.getElementById('feeds-list-container');
  if (!container) return;

  try {
    const res = await fetch('/api/v1/feeds');
    if (!res.ok) return;
    const feeds = await res.json();

    if (feeds.length === 0) {
      container.innerHTML = `<div style="color: var(--text-dim); font-size: 0.85rem; padding: 12px; text-align: center;">No external feeds configured. Add one below!</div>`;
      return;
    }

    container.innerHTML = feeds.map(f => {
      const statusColor = f.enabled ? '#34d399' : '#94a3b8';
      const statusText = f.enabled ? 'Enabled' : 'Disabled';
      const syncInfo = f.last_sync && !f.last_sync.startsWith('0001') ? `Last: ${formatDate(f.last_sync)} (${f.last_count} added)` : 'Never synced';
      const errBadge = f.last_error ? `<span style="color: #f87171; font-size: 0.75rem;" title="${escapeHtml(f.last_error)}">⚠️ Error</span>` : '';

      return `
        <div class="feed-item-card">
          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-weight: 600; font-size: 0.9rem;">${escapeHtml(f.name)}</span>
              <span class="badge" style="font-size: 0.7rem; color: ${statusColor}; border-color: ${statusColor};">${statusText}</span>
              <span class="badge" style="font-size: 0.7rem; color: var(--accent-cyan);">${escapeHtml(f.type.toUpperCase())}</span>
              ${errBadge}
            </div>
            <div style="font-size: 0.75rem; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px;">
              ${escapeHtml(f.url)} · ${syncInfo}
            </div>
          </div>
          <div style="display: flex; gap: 6px; align-items: center;">
            <button type="button" class="btn btn-secondary btn-feed-sync" style="padding: 4px 10px; font-size: 0.8rem;" data-id="${escapeHtml(f.id)}" title="Sync this feed now">🔄</button>
            <button type="button" class="btn btn-secondary btn-feed-toggle" style="padding: 4px 10px; font-size: 0.8rem;" data-id="${escapeHtml(f.id)}" data-enabled="${!f.enabled}" title="${f.enabled ? 'Disable' : 'Enable'} feed">${f.enabled ? '⏸️' : '▶️'}</button>
            <button type="button" class="btn btn-secondary btn-feed-delete" style="padding: 4px 10px; font-size: 0.8rem; color: #f87171;" data-id="${escapeHtml(f.id)}" data-name="${escapeHtml(f.name)}" title="Delete feed">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    container.querySelectorAll('.btn-feed-sync').forEach(b => {
      b.onclick = () => syncSingleFeed(b.dataset.id);
    });
    container.querySelectorAll('.btn-feed-toggle').forEach(b => {
      b.onclick = () => toggleFeed(b.dataset.id, b.dataset.enabled === 'true');
    });
    container.querySelectorAll('.btn-feed-delete').forEach(b => {
      b.onclick = (e) => {
        e.stopPropagation();
        deleteFeed(b.dataset.id, b.dataset.name, b);
      };
    });
  } catch (e) {
    container.innerHTML = `<div style="color: #f87171; font-size: 0.85rem; padding: 10px;">Failed to load feeds: ${e.message}</div>`;
  }
}

async function syncSingleFeed(id) {
  try {
    const res = await fetch(`/api/v1/feeds/sync?id=${encodeURIComponent(id)}`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      showToast(`Sync finished! Added ${data.added} new torrents.`, 'success');
      loadFeedsList();
      performSearch(undefined, false);
      loadStats();
    } else {
      showToast('Sync failed: ' + (data.error || 'Unknown error'), 'error');
    }
  } catch (e) {
    showToast('Sync error: ' + e.message, 'error');
  }
}

async function toggleFeed(id, enabled) {
  try {
    const res = await fetch('/api/v1/feeds');
    const feeds = await res.json();
    const feed = feeds.find(f => f.id === id);
    if (!feed) return;
    feed.enabled = enabled;
    await fetch('/api/v1/feeds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(feed)
    });
    showToast(enabled ? 'Feed enabled' : 'Feed paused', 'info');
    loadFeedsList();
  } catch (e) {
    console.error('Toggle error:', e);
  }
}

let pendingDeleteFeedId = null;
let pendingDeleteFeedName = null;

async function executeDeleteFeed(id, name) {
  try {
    let res = await fetch(`/api/v1/feeds?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!res.ok) {
      res = await fetch(`/api/v1/feeds/delete?id=${encodeURIComponent(id)}`, { method: 'POST' });
    }
    if (res.ok) {
      showToast(`Feed "${name || id}" deleted successfully`, 'success');
    } else {
      const err = await res.text();
      showToast(`Delete failed: ${err}`, 'error');
    }
  } catch (e) {
    showToast('Delete error: ' + e.message, 'error');
  } finally {
    loadFeedsList();
  }
}

function deleteFeed(id, name) {
  pendingDeleteFeedId = id;
  pendingDeleteFeedName = name;
  const nameEl = document.getElementById('confirm-delete-feed-name');
  if (nameEl) {
    nameEl.textContent = `Are you sure you want to remove "${name || id}"? This will stop syncing from this source.`;
  }
  const modal = document.getElementById('modal-confirm-delete-feed');
  if (modal) {
    openModal('modal-confirm-delete-feed');
  } else {
    executeDeleteFeed(id, name);
  }
}

document.getElementById('btn-cancel-delete-feed')?.addEventListener('click', () => {
  closeModal('modal-confirm-delete-feed');
  pendingDeleteFeedId = null;
  pendingDeleteFeedName = null;
});

document.getElementById('btn-confirm-delete-feed')?.addEventListener('click', async () => {
  const id = pendingDeleteFeedId;
  const name = pendingDeleteFeedName;
  if (!id) return;

  const btn = document.getElementById('btn-confirm-delete-feed');
  if (btn) btn.textContent = 'Deleting...';

  try {
    await executeDeleteFeed(id, name);
  } finally {
    if (btn) btn.textContent = 'Delete Feed';
    closeModal('modal-confirm-delete-feed');
    pendingDeleteFeedId = null;
    pendingDeleteFeedName = null;
  }
});

window.syncSingleFeed = syncSingleFeed;
window.toggleFeed = toggleFeed;
window.deleteFeed = deleteFeed;
window.loadFeedsList = loadFeedsList;
window.deleteTorrentPrompt = deleteTorrentPrompt;


// --- Quick Send to Download Client System ---

let availableDownloadClients = [];
let pendingSendTorrent = null;

async function loadAvailableDownloadClients() {
  try {
    const res = await fetch('/api/v1/clients');
    if (!res.ok) return;
    const clients = await res.json();
    availableDownloadClients = (clients || []).filter(c => c.enabled);
  } catch (err) {
    console.debug('Error loading download clients:', err);
  }
}

function openQuickSendModal(item) {
  if (!item) return;
  pendingSendTorrent = item;

  const modal = document.getElementById('modal-quick-send');
  if (!modal) return;

  document.getElementById('quick-send-title').textContent = item.name;
  document.getElementById('quick-send-hash').textContent = item.info_hash;

  const clientSelect = document.getElementById('quick-send-client-select');
  clientSelect.innerHTML = '';

  if (availableDownloadClients.length === 0) {
    clientSelect.innerHTML = '<option value="">No enabled clients configured (configure in Settings)</option>';
  } else {
    availableDownloadClients.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = `${c.name} (${c.type.toUpperCase()})${c.is_default ? ' - [DEFAULT]' : ''}`;
      if (c.is_default) {
        opt.selected = true;
      }
      clientSelect.appendChild(opt);
    });
  }

  // Pre-populate category & save path based on chosen client
  const defaultClient = availableDownloadClients.find(c => c.is_default) || availableDownloadClients[0];
  const catInput = document.getElementById('quick-send-category');
  if (catInput) {
    catInput.value = item.category || (defaultClient ? defaultClient.category : '') || '';
  }

  const savePathInput = document.getElementById('quick-send-savepath');
  if (savePathInput) {
    savePathInput.value = (defaultClient ? defaultClient.save_path : '') || '';
  }

  const pausedCheck = document.getElementById('quick-send-paused');
  if (pausedCheck) {
    pausedCheck.checked = defaultClient ? !defaultClient.auto_start : false;
  }

  clientSelect.onchange = () => {
    const chosen = availableDownloadClients.find(c => c.id === clientSelect.value);
    if (chosen) {
      if (chosen.category && !catInput.value) catInput.value = chosen.category;
      if (chosen.save_path) savePathInput.value = chosen.save_path;
      if (pausedCheck) pausedCheck.checked = !chosen.auto_start;
    }
  };

  modal.classList.add('active');
}

function initQuickSendModal() {
  const form = document.getElementById('quick-send-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pendingSendTorrent) return;

      const clientSelect = document.getElementById('quick-send-client-select');
      const clientId = clientSelect ? clientSelect.value : '';
      if (!clientId) {
        showToast('Please configure a download client in Settings first', 'warning');
        return;
      }

      const category = document.getElementById('quick-send-category')?.value.trim() || '';
      const savePath = document.getElementById('quick-send-savepath')?.value.trim() || '';
      const paused = !!document.getElementById('quick-send-paused')?.checked;

      const submitBtn = document.getElementById('btn-submit-quick-send');
      const origText = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '🚀 Sending...';
      }

      try {
        const payload = {
          client_id: clientId,
          hash: pendingSendTorrent.info_hash,
          magnet: pendingSendTorrent.magnet_uri || '',
          name: pendingSendTorrent.name,
          category: category,
          save_path: savePath,
          paused: paused
        };

        const res = await fetch('/api/v1/client/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (res.ok && data.success) {
          showToast(data.message || 'Torrent sent to client successfully!', 'success');
          document.getElementById('modal-quick-send')?.classList.remove('active');
        } else {
          showToast('Failed to send: ' + (data.error || 'Server error'), 'error');
        }
      } catch (err) {
        showToast('Send error: ' + err.message, 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      }
    });
  }

  // Load clients on startup
  loadAvailableDownloadClients();
}

// ============================================================================
// Application Logs & Crash Diagnostics Viewer
// ============================================================================

let allLogEntries = [];
let logPollTimer = null;

async function checkCrashStatus() {
  try {
    const res = await fetch('/api/v1/logs');
    if (!res.ok) return;
    const data = await res.json();
    if (data.previous_crash_detected) {
      const banner = document.getElementById('crash-alert-banner');
      const filenameEl = document.getElementById('crash-alert-filename');
      const modalCrashBtn = document.getElementById('btn-download-crash-modal');
      if (filenameEl) filenameEl.textContent = data.latest_crash_file || 'crash-*.log';
      if (banner) banner.style.display = 'flex';
      if (modalCrashBtn) modalCrashBtn.style.display = 'inline-block';
    }
  } catch (err) {
    console.debug('Failed to check crash status:', err);
  }
}

async function fetchLogs() {
  try {
    const res = await fetch('/api/v1/logs');
    if (!res.ok) return;
    const data = await res.json();

    const badge = document.getElementById('logs-level-badge');
    if (badge) badge.textContent = data.level || 'INFO';

    const fileEl = document.getElementById('log-file-path-display');
    if (fileEl) fileEl.textContent = data.log_file_path || 'omnidex.log';

    if (data.previous_crash_detected) {
      const modalCrashBtn = document.getElementById('btn-download-crash-modal');
      if (modalCrashBtn) modalCrashBtn.style.display = 'inline-block';
    }

    allLogEntries = data.entries || [];
    renderLogs();
  } catch (err) {
    console.error('Failed to fetch logs:', err);
  }
}

function renderLogs() {
  const terminal = document.getElementById('log-terminal');
  const countEl = document.getElementById('log-count');
  const levelFilter = document.getElementById('log-filter-level')?.value || 'ALL';
  const query = (document.getElementById('log-search-input')?.value || '').toLowerCase();
  const autoscroll = document.getElementById('log-autoscroll')?.checked ?? true;

  if (!terminal) return;

  const filtered = allLogEntries.filter(entry => {
    if (levelFilter !== 'ALL' && entry.level !== levelFilter) return false;
    if (query && !entry.message.toLowerCase().includes(query)) return false;
    return true;
  });

  if (countEl) countEl.textContent = filtered.length;

  if (filtered.length === 0) {
    terminal.innerHTML = '<div style="color: #8b949e; text-align: center; padding: 20px;">No matching log entries found.</div>';
    return;
  }

  const levelColors = {
    'ERROR': '#f85149',
    'WARN': '#d29922',
    'DEBUG': '#a371f7',
    'INFO': '#58a6ff'
  };

  const linesHtml = filtered.map(e => {
    const timeStr = new Date(e.timestamp).toLocaleTimeString();
    const color = levelColors[e.level] || '#8b949e';
    const escaped = escapeHtml(e.message);
    return `<div style="margin-bottom: 2px;"><span style="color: #6e7681;">${timeStr}</span> <span style="color: ${color}; font-weight: 600;">[${e.level}]</span> <span>${escaped}</span></div>`;
  }).join('');

  terminal.innerHTML = linesHtml;

  if (autoscroll) {
    terminal.scrollTop = terminal.scrollHeight;
  }
}

function startLogPolling() {
  if (logPollTimer) clearInterval(logPollTimer);
  logPollTimer = setInterval(() => {
    const modal = document.getElementById('modal-logs');
    if (modal && modal.classList.contains('active')) {
      fetchLogs();
    } else {
      clearInterval(logPollTimer);
      logPollTimer = null;
    }
  }, 2500);
}

function initLogViewer() {
  document.getElementById('log-filter-level')?.addEventListener('change', () => renderLogs());
  document.getElementById('log-search-input')?.addEventListener('input', () => renderLogs());
  document.getElementById('btn-refresh-logs')?.addEventListener('click', () => fetchLogs());
  document.getElementById('btn-clear-logs')?.addEventListener('click', async () => {
    try {
      await fetch('/api/v1/logs/clear', { method: 'POST' });
      allLogEntries = [];
      renderLogs();
      if (typeof showToast === 'function') {
        showToast('Log buffer cleared', 'success');
      }
    } catch (err) {
      if (typeof showToast === 'function') {
        showToast('Failed to clear logs: ' + err.message, 'error');
      }
    }
  });
}

function updatePrimaryMediaBanner(files) {
  const banner = document.getElementById('primary-media-banner');
  const iconEl = document.getElementById('primary-media-icon');
  const nameEl = document.getElementById('primary-media-name');
  const sizeEl = document.getElementById('primary-media-size');
  if (!banner) return;

  if (!files || files.length === 0) {
    banner.style.display = 'none';
    return;
  }

  const mediaExts = ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'iso', 'mp3', 'flac', 'm4v', 'ts'];
  let candidate = null;
  let maxCandidateSize = -1;

  for (const f of files) {
    if (!f.path) continue;
    const lower = f.path.toLowerCase();
    const ext = lower.split('.').pop();
    if (!mediaExts.includes(ext)) continue;
    const isSample = /[\/\\_.-](sample|trailer|bonus|preview)[\/\\_.-]/i.test(lower) || /sample\.\w+$/i.test(lower);
    const size = f.size || 0;
    if (!candidate || (!isSample && (size > maxCandidateSize || candidate.isSample))) {
      candidate = { ...f, isSample };
      maxCandidateSize = size;
    }
  }

  if (candidate && maxCandidateSize > 0) {
    banner.style.display = 'flex';
    const filename = candidate.path.split(/[/\\]/).pop();
    if (iconEl) iconEl.textContent = getFileIcon(candidate.path);
    if (nameEl) {
      nameEl.textContent = filename;
      nameEl.title = candidate.path;
    }
    if (sizeEl) sizeEl.textContent = formatBytes(candidate.size);
  } else {
    banner.style.display = 'none';
  }
}

function initViewModeSwitcher() {
  const btnTable = document.getElementById('btn-view-table');
  const btnCards = document.getElementById('btn-view-cards');

  if (btnTable) {
    btnTable.addEventListener('click', () => setViewMode('table'));
  }
  if (btnCards) {
    btnCards.addEventListener('click', () => setViewMode('cards'));
  }

  setViewMode(currentViewMode);
}

function setViewMode(mode) {
  currentViewMode = mode;
  localStorage.setItem('view_mode', mode);

  const btnTable = document.getElementById('btn-view-table');
  const btnCards = document.getElementById('btn-view-cards');
  if (btnTable) btnTable.classList.toggle('active', mode === 'table');
  if (btnCards) btnCards.classList.toggle('active', mode === 'cards');

  const tableWrap = document.getElementById('torrent-table-wrap');
  const cardsWrap = document.getElementById('torrents-cards');
  const emptyState = document.getElementById('empty-state');

  if (emptyState && emptyState.style.display !== 'none') {
    if (tableWrap) tableWrap.style.display = 'none';
    if (cardsWrap) cardsWrap.style.display = 'none';
    return;
  }

  if (mode === 'cards') {
    if (tableWrap) tableWrap.style.display = 'none';
    if (cardsWrap) {
      cardsWrap.style.display = 'grid';
      if (cardsWrap.children.length === 0 && currentTorrents.length > 0) {
        renderCards(currentTorrents);
      }
    }
  } else {
    if (cardsWrap) cardsWrap.style.display = 'none';
    if (tableWrap) {
      tableWrap.style.display = 'block';
      if (currentTorrents.length > 0 && document.getElementById('torrents-tbody')?.children.length === 0) {
        renderTable(currentTorrents);
      }
    }
  }
  updateFocusRing();
}

function initKeyboardNavigation() {
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
    const activeModal = document.querySelector('.modal-overlay.active');
    const drawerOpen = document.getElementById('filter-drawer-overlay')?.classList.contains('active');

    if (e.key === 'Escape') {
      if (activeModal) {
        e.preventDefault();
        activeModal.classList.remove('active');
        return;
      }
      if (drawerOpen) {
        e.preventDefault();
        document.getElementById('filter-drawer-overlay')?.classList.remove('active');
        return;
      }
      if (isInput) {
        e.preventDefault();
        document.activeElement.blur();
        return;
      }
      if (focusedIndex >= 0) {
        focusedIndex = -1;
        updateFocusRing();
        return;
      }
      return;
    }

    if (isInput || activeModal || drawerOpen) {
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      const searchInput = document.getElementById('search-input');
      if (searchInput) {
        searchInput.focus();
        searchInput.select();
      }
      return;
    }

    if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentTorrents.length === 0) return;
      focusedIndex = Math.min(focusedIndex + 1, currentTorrents.length - 1);
      updateFocusRing();
      return;
    }

    if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentTorrents.length === 0) return;
      focusedIndex = Math.max(focusedIndex - 1, 0);
      updateFocusRing();
      return;
    }

    if (e.key === 'Enter') {
      if (focusedIndex >= 0 && focusedIndex < currentTorrents.length) {
        e.preventDefault();
        showDetails(focusedIndex);
      }
      return;
    }

    if (e.key === 'm') {
      if (focusedIndex >= 0 && focusedIndex < currentTorrents.length) {
        e.preventDefault();
        const it = currentTorrents[focusedIndex];
        const magnet = it.magnet_uri || `magnet:?xt=urn:btih:${it.info_hash}&dn=${encodeURIComponent(it.name)}`;
        copyTextToClipboard(magnet).then((ok) => {
          if (ok) {
            showToast(`Magnet copied for "${it.name.slice(0, 30)}..."`, 'success');
          } else {
            showToast('Failed to copy magnet link', 'error');
          }
        });
      }
      return;
    }

    if (e.key === 'q') {
      if (focusedIndex >= 0 && focusedIndex < currentTorrents.length) {
        e.preventDefault();
        openQuickSendModal(currentTorrents[focusedIndex]);
      }
      return;
    }

    if (e.key === 'r') {
      if (focusedIndex >= 0 && focusedIndex < currentTorrents.length) {
        e.preventDefault();
        const it = currentTorrents[focusedIndex];
        triggerScrape(it.info_hash);
      }
      return;
    }

    if (e.key === 'v') {
      e.preventDefault();
      setViewMode(currentViewMode === 'table' ? 'cards' : 'table');
      return;
    }

    if (e.key === 's') {
      e.preventDefault();
      const btnToggle = document.getElementById('btn-toggle-stats');
      if (btnToggle) btnToggle.click();
      return;
    }

    if (e.key === '?') {
      e.preventDefault();
      openModal('modal-shortcuts');
      return;
    }
  });
}

function updateFocusRing() {
  document.querySelectorAll('.focused-item').forEach(el => el.classList.remove('focused-item'));
  if (focusedIndex < 0 || focusedIndex >= currentTorrents.length) return;

  const item = currentTorrents[focusedIndex];
  if (!item) return;

  let target = null;
  if (currentViewMode === 'cards') {
    target = document.querySelector(`.torrent-card[data-index="${focusedIndex}"]`);
  } else {
    target = document.querySelector(`.torrent-row[data-hash="${item.info_hash}"]`);
  }

  if (target) {
    target.classList.add('focused-item');
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function initMobileFilterDrawer() {
  const overlay = document.getElementById('filter-drawer-overlay');
  const btnOpen = document.getElementById('btn-open-filter-drawer');
  const btnClose = document.getElementById('btn-close-filter-drawer');
  const btnApply = document.getElementById('btn-drawer-apply');
  const btnReset = document.getElementById('btn-drawer-reset');

  if (!overlay) return;

  const closeDrawer = () => overlay.classList.remove('active');
  const openDrawer = () => {
    populateFilterDrawer();
    overlay.classList.add('active');
  };

  if (btnOpen) btnOpen.addEventListener('click', openDrawer);
  if (btnClose) btnClose.addEventListener('click', closeDrawer);
  if (btnApply) btnApply.addEventListener('click', closeDrawer);
  if (btnReset) {
    btnReset.addEventListener('click', () => {
      resetFilters();
      populateFilterDrawer();
    });
  }

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDrawer();
  });

  updateMobileFilterBadge();
}

function updateMobileFilterBadge() {
  const badge = document.getElementById('mobile-filter-badge');
  if (!badge) return;
  let count = 0;
  if (filterState.category !== 'all') count++;
  if (filterState.source !== 'all') count++;
  if (filterState.sizePreset !== 'all') count++;
  if (filterState.resolution !== 'all') count++;
  if (filterState.codec !== 'all') count++;
  if (filterState.quality !== 'all') count++;
  if (filterState.includeSuspicious) count++;
  if (filterState.releaseGroup) count++;

  badge.textContent = count;
  badge.style.display = count > 0 ? 'inline-block' : 'none';
}

function populateFilterDrawer() {
  const drawerBody = document.getElementById('filter-drawer-body');
  if (!drawerBody) return;

  drawerBody.innerHTML = `
    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Category</label>
      <select id="drawer-filter-category" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.category === 'all' ? 'selected' : ''}>All Categories</option>
        <option value="Video" ${filterState.category === 'Video' ? 'selected' : ''}>🎬 Video</option>
        <option value="Audio" ${filterState.category === 'Audio' ? 'selected' : ''}>🎵 Audio</option>
        <option value="Software" ${filterState.category === 'Software' ? 'selected' : ''}>💻 Software</option>
        <option value="Books" ${filterState.category === 'Books' ? 'selected' : ''}>📚 Books</option>
        <option value="XXX" ${filterState.category === 'XXX' ? 'selected' : ''}>🔞 XXX</option>
        <option value="Other" ${filterState.category === 'Other' ? 'selected' : ''}>📁 Other</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Source</label>
      <select id="drawer-filter-source" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.source === 'all' ? 'selected' : ''}>All Sources</option>
        <option value="dht" ${filterState.source === 'dht' ? 'selected' : ''}>DHT Wire</option>
        <option value="prowlarr" ${filterState.source === 'prowlarr' ? 'selected' : ''}>Prowlarr</option>
        <option value="manual" ${filterState.source === 'manual' ? 'selected' : ''}>Manual</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Size</label>
      <select id="drawer-filter-size" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.sizePreset === 'all' ? 'selected' : ''}>Any Size</option>
        <option value="tiny" ${filterState.sizePreset === 'tiny' ? 'selected' : ''}>&lt; 500 MB</option>
        <option value="small" ${filterState.sizePreset === 'small' ? 'selected' : ''}>500 MB – 2 GB</option>
        <option value="medium" ${filterState.sizePreset === 'medium' ? 'selected' : ''}>2 GB – 10 GB</option>
        <option value="large" ${filterState.sizePreset === 'large' ? 'selected' : ''}>&gt; 10 GB</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Resolution</label>
      <select id="drawer-filter-res" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.resolution === 'all' ? 'selected' : ''}>All Resolutions</option>
        <option value="2160p" ${filterState.resolution === '2160p' ? 'selected' : ''}>4K / 2160p</option>
        <option value="1080p" ${filterState.resolution === '1080p' ? 'selected' : ''}>1080p</option>
        <option value="720p" ${filterState.resolution === '720p' ? 'selected' : ''}>720p</option>
        <option value="480p" ${filterState.resolution === '480p' ? 'selected' : ''}>480p / SD</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Codec</label>
      <select id="drawer-filter-codec" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.codec === 'all' ? 'selected' : ''}>All Codecs</option>
        <option value="x265" ${filterState.codec === 'x265' ? 'selected' : ''}>HEVC / x265</option>
        <option value="x264" ${filterState.codec === 'x264' ? 'selected' : ''}>AVC / x264</option>
        <option value="av1" ${filterState.codec === 'av1' ? 'selected' : ''}>AV1</option>
        <option value="xvid" ${filterState.codec === 'xvid' ? 'selected' : ''}>XviD</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Quality</label>
      <select id="drawer-filter-quality" class="custom-select" style="width: 100%;">
        <option value="all" ${filterState.quality === 'all' ? 'selected' : ''}>All Qualities</option>
        <option value="BluRay" ${filterState.quality === 'BluRay' ? 'selected' : ''}>BluRay / Remux</option>
        <option value="WEB-DL" ${filterState.quality === 'WEB-DL' ? 'selected' : ''}>WEB-DL / WEBRip</option>
        <option value="HDTV" ${filterState.quality === 'HDTV' ? 'selected' : ''}>HDTV</option>
        <option value="CAM" ${filterState.quality === 'CAM' ? 'selected' : ''}>CAM / Telesync</option>
      </select>
    </div>

    <div class="form-group" style="margin-bottom: 12px;">
      <label style="font-size: 0.82rem; color: var(--text-muted); margin-bottom: 6px;">Sort By</label>
      <select id="drawer-sort-select" class="custom-select" style="width: 100%;">
        <option value="created_desc" ${filterState.sort === 'created_desc' ? 'selected' : ''}>Newest First</option>
        <option value="created_asc" ${filterState.sort === 'created_asc' ? 'selected' : ''}>Oldest First</option>
        <option value="seeders_desc" ${filterState.sort === 'seeders_desc' ? 'selected' : ''}>Most Seeders</option>
        <option value="size_desc" ${filterState.sort === 'size_desc' ? 'selected' : ''}>Largest Size</option>
        <option value="size_asc" ${filterState.sort === 'size_asc' ? 'selected' : ''}>Smallest Size</option>
        <option value="name_asc" ${filterState.sort === 'name_asc' ? 'selected' : ''}>Title (A–Z)</option>
      </select>
    </div>

    <div class="form-group" style="margin-top: 8px;">
      <label class="checkbox-label" style="display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 0.85rem; color: var(--text-muted);">
        <input type="checkbox" id="drawer-check-suspicious" ${filterState.includeSuspicious ? 'checked' : ''} style="accent-color: var(--accent-cyan); width: 16px; height: 16px;">
        <span>Include Suspicious Torrents</span>
      </label>
    </div>
  `;

  // Bind change listeners in drawer
  document.getElementById('drawer-filter-category')?.addEventListener('change', (e) => {
    setCategoryFilter(e.target.value);
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-filter-source')?.addEventListener('change', (e) => {
    filterState.source = e.target.value;
    const fs = document.getElementById('filter-source');
    if (fs) fs.value = e.target.value;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-filter-size')?.addEventListener('change', (e) => {
    setSizePreset(e.target.value);
    const fs = document.getElementById('filter-size');
    if (fs) fs.value = e.target.value;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-filter-res')?.addEventListener('change', (e) => {
    filterState.resolution = e.target.value;
    const fr = document.getElementById('filter-res');
    if (fr) fr.value = e.target.value;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-filter-codec')?.addEventListener('change', (e) => {
    filterState.codec = e.target.value;
    const fc = document.getElementById('filter-codec');
    if (fc) fc.value = e.target.value;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-filter-quality')?.addEventListener('change', (e) => {
    filterState.quality = e.target.value;
    const fq = document.getElementById('filter-quality');
    if (fq) fq.value = e.target.value;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
  document.getElementById('drawer-sort-select')?.addEventListener('change', (e) => {
    filterState.sort = e.target.value;
    const ss = document.getElementById('sort-select');
    if (ss) ss.value = e.target.value;
    filterState.page = 1;
    updateSortIndicators();
    performSearch();
  });
  document.getElementById('drawer-check-suspicious')?.addEventListener('change', (e) => {
    filterState.includeSuspicious = e.target.checked;
    const cs = document.getElementById('check-include-suspicious');
    if (cs) cs.checked = e.target.checked;
    filterState.page = 1;
    performSearch();
    updateMobileFilterBadge();
  });
}

function initShortcutsModal() {
  document.getElementById('btn-show-shortcuts')?.addEventListener('click', () => {
    openModal('modal-shortcuts');
  });
}
