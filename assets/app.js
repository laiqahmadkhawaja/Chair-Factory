(() => {
  const state = {
    user: null,
    view: 'dashboard',
    partyTab: 'All',
    billTab: 'All',
    prodTab: 'products',
    rmTab: 'entries',
    rawMaterialItems: [],
    units: [],
    parties: [],
    products: [],
    categories: [],
    accounts: [],
    selectedPartyId: null,
    selectedStaffId: null,
    ledgerFilter: { from: '', to: '' },
    reportTab: 'pnl',
    reportFilter: { from: '', to: '' },
  };

  const $loginScreen = document.getElementById('login-screen');
  const $appShell = document.getElementById('app-shell');
  const $content = document.getElementById('app-content');
  const $pageTitle = document.getElementById('page-title');
  const $modalBackdrop = document.getElementById('modal-backdrop');
  const $modalTitle = document.getElementById('modal-title');
  const $modalBody = document.getElementById('modal-body');
  const $toast = document.getElementById('toast');
  const $sidebar = document.getElementById('sidebar');
  const $sidebarBackdrop = document.getElementById('sidebar-backdrop');
  const $printArea = document.getElementById('print-area');

  const fmtRs = (n) => 'Rs. ' + Math.round(Number(n || 0)).toLocaleString('en-PK');
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  function showToast(msg) {
    $toast.textContent = msg;
    $toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => $toast.classList.add('hidden'), 2800);
  }

  function triggerPrint() {
    if (window.ChairAndroid && typeof window.ChairAndroid.printPage === 'function') {
      window.ChairAndroid.printPage();
    } else {
      window.print();
    }
  }

  function savePdfDoc(doc, fileName) {
    if (window.ChairAndroid && typeof window.ChairAndroid.savePdfBase64 === 'function') {
      const b64 = doc.output('datauristring').split(',')[1] || '';
      window.ChairAndroid.savePdfBase64(fileName, b64);
      return;
    }
    doc.save(fileName);
    showToast(`Downloaded ${fileName}`);
  }

  async function sharePdfDoc(doc, fileName, shareTitle, shareText) {
    if (window.ChairAndroid && typeof window.ChairAndroid.sharePdfBase64 === 'function') {
      const b64 = doc.output('datauristring').split(',')[1] || '';
      window.ChairAndroid.sharePdfBase64(fileName, b64, shareText || '');
      return;
    }
    const blob = doc.output('blob');
    const file = new File([blob], fileName, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, files: [file] });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    savePdfDoc(doc, fileName);
    try { await navigator.clipboard.writeText(shareText || ''); } catch {}
    showToast('PDF downloaded & summary copied! Attach PDF to share.');
  }

  async function openImagePreviewModal({ title, fileName, shareText, htmlContent, onPrint, onPdf }) {
    if (typeof window.html2canvas !== 'function') {
      showToast('Image generator not ready');
      return;
    }
    showToast('Generating image preview...');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-9999px;top:0;width:840px;background:#ffffff;padding:20px;overflow:visible;z-index:-1;';
    host.innerHTML = htmlContent;
    document.body.appendChild(host);
    try {
      const canvas = await window.html2canvas(host, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        width: 840,
        windowWidth: 840,
      });
      const dataUrl = canvas.toDataURL('image/png');
      openModal(
        title || 'Image Preview',
        `<div style="display:flex;flex-direction:column;gap:12px">
          <div style="max-height:60vh;overflow:auto;border:1px solid var(--border);border-radius:10px;background:#f8fafc;padding:6px">
            <img src="${dataUrl}" alt="Preview" style="width:100%;height:auto;display:block;border-radius:6px" />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button type="button" class="btn btn-primary" id="img-prev-share">📤 Share Image</button>
            <button type="button" class="btn btn-outline" id="img-prev-save">📥 Save Image</button>
            ${onPrint ? '<button type="button" class="btn btn-outline" id="img-prev-print">🖨️ Print</button>' : ''}
            ${onPdf ? '<button type="button" class="btn btn-outline" id="img-prev-pdf">📄 PDF</button>' : ''}
          </div>
        </div>`
      );
      document.getElementById('img-prev-save').addEventListener('click', () => {
        if (window.ChairAndroid && typeof window.ChairAndroid.saveBase64ToDownloads === 'function') {
          window.ChairAndroid.saveBase64ToDownloads(dataUrl, fileName, 'image/png');
          return;
        }
        if (window.ChairAndroid) {
          showToast('Please update the APK from GitHub Releases to save images.');
          return;
        }
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = fileName;
        a.click();
        showToast(`Saved ${fileName}`);
      });
      document.getElementById('img-prev-share').addEventListener('click', async () => {
        if (window.ChairAndroid && typeof window.ChairAndroid.shareBase64File === 'function') {
          window.ChairAndroid.shareBase64File(dataUrl, fileName, 'image/png', shareText || '');
          return;
        }
        if (window.ChairAndroid) {
          showToast('Please update the APK from GitHub Releases for native Share.');
          return;
        }
        try {
          const blob = await (await fetch(dataUrl)).blob();
          const file = new File([blob], fileName, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ title: title || fileName, text: shareText || '', files: [file] });
            return;
          }
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = fileName;
        a.click();
        try { await navigator.clipboard.writeText(shareText || ''); } catch {}
        showToast('Image saved! Attach it to share.');
      });
      if (onPrint) {
        document.getElementById('img-prev-print')?.addEventListener('click', () => { closeModal(); onPrint(); });
      }
      if (onPdf) {
        document.getElementById('img-prev-pdf')?.addEventListener('click', () => { closeModal(); onPdf(); });
      }
    } catch (err) {
      showToast('Preview failed: ' + err.message);
    } finally {
      host.remove();
    }
  }

  let activeApiCount = 0;
  function setTopProgress(on) {
    const bar = document.getElementById('top-progress-bar');
    if (!bar) return;
    activeApiCount = Math.max(0, activeApiCount + (on ? 1 : -1));
    bar.classList.toggle('hidden', activeApiCount === 0);
  }

  async function api(action, opts = {}) {
    const qs = new URLSearchParams({ action });
    if (opts.params) {
      Object.entries(opts.params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') qs.set(k, v);
      });
    }
    const isPost = opts.method === 'POST';
    setTopProgress(true);
    try {
      const res = await fetch(`api/index.php?${qs.toString()}`, {
        method: isPost ? 'POST' : 'GET',
        headers: isPost ? { 'Content-Type': 'application/json' } : undefined,
        body: isPost ? JSON.stringify(opts.body || {}) : undefined,
      });
      const data = await res.json();
      if (res.status === 401 && data.auth_required) {
        showLogin();
        throw new Error('Session expired. Please login.');
      }
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Request failed');
      }
      if (isPost && state.isSqlite && !action.startsWith('sync_') && action !== 'login' && action !== 'logout') {
        refreshSyncBadge();
        scheduleAutoSync();
      }
      return data;
    } finally {
      setTopProgress(false);
    }
  }

  function initDataTables(root = $content) {
    if (typeof window.DataTable !== 'function') return;
    root.querySelectorAll('table.dt-table').forEach((tbl) => {
      if (tbl.dataset.dtInit) return;
      tbl.dataset.dtInit = '1';
      new window.DataTable(tbl, {
        pageLength: 10,
        order: [],
        language: { search: 'Search:', lengthMenu: 'Show _MENU_' },
      });
    });
  }

  function openModal(title, html) {
    $modalTitle.textContent = title;
    $modalBody.innerHTML = html;
    $modalBackdrop.classList.remove('hidden');
    enhanceSelects($modalBody);
  }

  function enhanceSelects(root) {
    root.querySelectorAll('select').forEach((sel) => {
      if (sel.dataset.ssEnhanced || sel.dataset.noSearch) return;
      const opts = [...sel.options]
        .filter((o) => o.value !== '')
        .map((o, idx) => ({ id: idx + 1, value: o.value, label: o.textContent.trim() }));
      if (opts.length < 2) return;
      sel.dataset.ssEnhanced = '1';
      sel.style.display = 'none';
      const host = document.createElement('div');
      host.className = 'ss-select-host';
      sel.parentNode.insertBefore(host, sel.nextSibling);
      const cur = opts.find((o) => o.value === sel.value);
      createSearchSelect(host, {
        placeholder: sel.options[0]?.value === '' ? sel.options[0].textContent : 'Search...',
        items: opts,
        getLabel: (o) => o.label,
        value: cur ? cur.id : null,
        onSelect: (o) => {
          sel.value = o ? o.value : '';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
    });
  }

  function closeModal() {
    $modalBackdrop.classList.add('hidden');
    $modalBody.innerHTML = '';
  }

  document.getElementById('modal-close').addEventListener('click', closeModal);
  $modalBackdrop.addEventListener('click', (e) => {
    if (e.target === $modalBackdrop) closeModal();
  });

  function openSidebar() {
    $sidebar.classList.add('open');
    $sidebarBackdrop?.classList.remove('hidden');
    document.body.classList.add('sidebar-open');
  }

  function closeSidebar() {
    $sidebar.classList.remove('open');
    $sidebarBackdrop?.classList.add('hidden');
    document.body.classList.remove('sidebar-open');
  }

  document.getElementById('btn-mobile-menu').addEventListener('click', () => {
    if ($sidebar.classList.contains('open')) closeSidebar();
    else openSidebar();
  });
  document.getElementById('btn-sidebar-close')?.addEventListener('click', closeSidebar);
  document.getElementById('btn-bottom-more')?.addEventListener('click', openSidebar);
  $sidebarBackdrop?.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $sidebar.classList.contains('open')) closeSidebar();
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 768 && $sidebar.classList.contains('open')) closeSidebar();
  });

  function hideMobileSplash() {
    const sp = document.getElementById('mobile-splash');
    if (sp && !sp.classList.contains('fade-out')) {
      sp.classList.add('fade-out');
    }
  }

  function showLogin() {
    hideMobileSplash();
    state.user = null;
    $appShell.classList.add('hidden');
    $loginScreen.classList.remove('hidden');
  }

  function getRouteFromUrl() {
    const qs = new URLSearchParams(window.location.search);
    const view = qs.get('view') || 'dashboard';
    const extra = {};
    if (qs.get('partyId')) {
      extra.partyId = Number(qs.get('partyId'));
      state.selectedPartyId = extra.partyId;
    }
    if (qs.get('staffId')) {
      extra.staffId = Number(qs.get('staffId'));
      state.selectedStaffId = extra.staffId;
    }
    if (qs.get('billType')) extra.billType = qs.get('billType');
    return { view, extra };
  }

  function syncUrl(view, extra = {}, replace = false) {
    const qs = new URLSearchParams();
    qs.set('view', view);
    if (view === 'ledger' && (extra.partyId || state.selectedPartyId)) {
      qs.set('partyId', String(extra.partyId || state.selectedPartyId));
    } else if (view === 'staff_ledger' && (extra.staffId || state.selectedStaffId)) {
      qs.set('staffId', String(extra.staffId || state.selectedStaffId));
    } else if (view === 'new_bill') {
      if (extra.billType) qs.set('billType', extra.billType);
      if (extra.partyId) qs.set('partyId', String(extra.partyId));
    }
    const nextUrl = `${window.location.pathname}?${qs.toString()}`;
    if (replace) history.replaceState(null, '', nextUrl);
    else if (window.location.search !== `?${qs.toString()}`) history.pushState(null, '', nextUrl);
  }

  function showApp(user) {
    hideMobileSplash();
    state.user = user;
    $loginScreen.classList.add('hidden');
    $appShell.classList.remove('hidden');
    document.getElementById('user-name').textContent = user.full_name;
    document.getElementById('user-role').textContent = user.role;
    document.getElementById('user-avatar').textContent = (user.full_name || 'U')[0].toUpperCase();
    document.getElementById('topbar-role-badge').textContent = user.role;
    document.getElementById('nav-users').classList.toggle('hidden', user.role !== 'Admin');
    initHybridSync();
    const { view, extra } = getRouteFromUrl();
    navigate(view, { ...extra, replaceUrl: true });
  }

  let syncInFlight = false;
  async function refreshSyncBadge() {
    try {
      const st = await api('sync_status');
      state.isSqlite = !!st.is_sqlite;
      state.syncStatus = st;
      const btn = document.getElementById('btn-sync-status');
      if (!btn) return;
      btn.classList.toggle('hidden', !st.is_sqlite);
      if (!st.is_sqlite) return;
      const cnt = Number(st.pending_count || 0);
      const online = navigator.onLine;
      if (!online) {
        btn.textContent = cnt > 0 ? `📴 Offline (${cnt})` : '📴 Offline';
        btn.style.borderColor = '#f59e0b';
        btn.style.color = '#b45309';
      } else if (cnt > 0) {
        btn.textContent = `🔄 Sync (${cnt} pending)`;
        btn.style.borderColor = '#f59e0b';
        btn.style.color = '#b45309';
      } else {
        btn.textContent = '🔄 Synced';
        btn.style.borderColor = '';
        btn.style.color = '';
      }
      return st;
    } catch {
      return null;
    }
  }

  const _androidHttpPending = {};
  window.onAndroidHttpResult = (reqId, status, body) => {
    const cb = _androidHttpPending[reqId];
    if (!cb) return;
    delete _androidHttpPending[reqId];
    cb({ status, body });
  };

  async function remotePostJson(url, payload) {
    const bodyStr = JSON.stringify(payload || {});
    let status = 0;
    let text = '';
    if (window.AndroidBridge && typeof window.AndroidBridge.httpPostJsonAsync === 'function') {
      const reqId = 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      const res = await new Promise((resolve) => {
        _androidHttpPending[reqId] = resolve;
        window.AndroidBridge.httpPostJsonAsync(reqId, url, bodyStr);
      });
      status = Number(res.status || 0);
      text = String(res.body || '');
    } else {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
      });
      status = res.status;
      text = await res.text();
    }

    if (text.trim().startsWith('<')) {
      throw new Error('Server returned HTML instead of JSON. Tap "Open Online Site" once, wait for it to load, press Back, then Sync.');
    }
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      throw new Error(`Invalid server response (${status || 'network'})`);
    }
    if (status < 200 || status >= 300 || data.error) {
      throw new Error(data.error || `Request failed (${status})`);
    }
    return data;
  }

  async function runHybridSync({ silent = false, pullOnly = false } = {}) {
    if (syncInFlight) return;
    if (!navigator.onLine) {
      if (!silent) showToast('Internet is offline. Changes are saved locally.');
      return;
    }
    const st = await refreshSyncBadge();
    if (!st || !st.is_sqlite) return;
    const m = st.meta || {};
    if (!m.server_url || !m.sync_user || !m.sync_pass) {
      if (!silent) openSyncModal();
      return;
    }

    syncInFlight = true;
    const btn = document.getElementById('btn-sync-status');
    if (btn) btn.textContent = '⏳ Syncing...';
    try {
      const base = m.server_url.replace(/\/+$/, '');
      if (!pullOnly && st.pending_items && st.pending_items.length > 0) {
        const pushData = await remotePostJson(`${base}/api/index.php?action=sync_push`, {
          sync_user: m.sync_user,
          sync_pass: m.sync_pass,
          ops: st.pending_items,
        });
        if (pushData.applied_ids && pushData.applied_ids.length > 0) {
          await api('sync_mark_pushed', { method: 'POST', body: { ids: pushData.applied_ids } });
        }
        if (pushData.errors && pushData.errors.length > 0 && !silent) {
          showToast(`Synced with ${pushData.errors.length} warning(s)`);
        }
      }

      const pullData = await remotePostJson(`${base}/api/index.php?action=sync_pull`, {
        sync_user: m.sync_user,
        sync_pass: m.sync_pass,
      });
      await api('sync_apply_pull', {
        method: 'POST',
        body: { tables: pullData.tables, server_time: pullData.server_time },
      });

      await refreshSyncBadge();
      await ensureLookups();
      await navigate(state.view, { skipUrl: true });
      if (!silent) showToast('Sync complete! Phone & Online Server are up to date.');
    } catch (err) {
      await refreshSyncBadge();
      if (!silent) showToast(`Sync error: ${err.message}`);
    } finally {
      syncInFlight = false;
    }
  }

  async function openSyncModal() {
    const st = (await refreshSyncBadge()) || { pending_count: 0, meta: {} };
    const m = st.meta || {};
    openModal(
      'Hybrid Cloud Sync (Offline ↔ Online)',
      `<form id="sync-cfg-form" class="form-grid">
        <div class="form-group full">
          <div style="display:flex;justify-content:space-between;padding:10px 12px;background:var(--bg);border-radius:8px;font-size:13px">
            <span>Pending Offline Changes: <strong>${st.pending_count || 0}</strong></span>
            <span>Last Synced: <strong>${esc(m.last_synced_at || 'Never')}</strong></span>
          </div>
        </div>
        <div class="form-group full">
          <label>Online Server URL *</label>
          <input class="input" name="server_url" required value="${esc(m.server_url || 'https://mobile.darearqamgrw.io/chair')}" placeholder="https://mobile.darearqamgrw.io/chair" />
        </div>
        <div class="form-group">
          <label>Server Username *</label>
          <input class="input" name="sync_user" required value="${esc(m.sync_user || state.user?.username || 'admin')}" />
        </div>
        <div class="form-group">
          <label>Server Password ${m.sync_pass ? '(Leave blank to keep)' : '*'}</label>
          <input class="input" type="password" name="sync_pass" placeholder="••••••••" ${m.sync_pass ? '' : 'required'} />
        </div>
        <div class="form-group full">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
            <input type="checkbox" name="auto_sync" ${m.auto_sync !== false ? 'checked' : ''} style="width:auto" />
            <span>Auto-Sync automatically when internet is connected</span>
          </label>
        </div>
        <div class="modal-footer form-group full" style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
          ${window.AndroidBridge && typeof window.AndroidBridge.openOnlineSite === 'function' ? '<button type="button" class="btn btn-outline" id="btn-open-online">🌐 Open Online Site</button>' : ''}
          <button type="button" class="btn btn-outline" id="btn-sync-pull-only">⬇️ Pull Only (Server → Phone)</button>
          <button type="submit" class="btn btn-outline">💾 Save Settings</button>
          <button type="button" class="btn btn-primary" id="btn-sync-now">🔄 Sync Now (Push &amp; Pull)</button>
        </div>
      </form>`
    );

    const saveCfg = async () => {
      const fd = Object.fromEntries(new FormData(document.getElementById('sync-cfg-form')).entries());
      fd.auto_sync = document.querySelector('#sync-cfg-form [name="auto_sync"]').checked;
      await api('sync_save_config', { method: 'POST', body: fd });
    };

    document.getElementById('btn-open-online')?.addEventListener('click', async () => {
      await saveCfg();
      const url = document.querySelector('#sync-cfg-form [name="server_url"]').value.trim();
      if (url && window.AndroidBridge?.openOnlineSite) {
        closeModal();
        window.AndroidBridge.openOnlineSite(url);
      }
    });

    document.getElementById('sync-cfg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await saveCfg();
      await refreshSyncBadge();
      closeModal();
      showToast('Sync settings saved');
    });
    document.getElementById('btn-sync-now').addEventListener('click', async () => {
      await saveCfg();
      closeModal();
      await runHybridSync({ silent: false, pullOnly: false });
    });
    document.getElementById('btn-sync-pull-only').addEventListener('click', async () => {
      if (!confirm('Overwrite local offline data with the latest Online Server data?')) return;
      await saveCfg();
      closeModal();
      await runHybridSync({ silent: false, pullOnly: true });
    });
  }

  let _autoSyncTimer = null;
  function scheduleAutoSync() {
    clearTimeout(_autoSyncTimer);
    _autoSyncTimer = setTimeout(() => {
      const m = state.syncStatus?.meta || {};
      if (state.isSqlite && m.auto_sync && m.server_url && m.sync_user && m.sync_pass && navigator.onLine) {
        runHybridSync({ silent: true });
      }
    }, 1200);
  }

  let syncInitDone = false;
  async function initHybridSync() {
    const st = await refreshSyncBadge();
    if (!syncInitDone) {
      syncInitDone = true;
      document.getElementById('btn-sync-status')?.addEventListener('click', openSyncModal);
      window.addEventListener('online', () => {
        refreshSyncBadge();
        runHybridSync({ silent: true });
      });
      window.addEventListener('offline', () => refreshSyncBadge());
      setInterval(() => {
        const m = state.syncStatus?.meta || {};
        if (state.user && state.isSqlite && m.auto_sync && m.server_url && m.sync_user && m.sync_pass && navigator.onLine && document.visibilityState === 'visible') {
          runHybridSync({ silent: true });
        }
      }, 30000);
      initPullToRefresh();
    }
    if (st && st.is_sqlite && st.meta?.auto_sync && st.meta?.sync_user && st.meta?.sync_pass && navigator.onLine) {
      runHybridSync({ silent: true });
    }
  }

  function initPullToRefresh() {
    const banner = document.createElement('div');
    banner.className = 'ptr-banner';
    banner.textContent = '⬇️ Pull down to Sync & Refresh';
    document.body.appendChild(banner);

    let startY = 0;
    let pulling = false;
    let triggered = false;

    window.addEventListener('touchstart', (e) => {
      if (!state.user || !$modalBackdrop.classList.contains('hidden')) return;
      if (window.scrollY <= 2 && e.touches.length === 1) {
        startY = e.touches[0].clientY;
        pulling = true;
        triggered = false;
      }
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!pulling || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 25 && window.scrollY <= 2) {
        banner.classList.add('visible');
        if (dy > 85) {
          triggered = true;
          banner.textContent = '🔄 Release to Pull Fresh Data';
        } else {
          triggered = false;
          banner.textContent = '⬇️ Pull down to Sync & Refresh';
        }
      } else if (dy <= 0) {
        banner.classList.remove('visible');
        pulling = false;
      }
    }, { passive: true });

    window.addEventListener('touchend', async () => {
      if (!pulling) return;
      pulling = false;
      if (!triggered) {
        banner.classList.remove('visible');
        return;
      }
      banner.textContent = '⏳ Syncing fresh data...';
      try {
        const m = state.syncStatus?.meta || {};
        if (state.isSqlite && navigator.onLine && m.server_url && m.sync_user && m.sync_pass) {
          await runHybridSync({ silent: false, pullOnly: false });
        } else {
          await ensureLookups();
          await navigate(state.view, { skipUrl: true });
          showToast('Refreshed');
        }
      } finally {
        banner.classList.remove('visible');
      }
    }, { passive: true });
  }

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');
    try {
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const res = await api('login', { method: 'POST', body: fd });
      showApp(res.user);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    await api('logout', { method: 'POST' });
    showLogin();
  });

  function setActiveNav(view) {
    state.view = view;
    closeSidebar();
    const navKey = view === 'new_bill' ? 'bills' : (view === 'new_receiving' ? 'raw_material' : view);
    document.querySelectorAll('[data-view]').forEach((el) => {
      el.classList.toggle('active', el.dataset.view === navKey);
    });
    const titles = {
      dashboard: 'Dashboard',
      reports: 'Reports & Analytics',
      accounts: 'Accounts (Cash & Bank)',
      parties: 'Parties & Ledgers',
      ledger: 'Party Ledger (Khata)',
      bills: 'Bills & Returns',
      new_bill: 'Create New Bill',
      payments: 'Recoveries & Payments',
      raw_material: 'Raw Material & Scrap (KG / Bags)',
      new_receiving: 'Create Receiving Slip (Gate Pass)',
      products: 'Products & Categories',
      expenses: 'Expense Accounts',
      staff: 'Staff & Salaries',
      staff_ledger: 'Staff Salary Ledger',
      users: 'Users & Roles',
    };
    $pageTitle.textContent = titles[view] || 'Style Molded Furniture';
  }

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });

  document.getElementById('btn-quick-bill').addEventListener('click', () => navigate('new_bill', { billType: 'JobWork' }));
  document.getElementById('btn-quick-payment').addEventListener('click', () => openPaymentModal('Recovery'));

  async function ensureLookups() {
    const [pRes, prRes, acRes, catRes] = await Promise.all([
      api('parties'),
      api('products'),
      api('accounts'),
      api('categories'),
    ]);
    state.parties = pRes.parties;
    state.products = prRes.products;
    state.accounts = acRes.accounts;
    state.categories = catRes.categories;
  }

  async function navigate(view, extra = {}) {
    if (!extra.skipUrl) {
      syncUrl(view, extra, !!extra.replaceUrl);
    }
    setActiveNav(view);
    $content.innerHTML = '<div class="loading-state">Loading...</div>';
    try {
      if (view === 'dashboard') await renderDashboard();
      else if (view === 'reports') await renderReports();
      else if (view === 'accounts') await renderAccounts();
      else if (view === 'parties') await renderParties();
      else if (view === 'ledger') await renderLedger(extra.partyId || state.selectedPartyId);
      else if (view === 'bills') await renderBills();
      else if (view === 'new_bill') await renderNewBill(extra);
      else if (view === 'payments') await renderPayments();
      else if (view === 'raw_material') await renderRawMaterial();
      else if (view === 'new_receiving') await renderNewReceiving(extra);
      else if (view === 'products') await renderProducts();
      else if (view === 'expenses') await renderExpenses();
      else if (view === 'staff') await renderStaff();
      else if (view === 'staff_ledger') await renderStaffLedger(extra.staffId || state.selectedStaffId);
      else if (view === 'users') await renderUsers();
      initDataTables($content);
    } catch (err) {
      $content.innerHTML = `<div class="card"><div class="card-body">Error: ${esc(err.message)}</div></div>`;
    }
  }

  /* ---------------- 1. DASHBOARD ---------------- */
  async function renderDashboard() {
    const data = await api('dashboard');
    const k = data.kpis;
    const maxTrend = Math.max(1, ...data.trend.flatMap((t) => [t.sales, t.recoveries]));
    const fmtShort = (v) => {
      const n = Number(v || 0);
      if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
      if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
      return String(Math.round(n));
    };
    const baseLineY = 155;
    const maxBarH = 115;
    const yTicks = [0, 0.5, 1].map((ratio) => {
      const y = Math.round(baseLineY - ratio * maxBarH);
      const val = ratio * maxTrend;
      return `
        <line x1="52" y1="${y}" x2="500" y2="${y}" stroke="${ratio === 0 ? '#cbd5e1' : '#f1f5f9'}" />
        <text x="46" y="${y + 3}" text-anchor="end" font-size="10" fill="#94a3b8">${fmtShort(val)}</text>
      `;
    }).join('');
    const barsSvg = data.trend
      .map((t, idx) => {
        const x = 64 + idx * 73;
        const hS = Math.round((t.sales / maxTrend) * maxBarH);
        const hR = Math.round((t.recoveries / maxTrend) * maxBarH);
        return `
          <rect x="${x}" y="${baseLineY - hS}" width="24" height="${hS}" rx="4" fill="#0f766e">
            <title>${esc(t.month)} Sales: ${fmtRs(t.sales)}</title>
          </rect>
          ${t.sales > 0 ? `<text x="${x + 12}" y="${baseLineY - hS - 5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f766e">${fmtShort(t.sales)}</text>` : ''}
          <rect x="${x + 28}" y="${baseLineY - hR}" width="24" height="${hR}" rx="4" fill="#d97706">
            <title>${esc(t.month)} Recoveries: ${fmtRs(t.recoveries)}</title>
          </rect>
          ${t.recoveries > 0 ? `<text x="${x + 40}" y="${baseLineY - hR - 5}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#d97706">${fmtShort(t.recoveries)}</text>` : ''}
          <text x="${x + 26}" y="174" text-anchor="middle" font-size="11" fill="#64748b">${esc(t.month)}</text>
        `;
      })
      .join('');

    $content.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Total Cash &amp; Bank Balance</div>
          <div class="kpi-value" style="color:var(--primary)">${fmtRs(k.total_cash_bank)}</div>
          <div class="kpi-sub">${data.accounts.length} active accounts</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Customer Receivable</div>
          <div class="kpi-value" style="color:var(--danger)">${fmtRs(k.total_receivable)}</div>
          <div class="kpi-sub">Market recovery pending</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Supplier Payable</div>
          <div class="kpi-value" style="color:var(--accent)">${fmtRs(k.total_payable)}</div>
          <div class="kpi-sub">Due to raw material suppliers</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">This Month Production</div>
          <div class="kpi-value">${Number(k.month_strokes || 0).toLocaleString()} strokes</div>
          <div class="kpi-sub">Billing ${fmtRs(k.month_sales)}</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><span class="card-title">Sales vs Recoveries (6 Months)</span></div>
          <div class="card-body">
            <div class="chart-legend">
              <span><span class="legend-dot" style="background:#0f766e"></span>Sales</span>
              <span><span class="legend-dot" style="background:#d97706"></span>Recoveries</span>
            </div>
            <div class="chart-wrap">
              <svg viewBox="0 0 510 186" width="100%" height="186">
                ${yTicks}
                ${barsSvg}
              </svg>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <span class="card-title">Cash &amp; Bank Accounts</span>
            <button class="btn btn-outline btn-sm" id="dash-go-acc">Manage</button>
          </div>
          <div class="table-wrap">
            <table class="plain-table">
              <thead><tr><th>Account</th><th>Type</th><th class="text-right">Balance</th></tr></thead>
              <tbody>
                ${data.accounts
                  .map(
                    (a) => `<tr><td><strong>${esc(a.name)}</strong></td><td><span class="badge badge-slate">${esc(a.account_type)}</span></td><td class="text-right"><strong>${fmtRs(a.current_balance)}</strong></td></tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><span class="card-title">Recent Bills</span></div>
          <div class="table-wrap">
            <table class="plain-table">
              <thead><tr><th>Bill #</th><th>Date</th><th>Party</th><th class="text-right">Amount</th></tr></thead>
              <tbody>
                ${data.recent_bills
                  .map(
                    (b) => `<tr>
                      <td><span class="badge ${b.bill_type === 'Sale' ? 'badge-teal' : 'badge-amber'}">${esc(b.bill_no)}</span></td>
                      <td>${esc(b.bill_date)}</td>
                      <td><a href="#" data-open-led="${b.party_id}" style="color:inherit;font-weight:600">${esc(b.party_name)}</a></td>
                      <td class="text-right"><strong>${fmtRs(b.total_amount)}</strong></td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><span class="card-title">Low Stock Alerts</span></div>
          <div class="table-wrap">
            <table class="plain-table">
              <thead><tr><th>SKU</th><th>Product</th><th class="text-right">Stock</th></tr></thead>
              <tbody>
                ${
                  data.low_stock.length
                    ? data.low_stock
                        .map((pr) => `<tr><td>${esc(pr.sku)}</td><td>${esc(pr.name)}</td><td class="text-right"><span class="badge badge-red">${pr.stock_qty} pcs</span></td></tr>`)
                        .join('')
                    : '<tr><td colspan="3" style="color:var(--muted)">All products have healthy stock.</td></tr>'
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    document.getElementById('dash-go-acc')?.addEventListener('click', () => navigate('accounts'));
    $content.querySelectorAll('[data-open-led]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.preventDefault();
        state.selectedPartyId = Number(el.dataset.openLed);
        navigate('ledger', { partyId: state.selectedPartyId });
      })
    );
  }

  /* ---------------- 1B. REPORTS & ANALYTICS ---------------- */
  async function renderReports() {
    const data = await api('reports', {
      params: { from: state.reportFilter.from, to: state.reportFilter.to },
    });
    const s = data.summary || {};
    const customers = (data.party_balances || []).filter((p) => p.party_type === 'Customer');
    const suppliers = (data.party_balances || []).filter((p) => p.party_type === 'Supplier');
    const periodLabel = (state.reportFilter.from || state.reportFilter.to)
      ? `${state.reportFilter.from || 'Start'} to ${state.reportFilter.to || 'Today'}`
      : 'All Time';

    const tabHtml = (() => {
      if (state.reportTab === 'sales') {
        return `
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Net Sales / Billing</div><div class="kpi-value" style="color:var(--primary)">${fmtRs(s.net_sales)}</div><div class="kpi-sub">Returns: ${fmtRs(s.sales_returns)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Total Strokes / Pcs</div><div class="kpi-value">${Number(s.total_strokes || 0).toLocaleString()}</div><div class="kpi-sub">${(data.bills || []).filter((b) => b.bill_type !== 'Purchase').length} bills</div></div>
            <div class="kpi-card"><div class="kpi-label">Weight Out (KG)</div><div class="kpi-value">${Number(s.total_weight_out_kg || 0).toLocaleString()} kg</div><div class="kpi-sub">Molding &amp; Sales</div></div>
            <div class="kpi-card"><div class="kpi-label">Scrap in Bills (KG)</div><div class="kpi-value" style="color:var(--accent)">${Number(s.total_scrap_bills_kg || 0).toLocaleString()} kg</div><div class="kpi-sub">Production waste</div></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Model / Chair-Wise Sales &amp; Production</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>SKU</th><th>Chair Model</th><th>Category</th><th>Color</th><th class="text-right">Qty / Strokes</th><th class="text-right">Amount</th></tr></thead>
                <tbody>
                  ${(data.model_sales || []).map((m) => `<tr>
                    <td><span class="ss-tag">${esc(m.sku)}</span></td>
                    <td><strong>${esc(m.product_name)}</strong></td>
                    <td>${esc(m.category_name || '-')}</td>
                    <td>${esc(m.color || '-')}</td>
                    <td class="text-right"><strong>${Number(m.total_qty || 0).toLocaleString()}</strong></td>
                    <td class="text-right"><strong>${fmtRs(m.total_amount)}</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Bills in Period (${(data.bills || []).length})</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>Bill #</th><th>Date</th><th>Type</th><th>Party</th><th class="text-right">Weight (KG)</th><th class="text-right">Amount</th></tr></thead>
                <tbody>
                  ${(data.bills || []).map((b) => `<tr>
                    <td><strong>${esc(b.bill_no)}</strong></td>
                    <td>${esc(b.bill_date)}</td>
                    <td><span class="badge ${b.bill_type === 'Purchase' ? 'badge-amber' : 'badge-teal'}">${esc(b.bill_type)}</span></td>
                    <td>${esc(b.party_name)}</td>
                    <td class="text-right">${Number(b.weight_kg || 0)} kg</td>
                    <td class="text-right"><strong>${fmtRs(b.total_amount)}</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
      if (state.reportTab === 'parties') {
        const totRec = customers.reduce((a, p) => a + Number(p.current_balance || 0), 0);
        const totPay = suppliers.reduce((a, p) => a + Number(p.current_balance || 0), 0);
        return `
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Total Customer Receivable</div><div class="kpi-value" style="color:var(--danger)">${fmtRs(totRec)}</div><div class="kpi-sub">${customers.length} customers</div></div>
            <div class="kpi-card"><div class="kpi-label">Total Supplier Payable</div><div class="kpi-value" style="color:var(--accent)">${fmtRs(totPay)}</div><div class="kpi-sub">${suppliers.length} suppliers</div></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Customer Balances &amp; Remaining Dana</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>Customer</th><th>City</th><th class="text-right">Opening</th><th class="text-right">Bills</th><th class="text-right">Returns</th><th class="text-right">Recovered</th><th class="text-right">Balance</th><th class="text-right">Dana Bal (KG)</th></tr></thead>
                <tbody>
                  ${customers.map((p) => `<tr>
                    <td><a href="#" data-open-led="${p.id}" style="font-weight:600;color:var(--primary)">${esc(p.name)}</a></td>
                    <td>${esc(p.city || '-')}</td>
                    <td class="text-right">${fmtRs(p.opening_balance)}</td>
                    <td class="text-right">${fmtRs(p.total_bills)}</td>
                    <td class="text-right">${fmtRs(p.total_returns)}</td>
                    <td class="text-right amt-credit">${fmtRs(p.total_payments)}</td>
                    <td class="text-right"><strong style="color:${p.current_balance > 0 ? 'var(--danger)' : 'var(--success)'}">${fmtRs(p.current_balance)}</strong></td>
                    <td class="text-right"><strong>${Number(p.material_balance_kg || 0)} kg</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Supplier Balances (Payable)</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>Supplier</th><th>City</th><th class="text-right">Opening</th><th class="text-right">Purchases</th><th class="text-right">Returns</th><th class="text-right">Paid</th><th class="text-right">Payable Balance</th></tr></thead>
                <tbody>
                  ${suppliers.map((p) => `<tr>
                    <td><a href="#" data-open-led="${p.id}" style="font-weight:600;color:var(--primary)">${esc(p.name)}</a></td>
                    <td>${esc(p.city || '-')}</td>
                    <td class="text-right">${fmtRs(p.opening_balance)}</td>
                    <td class="text-right">${fmtRs(p.total_bills)}</td>
                    <td class="text-right">${fmtRs(p.total_returns)}</td>
                    <td class="text-right amt-credit">${fmtRs(p.total_payments)}</td>
                    <td class="text-right"><strong style="color:${p.current_balance > 0 ? 'var(--accent)' : 'var(--success)'}">${fmtRs(p.current_balance)}</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
      if (state.reportTab === 'material') {
        const totIn = customers.reduce((a, p) => a + Number(p.material_in_kg || 0), 0);
        const totUsed = customers.reduce((a, p) => a + Number(p.used_kg || 0), 0);
        const totScrap = customers.reduce((a, p) => a + Number(p.scrap_kg || 0), 0);
        const totBal = customers.reduce((a, p) => a + Number(p.material_balance_kg || 0), 0);
        return `
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Total Dana In (All Time)</div><div class="kpi-value amt-credit">${totIn.toLocaleString()} kg</div></div>
            <div class="kpi-card"><div class="kpi-label">Used in Production</div><div class="kpi-value">${totUsed.toLocaleString()} kg</div></div>
            <div class="kpi-card"><div class="kpi-label">Scrap / Waste</div><div class="kpi-value amt-debit">${totScrap.toLocaleString()} kg</div></div>
            <div class="kpi-card"><div class="kpi-label">Remaining Party Dana</div><div class="kpi-value" style="color:var(--primary)">${totBal.toLocaleString()} kg</div></div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Material &amp; Color Breakdown (${esc(periodLabel)})</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>Material</th><th>Color / Shade</th><th>Type</th><th class="text-right">Units / Bags</th><th class="text-right">Total Weight (KG)</th></tr></thead>
                <tbody>
                  ${(data.material_breakdown || []).map((m) => `<tr>
                    <td><strong>${esc(m.material_name)}</strong></td>
                    <td>${esc(m.color || '-')}</td>
                    <td><span class="badge ${m.entry_type === 'MaterialIn' ? 'badge-green' : 'badge-amber'}">${m.entry_type === 'MaterialIn' ? 'Material In' : 'Scrap Out'}</span></td>
                    <td class="text-right">${Number(m.total_units || 0)}</td>
                    <td class="text-right"><strong>${Number(m.total_kg || 0)} kg</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Party-Wise Dana Balance</span></div>
            <div class="table-wrap">
              <table class="dt-table">
                <thead><tr><th>Party / Client</th><th class="text-right">Dana In (KG)</th><th class="text-right">Used (KG)</th><th class="text-right">Scrap (KG)</th><th class="text-right">Remaining (KG)</th></tr></thead>
                <tbody>
                  ${customers.map((p) => `<tr>
                    <td><a href="#" data-open-led="${p.id}" style="font-weight:600;color:var(--primary)">${esc(p.name)}</a></td>
                    <td class="text-right amt-credit">${Number(p.material_in_kg || 0)} kg</td>
                    <td class="text-right">${Number(p.used_kg || 0)} kg</td>
                    <td class="text-right amt-debit">${Number(p.scrap_kg || 0)} kg</td>
                    <td class="text-right"><strong>${Number(p.material_balance_kg || 0)} kg</strong></td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      }
      if (state.reportTab === 'expenses') {
        return `
          <div class="kpi-grid">
            <div class="kpi-card"><div class="kpi-label">Operating Expenses</div><div class="kpi-value" style="color:var(--danger)">${fmtRs(s.expenses)}</div><div class="kpi-sub">${esc(periodLabel)}</div></div>
            <div class="kpi-card"><div class="kpi-label">Staff Salaries &amp; Advances Paid</div><div class="kpi-value" style="color:var(--accent)">${fmtRs(s.staff_paid)}</div><div class="kpi-sub">Accrued: ${fmtRs(s.staff_accrued)}</div></div>
          </div>
          <div class="grid-2">
            <div class="card">
              <div class="card-header"><span class="card-title">Expense Account Breakdown</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Account</th><th>Category</th><th class="text-right">Entries</th><th class="text-right">Amount</th></tr></thead>
                  <tbody>
                    ${(data.expense_breakdown || []).map((e) => `<tr>
                      <td><strong>${esc(e.account_name)}</strong></td>
                      <td><span class="ss-tag">${esc(e.category)}</span></td>
                      <td class="text-right">${Number(e.tx_count || 0)}</td>
                      <td class="text-right"><strong>${fmtRs(e.total_amount)}</strong></td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
            <div class="card">
              <div class="card-header"><span class="card-title">Staff Salaries &amp; Advances</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Staff</th><th>Role</th><th class="text-right">Accrued</th><th class="text-right">Salary Paid</th><th class="text-right">Advance</th></tr></thead>
                  <tbody>
                    ${(data.staff_summary || []).map((st) => `<tr>
                      <td><strong>${esc(st.name)}</strong></td>
                      <td>${esc(st.designation)}</td>
                      <td class="text-right">${fmtRs(st.accrued)}</td>
                      <td class="text-right amt-credit">${fmtRs(st.paid)}</td>
                      <td class="text-right amt-debit">${fmtRs(st.advance)}</td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        `;
      }
      // Default: 'pnl'
      return `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Net Sales / Billing</div><div class="kpi-value" style="color:var(--primary)">${fmtRs(s.net_sales)}</div><div class="kpi-sub">JobWork: ${fmtRs(s.jobwork_sales)} • Sale: ${fmtRs(s.direct_sales)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Net Purchases</div><div class="kpi-value">${fmtRs(s.net_purchases)}</div><div class="kpi-sub">Returns: ${fmtRs(s.purchase_returns)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Expenses + Staff Paid</div><div class="kpi-value" style="color:var(--accent)">${fmtRs((s.expenses || 0) + (s.staff_paid || 0))}</div><div class="kpi-sub">Exp: ${fmtRs(s.expenses)} • Staff: ${fmtRs(s.staff_paid)}</div></div>
          <div class="kpi-card"><div class="kpi-label">Estimated Net Profit</div><div class="kpi-value" style="color:${s.net_profit >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmtRs(s.net_profit)}</div><div class="kpi-sub">Gross: ${fmtRs(s.gross_profit)}</div></div>
        </div>
        <div class="grid-2">
          <div class="card">
            <div class="card-header"><span class="card-title">Profit &amp; Loss Statement (${esc(periodLabel)})</span></div>
            <div class="table-wrap">
              <table class="plain-table">
                <tbody>
                  <tr><td>Molding / Job-Work Billing</td><td class="text-right"><strong>${fmtRs(s.jobwork_sales)}</strong></td></tr>
                  <tr><td>Direct Chair Sales</td><td class="text-right"><strong>${fmtRs(s.direct_sales)}</strong></td></tr>
                  <tr><td>Less: Sales Returns</td><td class="text-right amt-debit">-${fmtRs(s.sales_returns)}</td></tr>
                  <tr style="background:var(--bg)"><td><strong>Net Revenue</strong></td><td class="text-right"><strong>${fmtRs(s.net_sales)}</strong></td></tr>
                  <tr><td>Less: Net Purchases</td><td class="text-right amt-debit">-${fmtRs(s.net_purchases)}</td></tr>
                  <tr style="background:var(--bg)"><td><strong>Gross Profit</strong></td><td class="text-right"><strong>${fmtRs(s.gross_profit)}</strong></td></tr>
                  <tr><td>Less: Operating Expenses</td><td class="text-right amt-debit">-${fmtRs(s.expenses)}</td></tr>
                  <tr><td>Less: Staff Salaries &amp; Advances Paid</td><td class="text-right amt-debit">-${fmtRs(s.staff_paid)}</td></tr>
                  <tr style="background:var(--primary-soft);color:var(--primary-dark)"><td><strong>Net Profit / Surplus</strong></td><td class="text-right"><strong>${fmtRs(s.net_profit)}</strong></td></tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="card">
            <div class="card-header"><span class="card-title">Cashflow Summary (${esc(periodLabel)})</span></div>
            <div class="table-wrap">
              <table class="plain-table">
                <tbody>
                  <tr><td>Customer Recoveries Received</td><td class="text-right amt-credit">+${fmtRs(s.recoveries)}</td></tr>
                  <tr><td>Supplier Payments Made</td><td class="text-right amt-debit">-${fmtRs(s.supplier_payments)}</td></tr>
                  <tr><td>Operating Expenses Paid</td><td class="text-right amt-debit">-${fmtRs(s.expenses)}</td></tr>
                  <tr><td>Staff Salaries &amp; Advances Paid</td><td class="text-right amt-debit">-${fmtRs(s.staff_paid)}</td></tr>
                  <tr style="background:var(--bg)">
                    <td><strong>Net Cash Inflow / (Outflow)</strong></td>
                    <td class="text-right"><strong style="color:${(s.recoveries - s.supplier_payments - s.expenses - s.staff_paid) >= 0 ? 'var(--success)' : 'var(--danger)'}">${fmtRs(s.recoveries - s.supplier_payments - s.expenses - s.staff_paid)}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    })();

    $content.innerHTML = `
      <div class="toolbar no-print">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input type="date" class="input" style="width:auto" id="rep-from" value="${esc(state.reportFilter.from)}" />
          <input type="date" class="input" style="width:auto" id="rep-to" value="${esc(state.reportFilter.to)}" />
          <button class="btn btn-outline btn-sm" id="rep-apply">Apply</button>
          <button class="btn btn-outline btn-sm" id="rep-month">This Month</button>
          <button class="btn btn-outline btn-sm" id="rep-all">All Time</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" id="rep-pdf">📄 Download PDF</button>
          <button class="btn btn-outline btn-sm" id="rep-print">🖨️ Print Report</button>
        </div>
      </div>

      <div class="tabs no-print" style="margin-bottom:14px">
        <button class="tab-btn ${state.reportTab === 'pnl' ? 'active' : ''}" data-reptab="pnl">Profit &amp; Loss</button>
        <button class="tab-btn ${state.reportTab === 'sales' ? 'active' : ''}" data-reptab="sales">Sales &amp; Production</button>
        <button class="tab-btn ${state.reportTab === 'parties' ? 'active' : ''}" data-reptab="parties">Party Balances</button>
        <button class="tab-btn ${state.reportTab === 'material' ? 'active' : ''}" data-reptab="material">Raw Material / Dana</button>
        <button class="tab-btn ${state.reportTab === 'expenses' ? 'active' : ''}" data-reptab="expenses">Expenses &amp; Staff</button>
      </div>

      ${tabHtml}
    `;

    $content.querySelectorAll('[data-reptab]').forEach((b) =>
      b.addEventListener('click', () => {
        state.reportTab = b.dataset.reptab;
        renderReports();
      })
    );
    document.getElementById('rep-apply').addEventListener('click', () => {
      state.reportFilter.from = document.getElementById('rep-from').value;
      state.reportFilter.to = document.getElementById('rep-to').value;
      renderReports();
    });
    document.getElementById('rep-month').addEventListener('click', () => {
      const now = todayStr();
      state.reportFilter.from = now.slice(0, 8) + '01';
      state.reportFilter.to = now;
      renderReports();
    });
    document.getElementById('rep-all').addEventListener('click', () => {
      state.reportFilter.from = '';
      state.reportFilter.to = '';
      renderReports();
    });
    $content.querySelectorAll('[data-open-led]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.preventDefault();
        state.selectedPartyId = Number(el.dataset.openLed);
        navigate('ledger', { partyId: state.selectedPartyId });
      })
    );

    const getReportExportData = () => {
      if (state.reportTab === 'sales') {
        return {
          title: 'SALES & PRODUCTION REPORT',
          head: [['SKU', 'Chair Model', 'Category', 'Color', 'Qty', 'Amount']],
          rows: (data.model_sales || []).map((m) => [m.sku, m.product_name, m.category_name || '-', m.color || '-', String(m.total_qty || 0), fmtRs(m.total_amount)]),
          foot: [['', 'TOTAL', '', '', String(s.total_strokes || 0), fmtRs(s.net_sales)]],
        };
      }
      if (state.reportTab === 'parties') {
        return {
          title: 'PARTY BALANCES REPORT',
          head: [['Type', 'Party', 'City', 'Bills', 'Paid/Rec', 'Balance', 'Dana Bal']],
          rows: (data.party_balances || []).map((p) => [p.party_type, p.name, p.city || '-', fmtRs(p.total_bills), fmtRs(p.total_payments), fmtRs(p.current_balance), p.party_type === 'Customer' ? `${p.material_balance_kg} kg` : '-']),
          foot: null,
        };
      }
      if (state.reportTab === 'material') {
        return {
          title: 'RAW MATERIAL / DANA REPORT',
          head: [['Party', 'Dana In (KG)', 'Used (KG)', 'Scrap (KG)', 'Remaining (KG)']],
          rows: customers.map((p) => [p.name, `${p.material_in_kg} kg`, `${p.used_kg} kg`, `${p.scrap_kg} kg`, `${p.material_balance_kg} kg`]),
          foot: null,
        };
      }
      if (state.reportTab === 'expenses') {
        return {
          title: 'EXPENSES & STAFF REPORT',
          head: [['Expense Account', 'Category', 'Entries', 'Amount']],
          rows: (data.expense_breakdown || []).map((e) => [e.account_name, e.category, String(e.tx_count || 0), fmtRs(e.total_amount)]),
          foot: [['TOTAL EXPENSES', '', '', fmtRs(s.expenses)]],
        };
      }
      return {
        title: 'PROFIT & LOSS REPORT',
        head: [['Particulars', 'Amount']],
        rows: [
          ['Molding / Job-Work Billing', fmtRs(s.jobwork_sales)],
          ['Direct Chair Sales', fmtRs(s.direct_sales)],
          ['Less: Sales Returns', `-${fmtRs(s.sales_returns)}`],
          ['Net Revenue', fmtRs(s.net_sales)],
          ['Less: Net Purchases', `-${fmtRs(s.net_purchases)}`],
          ['Gross Profit', fmtRs(s.gross_profit)],
          ['Less: Operating Expenses', `-${fmtRs(s.expenses)}`],
          ['Less: Staff Salaries & Advances', `-${fmtRs(s.staff_paid)}`],
          ['Net Profit / Surplus', fmtRs(s.net_profit)],
        ],
        foot: null,
      };
    };

    document.getElementById('rep-pdf').addEventListener('click', () => {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('PDF library still loading, please use Print -> Save as PDF');
        return;
      }
      const exp = getReportExportData();
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`STYLE MOLDED FURNITURE — ${exp.title}`, 40, 42);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`Period: ${periodLabel}   |   Printed: ${todayStr()}`, 40, 60);
      doc.autoTable({
        startY: 78,
        head: exp.head,
        body: exp.rows,
        foot: exp.foot || undefined,
        styles: { fontSize: 8.5, cellPadding: 4.5 },
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        margin: { left: 40, right: 40 },
      });
      const fileName = `${exp.title.replace(/[^a-zA-Z0-9]+/g, '_')}_${todayStr()}.pdf`;
      savePdfDoc(doc, fileName);
    });

    document.getElementById('rep-print').addEventListener('click', () => {
      const exp = getReportExportData();
      $printArea.innerHTML = `
        <div class="excel-sheet">
          <div class="excel-head">
            <div>
              <h1>STYLE MOLDED FURNITURE — ${esc(exp.title)}</h1>
              <p>Period: ${esc(periodLabel)}</p>
            </div>
            <div style="text-align:right">
              <p>Printed: ${todayStr()}</p>
            </div>
          </div>
          <table class="excel-grid">
            <thead><tr>${exp.head[0].map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>${exp.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            ${exp.foot ? `<tfoot><tr>${exp.foot[0].map((c) => `<td>${esc(c)}</td>`).join('')}</tr></tfoot>` : ''}
          </table>
        </div>
      `;
      document.body.classList.add('printing-invoice');
      triggerPrint();
      setTimeout(() => document.body.classList.remove('printing-invoice'), 500);
    });
  }

  /* ---------------- 2. ACCOUNTS ---------------- */
  async function renderAccounts() {
    const res = await api('accounts');
    state.accounts = res.accounts;
    const total = res.accounts.reduce((s, a) => s + Number(a.current_balance), 0);

    $content.innerHTML = `
      <div class="toolbar">
        <div><strong>Total Liquid Balance:</strong> <span style="color:var(--primary);font-size:18px;font-weight:700">${fmtRs(total)}</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-transfer-acc">⇄ Transfer Between Accounts</button>
          <button class="btn btn-primary" id="btn-add-acc">+ Add Account</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Cash, Bank &amp; Mobile Wallet Accounts</span></div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead>
              <tr><th>Account Name</th><th>Type</th><th>Account / IBAN #</th><th class="text-right">Opening</th><th class="text-right">Current Balance</th><th class="text-right">Action</th></tr>
            </thead>
            <tbody>
              ${res.accounts
                .map(
                  (a) => `<tr>
                    <td><strong>${esc(a.name)}</strong><div class="party-meta">${esc(a.notes)}</div></td>
                    <td><span class="badge badge-teal">${esc(a.account_type)}</span></td>
                    <td>${esc(a.account_no || '-')}</td>
                    <td class="text-right">${fmtRs(a.opening_balance)}</td>
                    <td class="text-right"><strong>${fmtRs(a.current_balance)}</strong></td>
                    <td class="text-right"><button class="btn btn-outline btn-sm" data-edit-acc="${a.id}">Edit</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Account Transfers History</span></div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Date</th><th>From Account</th><th>To Account</th><th>Notes</th><th class="text-right">Amount</th></tr></thead>
            <tbody>
              ${res.transfers
                .map(
                  (t) => `<tr><td>${esc(t.transfer_date)}</td><td>${esc(t.from_name)}</td><td>${esc(t.to_name)}</td><td>${esc(t.notes || '-')}</td><td class="text-right"><strong>${fmtRs(t.amount)}</strong></td></tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-add-acc').addEventListener('click', () => openAccountModal());
    document.getElementById('btn-transfer-acc').addEventListener('click', () => openTransferModal());
    $content.querySelectorAll('[data-edit-acc]').forEach((b) =>
      b.addEventListener('click', () => openAccountModal(state.accounts.find((x) => x.id === Number(b.dataset.editAcc))))
    );
    initDataTables($content);
  }

  /* ---------------- 3. PARTIES & LEDGERS ---------------- */
  async function renderParties() {
    const params = state.partyTab === 'All' ? {} : { type: state.partyTab };
    const res = await api('parties', { params });
    state.parties = res.parties;

    $content.innerHTML = `
      <div class="toolbar">
        <div class="tabs">
          <button class="tab-btn ${state.partyTab === 'All' ? 'active' : ''}" data-ptab="All">All Parties</button>
          <button class="tab-btn ${state.partyTab === 'Customer' ? 'active' : ''}" data-ptab="Customer">Customers</button>
          <button class="tab-btn ${state.partyTab === 'Supplier' ? 'active' : ''}" data-ptab="Supplier">Suppliers</button>
        </div>
        <button class="btn btn-primary" id="btn-add-party">+ Add Customer / Supplier</button>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="dt-table">
            <thead>
              <tr>
                <th>Party Name</th>
                <th>Type</th>
                <th>City &amp; Phone</th>
                <th class="text-right">Bills</th>
                <th class="text-right">Returns</th>
                <th class="text-right">Paid / Rec</th>
                <th class="text-right">Balance</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${res.parties
                .map(
                  (p) => `<tr>
                    <td><strong>${esc(p.name)}</strong></td>
                    <td><span class="badge ${p.party_type === 'Customer' ? 'badge-teal' : 'badge-amber'}">${esc(p.party_type)}</span></td>
                    <td>${esc(p.city)}<div class="party-meta">${esc(p.phone)}</div></td>
                    <td class="text-right">${fmtRs(p.total_bills)}</td>
                    <td class="text-right">${fmtRs(p.total_returns)}</td>
                    <td class="text-right">${fmtRs(p.total_payments)}</td>
                    <td class="text-right"><strong class="${p.current_balance > 0 ? 'amt-debit' : 'amt-credit'}">${fmtRs(p.current_balance)}</strong></td>
                    <td class="text-right" style="white-space:nowrap">
                      <button class="btn btn-primary btn-sm" data-led="${p.id}">📒 Ledger</button>
                      <button class="btn btn-outline btn-sm" data-edit-pt="${p.id}">Edit</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $content.querySelectorAll('[data-ptab]').forEach((b) =>
      b.addEventListener('click', () => {
        state.partyTab = b.dataset.ptab;
        renderParties();
      })
    );
    document.getElementById('btn-add-party').addEventListener('click', () => openPartyModal());
    $content.querySelectorAll('[data-led]').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedPartyId = Number(b.dataset.led);
        navigate('ledger', { partyId: state.selectedPartyId });
      })
    );
    $content.querySelectorAll('[data-edit-pt]').forEach((b) =>
      b.addEventListener('click', () => openPartyModal(state.parties.find((x) => x.id === Number(b.dataset.editPt))))
    );
    initDataTables($content);
  }

  async function renderLedger(partyId) {
    if (!partyId) return navigate('parties');
    const data = await api('party_ledger', {
      params: { party_id: partyId, from: state.ledgerFilter.from, to: state.ledgerFilter.to },
    });
    const p = data.party;
    const isSup = p.party_type === 'Supplier';

    $content.innerHTML = `
      <div class="toolbar no-print">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" id="led-back">← Parties</button>
          <input type="date" class="input" style="width:auto" id="led-from" value="${esc(state.ledgerFilter.from)}" />
          <input type="date" class="input" style="width:auto" id="led-to" value="${esc(state.ledgerFilter.to)}" />
          <button class="btn btn-outline btn-sm" id="led-apply">Filter</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" id="led-copy">📋 Copy WhatsApp</button>
          <button class="btn btn-outline btn-sm" id="led-img">🖼️ Image Preview</button>
          <button class="btn btn-outline btn-sm" id="led-share">📤 Share PDF</button>
          <button class="btn btn-outline btn-sm" id="led-pdf">📄 Download PDF</button>
          <button class="btn btn-outline btn-sm" id="led-print">🖨️ Print Ledger</button>
          <button class="btn btn-outline btn-sm" id="led-pay">${isSup ? '+ Pay Supplier' : '+ Recovery'}</button>
          ${!isSup ? `<button class="btn btn-outline btn-sm" id="led-rcv">+ Receiving Slip</button>` : ''}
          <button class="btn btn-primary btn-sm" id="led-bill">${isSup ? '+ Purchase Bill' : '+ Sale Bill'}</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <div class="card-title">${esc(p.name)} <span class="badge ${isSup ? 'badge-amber' : 'badge-teal'}">${esc(p.party_type)}</span></div>
            <div class="party-meta">${esc(p.city)} ${p.phone ? '• ' + esc(p.phone) : ''} ${p.address ? '• ' + esc(p.address) : ''}</div>
            ${!isSup && data.material_summary ? `<div class="party-meta" style="margin-top:4px">⚖️ Dana In: <strong>${data.material_summary.material_in_kg} kg</strong> • Used: <strong>${data.material_summary.used_kg} kg</strong> • Scrap: <strong>${data.material_summary.scrap_kg} kg</strong> • Remaining: <strong style="color:var(--primary)">${data.material_summary.balance_kg} kg</strong>${(data.material_summary.pipes_in > 0 || data.material_summary.pipes_used > 0) ? `<br>🔩 Pipes In: <strong>${data.material_summary.pipes_in} pcs</strong> • Used: <strong>${data.material_summary.pipes_used} pcs</strong> • Remaining: <strong style="color:var(--primary)">${data.material_summary.pipes_balance} pcs</strong>` : ''}</div>` : ''}
          </div>
          <div style="text-align:right">
            <div class="kpi-label">${isSup ? 'Payable Balance' : 'Receivable Balance'}</div>
            <div class="kpi-value" style="font-size:20px;color:${data.closing_balance > 0 ? 'var(--danger)' : 'var(--success)'}">${fmtRs(data.closing_balance)}</div>
          </div>
        </div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead>
              <tr><th>Date</th><th>Ref</th><th>Particulars</th><th class="text-right">Debit (Bill)</th><th class="text-right">Credit (Pay / Return)</th><th class="text-right">Balance</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>-</td><td>OPENING</td><td>Brought Forward / Opening Balance</td>
                <td class="text-right">-</td><td class="text-right">-</td>
                <td class="text-right"><strong>${fmtRs(data.brought_forward)}</strong></td>
              </tr>
              ${data.entries
                .map(
                  (e) => `<tr>
                    <td>${esc(e.tx_date)}</td>
                    <td><span class="badge ${e.type === 'bill' ? 'badge-teal' : e.type === 'return' ? 'badge-amber' : 'badge-green'}">${esc(e.ref)}</span></td>
                    <td>${esc(e.particulars || '')}${e.notes ? `<div class="party-meta">${esc(e.notes)}</div>` : ''}</td>
                    <td class="text-right amt-debit">${e.debit > 0 ? fmtRs(e.debit) : '-'}</td>
                    <td class="text-right amt-credit">${e.credit > 0 ? fmtRs(e.credit) : '-'}</td>
                    <td class="text-right"><strong>${fmtRs(e.balance)}</strong></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('led-back').addEventListener('click', () => navigate('parties'));
    document.getElementById('led-apply').addEventListener('click', () => {
      state.ledgerFilter.from = document.getElementById('led-from').value;
      state.ledgerFilter.to = document.getElementById('led-to').value;
      renderLedger(partyId);
    });
    const buildLedgerPdf = () => {
      if (!window.jspdf || !window.jspdf.jsPDF) {
        showToast('PDF library still loading, please try Print -> Save as PDF');
        return null;
      }
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
      const period = (state.ledgerFilter.from || state.ledgerFilter.to)
        ? `Period: ${state.ledgerFilter.from || 'Start'} to ${state.ledgerFilter.to || 'Today'}`
        : 'All Transactions (Start to End)';

      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`STYLE MOLDED FURNITURE - ${isSup ? 'SUPPLIER' : 'PARTY'} LEDGER`, 40, 42);

      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      const partyMeta = [p.name, p.party_type, p.city, p.phone].filter(Boolean).join(' • ');
      doc.text(partyMeta, 40, 60);
      doc.text(`${period}   |   Printed: ${todayStr()}`, 40, 75);

      let startY = 92;
      if (!isSup && data.material_summary) {
        const ms = data.material_summary;
        doc.setFontSize(9);
        doc.text(`Dana In: ${ms.material_in_kg} kg   |   Used: ${ms.used_kg} kg   |   Scrap: ${ms.scrap_kg} kg   |   Remaining: ${ms.balance_kg} kg`, 40, 90);
        startY = 104;
      }

      const bodyRows = [
        ['-', 'OPENING', 'Brought Forward / Opening Balance', '-', '-', fmtRs(data.brought_forward)],
        ...data.entries.map((e) => [
          e.tx_date || '',
          e.ref || '',
          (e.particulars || '') + (e.notes ? ` — ${e.notes}` : ''),
          e.debit > 0 ? fmtRs(e.debit) : '-',
          e.credit > 0 ? fmtRs(e.credit) : '-',
          fmtRs(e.balance),
        ]),
      ];

      doc.autoTable({
        startY,
        head: [['Date', 'Ref', 'Particulars', 'Debit', 'Credit', 'Balance']],
        body: bodyRows,
        foot: [[`TOTAL (${data.entries.length} entries)`, '', '', fmtRs(data.total_debit), fmtRs(data.total_credit), fmtRs(data.closing_balance)]],
        styles: { fontSize: 8.5, cellPadding: 4, overflow: 'linebreak' },
        headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
        footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 62 },
          1: { cellWidth: 68 },
          3: { halign: 'right', cellWidth: 68 },
          4: { halign: 'right', cellWidth: 68 },
          5: { halign: 'right', cellWidth: 74 },
        },
        margin: { left: 40, right: 40 },
      });

      const safeName = (p.name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
      const fileName = `${safeName}_Ledger_${todayStr()}.pdf`;
      return { doc, fileName };
    };

    document.getElementById('led-pdf').addEventListener('click', () => {
      const res = buildLedgerPdf();
      if (!res) return;
      savePdfDoc(res.doc, res.fileName);
    });

    document.getElementById('led-share').addEventListener('click', async () => {
      const txt = `*Style Molded Furniture - ${p.party_type} Ledger*\nParty: ${p.name}\nTotal Bills: ${fmtRs(data.total_debit)}\nTotal Paid/Returned: ${fmtRs(data.total_credit)}\n*Balance: ${fmtRs(data.closing_balance)}*`;
      const res = buildLedgerPdf();
      if (!res) return;
      await sharePdfDoc(res.doc, res.fileName, `${p.name} - Ledger`, txt);
    });

    const buildLedgerHtml = () => {
      const period = (state.ledgerFilter.from || state.ledgerFilter.to)
        ? `Period: ${state.ledgerFilter.from || 'Start'} to ${state.ledgerFilter.to || 'Today'}`
        : 'All Transactions';
      return `
        <div class="excel-sheet">
          <div class="excel-head">
            <div>
              <h1>STYLE MOLDED FURNITURE — ${isSup ? 'SUPPLIER' : 'PARTY'} LEDGER</h1>
              <p>${esc(p.name)} (${esc(p.party_type)}) ${p.city ? '• ' + esc(p.city) : ''} ${p.phone ? '• ' + esc(p.phone) : ''}</p>
            </div>
            <div style="text-align:right">
              <div><strong>${period}</strong></div>
              <p>Printed: ${todayStr()}</p>
            </div>
          </div>
          <table class="excel-grid">
            <thead>
              <tr>
                <th>Date</th>
                <th>Ref</th>
                <th>Particulars</th>
                <th class="text-right">Debit</th>
                <th class="text-right">Credit</th>
                <th class="text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="excel-nowrap">-</td>
                <td class="excel-nowrap">OPENING</td>
                <td>Brought Forward / Opening Balance</td>
                <td class="text-right excel-nowrap">-</td>
                <td class="text-right excel-nowrap">-</td>
                <td class="text-right excel-nowrap"><strong>${fmtRs(data.brought_forward)}</strong></td>
              </tr>
              ${data.entries
                .map(
                  (e) => `<tr>
                    <td class="excel-nowrap">${esc(e.tx_date)}</td>
                    <td class="excel-nowrap">${esc(e.ref)}</td>
                    <td>${esc(e.particulars || '')}${e.notes ? ' — ' + esc(e.notes) : ''}</td>
                    <td class="text-right excel-nowrap">${e.debit > 0 ? fmtRs(e.debit) : '-'}</td>
                    <td class="text-right excel-nowrap">${e.credit > 0 ? fmtRs(e.credit) : '-'}</td>
                    <td class="text-right excel-nowrap"><strong>${fmtRs(e.balance)}</strong></td>
                  </tr>`
                )
                .join('')}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="3">TOTAL (${data.entries.length} entries)</td>
                <td class="text-right excel-nowrap">${fmtRs(data.total_debit)}</td>
                <td class="text-right excel-nowrap">${fmtRs(data.total_credit)}</td>
                <td class="text-right excel-nowrap">${fmtRs(data.closing_balance)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      `;
    };

    const printLedgerNow = () => {
      $printArea.innerHTML = buildLedgerHtml();
      const prevTitle = document.title;
      const safeName = (p.name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_');
      document.title = `${safeName}_Ledger_${todayStr()}`;
      document.body.classList.add('printing-invoice');
      triggerPrint();
      setTimeout(() => {
        document.body.classList.remove('printing-invoice');
        document.title = prevTitle;
      }, 500);
    };

    document.getElementById('led-img').addEventListener('click', () => {
      const safeName = (p.name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_');
      const txt = `*Style Molded Furniture - ${p.party_type} Ledger*\nParty: ${p.name}\nBalance: ${fmtRs(data.closing_balance)}`;
      openImagePreviewModal({
        title: `${p.name} — Ledger Image`,
        fileName: `${safeName}_Ledger_${todayStr()}.png`,
        shareText: txt,
        htmlContent: buildLedgerHtml(),
        onPrint: printLedgerNow,
        onPdf: () => { const r = buildLedgerPdf(); if (r) savePdfDoc(r.doc, r.fileName); },
      });
    });

    document.getElementById('led-print').addEventListener('click', printLedgerNow);
    document.getElementById('led-pay').addEventListener('click', () => openPaymentModal(isSup ? 'SupplierPayment' : 'Recovery', partyId));
    document.getElementById('led-rcv')?.addEventListener('click', () => navigate('new_receiving', { partyId }));
    document.getElementById('led-bill').addEventListener('click', () => navigate('new_bill', { billType: isSup ? 'Purchase' : 'JobWork', partyId }));
    document.getElementById('led-copy').addEventListener('click', async () => {
      const txt = `*Style Molded Furniture - ${p.party_type} Ledger*\nParty: ${p.name}\nTotal Bills: ${fmtRs(data.total_debit)}\nTotal Paid/Returned: ${fmtRs(data.total_credit)}\n*Balance: ${fmtRs(data.closing_balance)}*`;
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Copied for WhatsApp!');
      } catch {
        showToast('Copy failed');
      }
    });
    initDataTables($content);
  }

  /* ---------------- 4. BILLS & RETURNS ---------------- */
  async function renderBills() {
    const params = state.billTab === 'All' ? {} : { type: state.billTab };
    const res = await api('bills', { params });

    $content.innerHTML = `
      <div class="toolbar">
        <div class="tabs">
          <button class="tab-btn ${state.billTab === 'All' ? 'active' : ''}" data-btab="All">All Bills</button>
          <button class="tab-btn ${state.billTab === 'JobWork' ? 'active' : ''}" data-btab="JobWork">Molding (Job-Work)</button>
          <button class="tab-btn ${state.billTab === 'Sale' ? 'active' : ''}" data-btab="Sale">Sales Bills</button>
          <button class="tab-btn ${state.billTab === 'Purchase' ? 'active' : ''}" data-btab="Purchase">Purchase Bills</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-new-purchase">+ Purchase Bill</button>
          <button class="btn btn-primary" id="btn-new-sale">+ Molding / Job-Work Bill</button>
        </div>
      </div>

      <div class="card">
        <div class="table-wrap">
          <table class="dt-table">
            <thead>
              <tr><th>Bill #</th><th>Type</th><th>Date</th><th>Party</th><th>Items</th><th class="text-right">Total</th><th class="text-right">Returns</th><th class="text-right">Actions</th></tr>
            </thead>
            <tbody>
              ${res.bills
                .map(
                  (b) => `<tr>
                    <td><strong>${esc(b.bill_no)}</strong></td>
                    <td><span class="badge ${b.bill_type === 'Sale' ? 'badge-teal' : 'badge-amber'}">${esc(b.bill_type)}</span></td>
                    <td>${esc(b.bill_date)}</td>
                    <td><strong>${esc(b.party_name)}</strong><div class="party-meta">${esc(b.party_city)}</div></td>
                    <td>${b.items.map((it) => `${esc(it.product_name)} × <strong>${it.qty}</strong>`).join('<br>')}</td>
                    <td class="text-right"><strong>${fmtRs(b.total_amount)}</strong></td>
                    <td class="text-right">${b.returned_amount > 0 ? `<span class="badge badge-red">-${fmtRs(b.returned_amount)}</span>` : '-'}</td>
                    <td class="text-right" style="white-space:nowrap">
                      <button class="btn btn-outline btn-sm" data-img-bill="${b.id}">🖼️ Image</button>
                      <button class="btn btn-outline btn-sm" data-edit-bill="${b.id}">✏️ Edit</button>
                      <button class="btn btn-outline btn-sm" data-print-bill="${b.id}">🖨️ Print</button>
                      <button class="btn btn-outline btn-sm" data-ret-bill="${b.id}">↩ Return</button>
                      <button class="btn btn-danger btn-sm" data-del-bill="${b.id}">Del</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    $content.querySelectorAll('[data-btab]').forEach((b) =>
      b.addEventListener('click', () => {
        state.billTab = b.dataset.btab;
        renderBills();
      })
    );
    document.getElementById('btn-new-sale').addEventListener('click', () => navigate('new_bill', { billType: 'JobWork' }));
    document.getElementById('btn-new-purchase').addEventListener('click', () => navigate('new_bill', { billType: 'Purchase' }));

    $content.querySelectorAll('[data-img-bill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const b = res.bills.find((x) => x.id === Number(btn.dataset.imgBill));
        if (!b) return;
        const txt = `*Style Molded Furniture - ${b.bill_no}*\nParty: ${b.party_name}\nDate: ${b.bill_date}\n*Total: ${fmtRs(b.total_amount)}*`;
        openImagePreviewModal({
          title: `${b.bill_no} — Bill Image`,
          fileName: `${b.bill_no}_${(b.party_name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_')}.png`,
          shareText: txt,
          htmlContent: buildBillHtml(b),
          onPrint: () => printBill(b),
        });
      })
    );
    $content.querySelectorAll('[data-edit-bill]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const b = res.bills.find((x) => x.id === Number(btn.dataset.editBill));
        if (b) navigate('new_bill', { editBill: b, billType: b.bill_type, partyId: b.party_id });
      })
    );
    $content.querySelectorAll('[data-print-bill]').forEach((btn) =>
      btn.addEventListener('click', () => printBill(res.bills.find((x) => x.id === Number(btn.dataset.printBill))))
    );
    $content.querySelectorAll('[data-ret-bill]').forEach((btn) =>
      btn.addEventListener('click', () => openReturnModal(res.bills.find((x) => x.id === Number(btn.dataset.retBill))))
    );
    $content.querySelectorAll('[data-del-bill]').forEach((btn) =>
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this bill and reverse stock?')) return;
        await api('delete_bill', { method: 'POST', body: { id: Number(btn.dataset.delBill) } });
        showToast('Bill deleted');
        renderBills();
      })
    );
    initDataTables($content);
  }

  function buildBillHtml(b) {
    const netAfterReturn = Number(b.total_amount) - Number(b.returned_amount || 0);
    const itemsWt = Number(b.weight_kg || 0);
    const scrapWt = Number(b.scrap_kg || 0);
    const totalWtOut = Number((itemsWt + scrapWt).toFixed(2));
    const hasRowWt = (b.items || []).some((it) => Number(it.avg_weight_kg || 0) > 0 || Number(it.row_weight_kg || 0) > 0);
    return `
      <div class="excel-sheet">
        <div class="excel-head">
          <div>
            <h1>STYLE MOLDED FURNITURE</h1>
            <p>Plastic Chairs Manufacturing &amp; Wholesale</p>
          </div>
          <div style="text-align:right">
            <div><strong>${b.bill_type === 'JobWork' ? 'MOLDING / JOB-WORK BILL' : (b.bill_type === 'Sale' ? 'SALES INVOICE' : 'PURCHASE BILL')}: ${esc(b.bill_no)}</strong></div>
            <p>Date: ${esc(b.bill_date)}</p>
          </div>
        </div>
        <div class="excel-meta">
          <div>
            <strong>${b.bill_type === 'Purchase' ? 'Supplier:' : 'Party / Client:'}</strong> ${esc(b.party_name)}
            ${b.party_city ? ' (' + esc(b.party_city) + ')' : ''}
            ${b.party_phone ? ' • ' + esc(b.party_phone) : ''}
            ${b.party_address ? '<br>' + esc(b.party_address) : ''}
          </div>
          <div style="text-align:right">
            ${totalWtOut > 0 ? `<div><strong>Items Wt:</strong> ${itemsWt} kg ${scrapWt > 0 ? `• <strong>Scrap:</strong> ${scrapWt} kg` : ''} • <strong>Total Weight Out:</strong> ${totalWtOut} kg</div>` : ''}
            ${Number(b.pipes_used || 0) > 0 ? `<div><strong>Pipes Used:</strong> ${b.pipes_used} pcs</div>` : ''}
            ${b.notes ? `<div><strong>Notes / Bilty:</strong> ${esc(b.notes)}</div>` : ''}
          </div>
        </div>
        <table class="excel-grid">
          <thead>
            <tr>
              <th>#</th>
              <th>SKU</th>
              <th>Chair Model / Item</th>
              <th class="text-right">${b.bill_type === 'JobWork' ? 'Strokes / Pcs' : 'Qty'}</th>
              ${hasRowWt ? '<th class="text-right">Avg Wt (KG)</th><th class="text-right">Total Wt (KG)</th>' : ''}
              <th class="text-right">${b.bill_type === 'JobWork' ? 'Per-Stroke Rate' : 'Rate'}</th>
              <th class="text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${b.items
              .map(
                (it, i) => `<tr>
                  <td class="excel-nowrap">${i + 1}</td>
                  <td class="excel-nowrap">${esc(it.sku)}</td>
                  <td>${esc(it.product_name)} (${esc(it.color)})</td>
                  <td class="text-right excel-nowrap">${it.qty}</td>
                  ${hasRowWt ? `<td class="text-right excel-nowrap">${Number(it.avg_weight_kg || 0) > 0 ? Number(it.avg_weight_kg) : '-'}</td><td class="text-right excel-nowrap">${Number(it.row_weight_kg || 0) > 0 ? Number(it.row_weight_kg) + ' kg' : '-'}</td>` : ''}
                  <td class="text-right excel-nowrap">${fmtRs(it.unit_price)}</td>
                  <td class="text-right excel-nowrap">${fmtRs(it.line_total)}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
        <div class="excel-totals">
          ${totalWtOut > 0 ? `<div><span>Items Weight:</span><span>${itemsWt} kg</span></div>` : ''}
          ${scrapWt > 0 ? `<div><span>Scrap / Waste:</span><span>${scrapWt} kg</span></div>` : ''}
          ${totalWtOut > 0 ? `<div><span><strong>Total Weight Out:</strong></span><span><strong>${totalWtOut} kg</strong></span></div>` : ''}
          ${Number(b.pipes_used || 0) > 0 ? `<div><span>Pipes Used:</span><span>${b.pipes_used} pcs</span></div>` : ''}
          <div><span>Subtotal:</span><span>${fmtRs(b.subtotal)}</span></div>
          <div><span>Discount:</span><span>-${fmtRs(b.discount)}</span></div>
          <div><span>Bill Total:</span><span>${fmtRs(b.total_amount)}</span></div>
          ${b.returned_amount > 0 ? `<div><span>Returns:</span><span>-${fmtRs(b.returned_amount)}</span></div>` : ''}
          <div class="grand"><span>Net Payable:</span><span>${fmtRs(netAfterReturn)}</span></div>
        </div>
        <div class="excel-sigs">
          <div>Receiver Signature</div>
          <div>Authorized Signature</div>
        </div>
      </div>
    `;
  }

  function printBill(b) {
    if (!b) return;
    $printArea.innerHTML = buildBillHtml(b);
    document.body.classList.add('printing-invoice');
    triggerPrint();
    setTimeout(() => document.body.classList.remove('printing-invoice'), 500);
  }

  /* ---------------- 5. RECOVERIES & PAYMENTS ---------------- */
  async function renderPayments() {
    const res = await api('payments');
    $content.innerHTML = `
      <div class="toolbar">
        <div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-sup-pay">+ Pay Supplier</button>
          <button class="btn btn-primary" id="btn-cust-rec">+ Customer Recovery</button>
        </div>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Date</th><th>Type</th><th>Party</th><th>Account</th><th>Ref / Notes</th><th class="text-right">Amount</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              ${res.payments
                .map(
                  (p) => `<tr>
                    <td>${esc(p.payment_date)}</td>
                    <td><span class="badge ${p.payment_type === 'Recovery' ? 'badge-green' : 'badge-amber'}">${esc(p.payment_type)}</span></td>
                    <td><strong>${esc(p.party_name)}</strong></td>
                    <td>${esc(p.account_name)}</td>
                    <td>${esc(p.reference_no || '-')}${p.notes ? `<div class="party-meta">${esc(p.notes)}</div>` : ''}</td>
                    <td class="text-right"><strong>${fmtRs(p.amount)}</strong></td>
                    <td class="text-right"><button class="btn btn-danger btn-sm" data-del-pay="${p.id}">Del</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-cust-rec').addEventListener('click', () => openPaymentModal('Recovery'));
    document.getElementById('btn-sup-pay').addEventListener('click', () => openPaymentModal('SupplierPayment'));
    $content.querySelectorAll('[data-del-pay]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this payment entry?')) return;
        await api('delete_payment', { method: 'POST', body: { id: Number(b.dataset.delPay) } });
        showToast('Payment deleted');
        renderPayments();
      })
    );
    initDataTables($content);
  }

  /* ---------------- 5B. RAW MATERIAL & SCRAP (KG / BAGS) ---------------- */
  async function renderRawMaterial() {
    const res = await api('raw_materials');
    state.rawMaterialItems = res.items || [];
    state.units = res.units || [];
    const slips = res.slips || [];
    $content.innerHTML = `
      <div class="toolbar">
        <div class="tabs">
          <button class="tab-btn ${state.rmTab === 'entries' ? 'active' : ''}" data-rmtab="entries">Balances &amp; Entries</button>
          <button class="tab-btn ${state.rmTab === 'slips' ? 'active' : ''}" data-rmtab="slips">Receiving Slips (${slips.length})</button>
          <button class="tab-btn ${state.rmTab === 'catalog' ? 'active' : ''}" data-rmtab="catalog">Saved Raw Materials (${state.rawMaterialItems.length})</button>
          <button class="tab-btn ${state.rmTab === 'units' ? 'active' : ''}" data-rmtab="units">Units (1 Bag = ? KG) (${state.units.length})</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-add-unit">+ Add Unit</button>
          <button class="btn btn-outline" id="btn-rm-catalog">+ Save Raw Material</button>
          <button class="btn btn-outline" id="btn-scrap-out">+ Scrap / Waste Out (KG)</button>
          <button class="btn btn-outline" id="btn-mat-in">+ Quick Material In</button>
          <button class="btn btn-primary" id="btn-new-rcv">+ Receiving Slip (Gate Pass)</button>
        </div>
      </div>

      ${
        state.rmTab === 'slips'
          ? `<div class="card">
              <div class="card-header"><span class="card-title">Material Receiving Slips / Gate Passes</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Slip #</th><th>Date</th><th>Party / Client</th><th>Vehicle / Bilty</th><th>Items (Dana / Color)</th><th class="text-right">Total Weight</th><th class="text-right">Action</th></tr></thead>
                  <tbody>
                    ${slips
                      .map(
                        (s) => `<tr>
                          <td><strong>${esc(s.slip_no)}</strong></td>
                          <td>${esc(s.slip_date)}</td>
                          <td><strong>${esc(s.party_name)}</strong><div class="party-meta">${esc(s.party_city || '')}</div></td>
                          <td>${esc(s.vehicle_no || '-')}</td>
                          <td>${(s.items || []).map((it) => `<span class="ss-tag" style="margin:2px 2px 2px 0">${esc(it.material_name)}${it.color ? ' (' + esc(it.color) + ')' : ''}: ${it.weight_kg} kg</span>`).join('')}</td>
                          <td class="text-right"><strong class="amt-credit">${Number(s.total_weight_kg || 0)} kg</strong></td>
                          <td class="text-right" style="white-space:nowrap">
                            <button class="btn btn-outline btn-sm" data-img-slip="${s.id}">🖼️ Image</button>
                            <button class="btn btn-outline btn-sm" data-print-slip="${s.id}">🖨️ Print</button>
                            <button class="btn btn-outline btn-sm" data-pdf-slip="${s.id}">📄 PDF</button>
                            <button class="btn btn-danger btn-sm" data-del-slip="${s.id}">Del</button>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : state.rmTab === 'units'
          ? `<div class="card">
              <div class="card-header"><span class="card-title">Unit Management (e.g. 1 Bag = 25 KG)</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Unit Name</th><th>Short Code</th><th class="text-right">KG per 1 Unit</th><th class="text-right">Actions</th></tr></thead>
                  <tbody>
                    ${state.units
                      .map(
                        (u) => `<tr>
                          <td><strong>${esc(u.name)}</strong></td>
                          <td><span class="ss-tag">${esc(u.short_code)}</span></td>
                          <td class="text-right"><strong>1 ${esc(u.short_code)} = ${Number(u.kg_per_unit)} kg</strong></td>
                          <td class="text-right" style="white-space:nowrap">
                            <button class="btn btn-outline btn-sm" data-edit-unit="${u.id}">Edit</button>
                            <button class="btn btn-danger btn-sm" data-del-unit="${u.id}">Del</button>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : state.rmTab === 'catalog'
          ? `<div class="card">
              <div class="card-header"><span class="card-title">Saved Raw Materials Catalog (Name &amp; Category)</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Material Name</th><th>Category</th><th>Tracking</th><th class="text-right">Actions</th></tr></thead>
                  <tbody>
                    ${state.rawMaterialItems
                      .map(
                        (it) => `<tr>
                          <td><strong>${esc(it.name)}</strong></td>
                          <td><span class="ss-tag">${esc(it.category)}</span></td>
                          <td><span class="badge ${it.tracking_type === 'Piece' ? 'badge-amber' : 'badge-teal'}">${it.tracking_type === 'Piece' ? 'Pieces (Pcs)' : 'Weight (KG)'}</span></td>
                          <td class="text-right" style="white-space:nowrap">
                            <button class="btn btn-outline btn-sm" data-edit-rmi="${it.id}">Edit</button>
                            <button class="btn btn-danger btn-sm" data-del-rmi="${it.id}">Del</button>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : `<div class="card">
              <div class="card-header"><span class="card-title">Party-Wise Raw Material (Dana) Balance</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Party / Client</th><th class="text-right">Dana In (KG)</th><th class="text-right">Used (KG)</th><th class="text-right">Scrap (KG)</th><th class="text-right">Remaining Dana</th><th class="text-right">Pipes Bal (Pcs)</th><th class="text-right">Quick Entry</th></tr></thead>
                  <tbody>
                    ${res.summary
                      .map(
                        (s) => `<tr>
                          <td><strong>${esc(s.name)}</strong><div class="party-meta">${esc(s.city)}</div></td>
                          <td class="text-right amt-credit">${s.material_in_kg} kg</td>
                          <td class="text-right">${s.used_kg} kg</td>
                          <td class="text-right amt-debit">${s.scrap_kg} kg</td>
                          <td class="text-right"><strong>${s.balance_kg} kg</strong></td>
                          <td class="text-right"><strong>${Number(s.pipes_balance || 0)} pcs</strong><div class="party-meta">In: ${Number(s.pipes_in || 0)} • Used: ${Number(s.pipes_used || 0)}</div></td>
                          <td class="text-right" style="white-space:nowrap">
                            <button class="btn btn-outline btn-sm" data-rm-in="${s.id}">+ In</button>
                            <button class="btn btn-outline btn-sm" data-rm-sc="${s.id}">+ Scrap</button>
                          </td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><span class="card-title">Raw Material &amp; Scrap Entries</span></div>
              <div class="table-wrap">
                <table class="dt-table">
                  <thead><tr><th>Date</th><th>Type</th><th>Party</th><th>Material</th><th class="text-right">Qty / Unit</th><th class="text-right">Weight (KG)</th><th>Notes</th><th class="text-right">Action</th></tr></thead>
                  <tbody>
                    ${res.entries
                      .map(
                        (e) => `<tr>
                          <td>${esc(e.entry_date)}</td>
                          <td><span class="badge ${e.entry_type === 'MaterialIn' ? 'badge-green' : 'badge-amber'}">${e.entry_type === 'MaterialIn' ? 'Material In' : 'Scrap Out'}</span></td>
                          <td><strong>${esc(e.party_name)}</strong></td>
                          <td><span class="ss-tag">${esc(e.material_name)}${e.color ? ' (' + esc(e.color) + ')' : ''}</span>${e.slip_no ? `<div class="party-meta">${esc(e.slip_no)}</div>` : ''}</td>
                          <td class="text-right">${e.tracking_type === 'Piece' ? `<strong>${Number(e.unit_qty || 0)} pcs</strong>` : (e.unit_qty > 0 && e.unit_name ? `${e.unit_qty} × ${esc(e.unit_name)}` : (e.bags || '-'))}</td>
                          <td class="text-right"><strong>${e.tracking_type === 'Piece' && Number(e.weight_kg) === 0 ? '-' : e.weight_kg + ' kg'}</strong></td>
                          <td>${esc(e.notes || '-')}</td>
                          <td class="text-right"><button class="btn btn-danger btn-sm" data-del-rm="${e.id}">Del</button></td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
      }
    `;
    $content.querySelectorAll('[data-rmtab]').forEach((b) =>
      b.addEventListener('click', () => {
        state.rmTab = b.dataset.rmtab;
        renderRawMaterial();
      })
    );
    document.getElementById('btn-add-unit').addEventListener('click', () => openUnitModal());
    document.getElementById('btn-rm-catalog').addEventListener('click', () => openRawMaterialItemModal());
    document.getElementById('btn-mat-in').addEventListener('click', () => openRawMaterialModal('MaterialIn'));
    document.getElementById('btn-new-rcv').addEventListener('click', () => navigate('new_receiving'));
    document.getElementById('btn-scrap-out').addEventListener('click', () => openRawMaterialModal('ScrapOut'));
    $content.querySelectorAll('[data-img-slip]').forEach((b) =>
      b.addEventListener('click', () => {
        const s = slips.find((x) => x.id === Number(b.dataset.imgSlip));
        if (!s) return;
        const txt = `*Style Molded Furniture - Receiving Slip ${s.slip_no}*\nParty: ${s.party_name}\nDate: ${s.slip_date}\nTotal Weight: ${s.total_weight_kg} kg`;
        openImagePreviewModal({
          title: `${s.slip_no} — Gate Pass Image`,
          fileName: `${s.slip_no}_${(s.party_name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_')}.png`,
          shareText: txt,
          htmlContent: buildSlipHtml(s),
          onPrint: () => printReceivingSlip(s),
          onPdf: () => downloadReceivingSlipPdf(s),
        });
      })
    );
    $content.querySelectorAll('[data-print-slip]').forEach((b) =>
      b.addEventListener('click', () => printReceivingSlip(slips.find((x) => x.id === Number(b.dataset.printSlip))))
    );
    $content.querySelectorAll('[data-pdf-slip]').forEach((b) =>
      b.addEventListener('click', () => downloadReceivingSlipPdf(slips.find((x) => x.id === Number(b.dataset.pdfSlip))))
    );
    $content.querySelectorAll('[data-del-slip]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this receiving slip and all its material entries?')) return;
        await api('delete_receiving_slip', { method: 'POST', body: { id: Number(b.dataset.delSlip) } });
        showToast('Receiving slip deleted');
        renderRawMaterial();
      })
    );
    $content.querySelectorAll('[data-rm-in]').forEach((b) =>
      b.addEventListener('click', () => openRawMaterialModal('MaterialIn', Number(b.dataset.rmIn)))
    );
    $content.querySelectorAll('[data-rm-sc]').forEach((b) =>
      b.addEventListener('click', () => openRawMaterialModal('ScrapOut', Number(b.dataset.rmSc)))
    );
    $content.querySelectorAll('[data-del-rm]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this raw material entry?')) return;
        await api('delete_raw_material', { method: 'POST', body: { id: Number(b.dataset.delRm) } });
        showToast('Entry deleted');
        renderRawMaterial();
      })
    );
    $content.querySelectorAll('[data-edit-rmi]').forEach((b) =>
      b.addEventListener('click', () => openRawMaterialItemModal(state.rawMaterialItems.find((x) => x.id === Number(b.dataset.editRmi))))
    );
    $content.querySelectorAll('[data-del-rmi]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this saved raw material?')) return;
        await api('delete_raw_material_item', { method: 'POST', body: { id: Number(b.dataset.delRmi) } });
        showToast('Raw material deleted');
        renderRawMaterial();
      })
    );
    $content.querySelectorAll('[data-edit-unit]').forEach((b) =>
      b.addEventListener('click', () => openUnitModal(state.units.find((x) => x.id === Number(b.dataset.editUnit))))
    );
    $content.querySelectorAll('[data-del-unit]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this unit?')) return;
        await api('delete_unit', { method: 'POST', body: { id: Number(b.dataset.delUnit) } });
        showToast('Unit deleted');
        renderRawMaterial();
      })
    );
    initDataTables($content);
  }

  function buildSlipHtml(s) {
    return `
      <div class="excel-sheet">
        <div class="excel-head">
          <div>
            <h1>STYLE MOLDED FURNITURE</h1>
            <p>Plastic Chairs Molding &amp; Factory ERP</p>
          </div>
          <div style="text-align:right">
            <div><strong>RAW MATERIAL RECEIVING SLIP / GATE PASS: ${esc(s.slip_no)}</strong></div>
            <p>Date: ${esc(s.slip_date)}${s.vehicle_no ? ' • Vehicle/Bilty: ' + esc(s.vehicle_no) : ''}</p>
          </div>
        </div>
        <div class="excel-meta">
          <strong>Received From (Party):</strong> ${esc(s.party_name)}
          ${s.party_city ? ' • ' + esc(s.party_city) : ''}
          ${s.party_phone ? ' • ' + esc(s.party_phone) : ''}
          ${s.party_address ? '<br>Address: ' + esc(s.party_address) : ''}
        </div>
        <table class="excel-grid">
          <thead>
            <tr>
              <th>#</th>
              <th>Material / Dana</th>
              <th>Color / Shade</th>
              <th>Unit</th>
              <th class="text-right">Qty / Units</th>
              <th class="text-right">Weight (KG)</th>
            </tr>
          </thead>
          <tbody>
            ${(s.items || [])
              .map(
                (it, idx) => `<tr>
                  <td class="excel-nowrap">${idx + 1}</td>
                  <td>${esc(it.material_name)}</td>
                  <td>${esc(it.color || '-')}</td>
                  <td>${esc(it.unit_name || 'KG')}</td>
                  <td class="text-right excel-nowrap">${Number(it.unit_qty || 0)}</td>
                  <td class="text-right excel-nowrap"><strong>${Number(it.weight_kg || 0)} kg</strong></td>
                </tr>`
              )
              .join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4">TOTAL (${(s.items || []).length} items)</td>
              <td class="text-right excel-nowrap">${Number(s.total_units || 0)}</td>
              <td class="text-right excel-nowrap">${Number(s.total_weight_kg || 0)} kg</td>
            </tr>
          </tfoot>
        </table>
        ${s.notes ? `<div style="margin-top:8px;font-size:11px"><strong>Notes / Remarks:</strong> ${esc(s.notes)}</div>` : ''}
        <div class="excel-sign">
          <span>Storekeeper / Gate Signature</span>
          <span>Party / Driver Signature</span>
        </div>
      </div>
    `;
  }

  function printReceivingSlip(s) {
    if (!s) return;
    $printArea.innerHTML = buildSlipHtml(s);
    const prevTitle = document.title;
    document.title = `${(s.slip_no || 'Receiving_Slip').replace(/[^a-zA-Z0-9_-]+/g, '_')}`;
    document.body.classList.add('printing-invoice');
    triggerPrint();
    setTimeout(() => {
      document.body.classList.remove('printing-invoice');
      document.title = prevTitle;
    }, 500);
  }

  function downloadReceivingSlipPdf(s) {
    if (!s) return;
    if (!window.jspdf || !window.jspdf.jsPDF) {
      showToast('PDF library still loading, please use Print -> Save as PDF');
      return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('STYLE MOLDED FURNITURE — RECEIVING SLIP / GATE PASS', 40, 42);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Slip #: ${s.slip_no}   |   Date: ${s.slip_date}${s.vehicle_no ? '   |   Vehicle/Bilty: ' + s.vehicle_no : ''}`, 40, 60);
    doc.text(`Party: ${s.party_name}${s.party_city ? ' (' + s.party_city + ')' : ''}${s.party_phone ? ' • ' + s.party_phone : ''}`, 40, 75);

    doc.autoTable({
      startY: 94,
      head: [['#', 'Material / Dana', 'Color / Shade', 'Unit', 'Qty', 'Weight (KG)']],
      body: (s.items || []).map((it, i) => [
        String(i + 1),
        it.material_name || '',
        it.color || '-',
        it.unit_name || 'KG',
        String(Number(it.unit_qty || 0)),
        `${Number(it.weight_kg || 0)} kg`,
      ]),
      foot: [['', `TOTAL (${(s.items || []).length} items)`, '', '', String(Number(s.total_units || 0)), `${Number(s.total_weight_kg || 0)} kg`]],
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 28 },
        4: { halign: 'right', cellWidth: 55 },
        5: { halign: 'right', cellWidth: 75 },
      },
      margin: { left: 40, right: 40 },
    });

    if (s.notes) {
      const y = (doc.lastAutoTable?.finalY || 160) + 20;
      doc.setFontSize(9);
      doc.text(`Notes: ${s.notes}`, 40, y);
    }
    const safeParty = (s.party_name || 'Party').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const fileName = `${s.slip_no}_${safeParty}.pdf`;
    savePdfDoc(doc, fileName);
  }

  async function renderNewReceiving(opts = {}) {
    await ensureLookups();
    const rmRes = await api('raw_materials');
    state.rawMaterialItems = rmRes.items || [];
    state.units = rmRes.units || [];

    const partyList = state.parties.filter((p) => p.party_type === 'Customer');
    let selectedPartyId = opts.partyId ? Number(opts.partyId) : null;
    const preParty = partyList.find((p) => p.id === selectedPartyId) || null;
    const defaultUnit = state.units.find((u) => Number(u.kg_per_unit) === 25) || state.units[0];

    $content.innerHTML = `
      <div class="toolbar no-print">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" id="nr-back">← Back to Raw Material</button>
          <span class="badge badge-teal">Gate Pass / Material Receiving Invoice</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <label style="font-size:12.5px;font-weight:600;color:var(--muted)">Slip #:</label>
          <input class="input" id="nr-slip-no" placeholder="Auto (RCV-...)" style="width:150px" />
          <label style="font-size:12.5px;font-weight:600;color:var(--muted)">Date:</label>
          <input class="input" type="date" id="nr-date" value="${todayStr()}" style="width:auto" />
        </div>
      </div>

      <form id="nr-form" class="bill-builder-grid">
        <div>
          <div class="card">
            <div class="card-header"><span class="card-title">1. Select Party / Client (Searchable)</span></div>
            <div class="card-body">
              <div id="nr-party-ss"></div>
              <div id="nr-party-info" class="party-meta" style="margin-top:8px">
                ${preParty ? `${esc(preParty.city)} • ${esc(preParty.phone)} • Remaining Dana: <strong>${Number(preParty.material_balance_kg || 0)} kg</strong>` : 'Search party / client by name, city, or phone...'}
              </div>
            </div>
          </div>

          <div class="card bill-items-card">
            <div class="card-header">
              <span class="card-title">2. Received Materials (Dana, Color / Masterbatch, etc.)</span>
              <button type="button" class="btn btn-outline btn-sm" id="nr-add-row">+ Add Row</button>
            </div>
            <div class="card-body" style="padding-bottom:8px">
              <div style="margin-bottom:12px">
                <div id="nr-quick-mat-ss"></div>
              </div>
              <div class="table-wrap" style="padding:0">
                <table class="plain-table">
                  <thead>
                    <tr>
                      <th style="min-width:200px">Material / Dana</th>
                      <th style="width:130px">Color / Shade</th>
                      <th style="width:150px">Unit</th>
                      <th class="text-right" style="width:90px">Qty / Units</th>
                      <th class="text-right" style="width:110px">Weight (KG)</th>
                      <th style="width:40px"></th>
                    </tr>
                  </thead>
                  <tbody id="nr-rows"></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        <div class="card" style="position:sticky;top:74px">
          <div class="card-header"><span class="card-title">3. Receiving Slip Summary</span></div>
          <div class="card-body">
            <div style="display:flex;justify-content:space-between;margin-bottom:10px;font-size:14px">
              <span>Total Units / Bags</span>
              <strong id="nr-total-units">0</strong>
            </div>
            <div style="display:flex;justify-content:space-between;padding:12px;background:var(--primary-soft);color:var(--primary-dark);border-radius:10px;margin-bottom:14px;font-size:17px">
              <strong>Total Weight</strong>
              <strong id="nr-total-kg">0 kg</strong>
            </div>
            <div class="form-group" style="margin-bottom:10px">
              <label>Vehicle / Bilty / Gate Pass Ref</label>
              <input class="input" id="nr-vehicle" placeholder="e.g. LHR-1234 / Bilty #45" />
            </div>
            <div class="form-group" style="margin-bottom:14px">
              <label>Notes / Remarks</label>
              <input class="input" id="nr-notes" placeholder="Optional remarks..." />
            </div>
            <div style="display:flex;flex-direction:column;gap:8px">
              <button type="submit" class="btn btn-primary" style="width:100%;padding:11px">💾 Save Receiving Slip</button>
              <button type="button" id="nr-save-print" class="btn btn-outline" style="width:100%;padding:10px">🖨️ Save &amp; Print Gate Pass</button>
            </div>
          </div>
        </div>
      </form>
    `;

    createSearchSelect(document.getElementById('nr-party-ss'), {
      placeholder: 'Search party by name or city...',
      items: partyList,
      getLabel: (p) => `${p.name} (${p.city || '-'})`,
      getSub: (p) => `Dana Bal: ${Number(p.material_balance_kg || 0)} kg`,
      value: selectedPartyId,
      onSelect: (p) => {
        selectedPartyId = p ? p.id : null;
        document.getElementById('nr-party-info').innerHTML = p
          ? `${esc(p.city)} • ${esc(p.phone)} • Remaining Dana: <strong>${Number(p.material_balance_kg || 0)} kg</strong>`
          : 'Search party / client by name, city, or phone...';
      },
    });

    const $rows = document.getElementById('nr-rows');
    const recalcTotals = () => {
      let totUnits = 0;
      let totKg = 0;
      $rows.querySelectorAll('tr').forEach((tr) => {
        totUnits += Number(tr.querySelector('.nr-qty').value || 0);
        totKg += Number(tr.querySelector('.nr-kg').value || 0);
      });
      document.getElementById('nr-total-units').textContent = String(Number(totUnits.toFixed(2)));
      document.getElementById('nr-total-kg').textContent = `${Number(totKg.toFixed(2))} kg`;
    };

    const addReceivingRow = (matItem = null) => {
      const tr = document.createElement('tr');
      const matName = matItem ? matItem.name : (state.rawMaterialItems[0]?.name || 'PP Dana / Granules');
      const matCat = matItem ? matItem.category : (state.rawMaterialItems[0]?.category || 'Polymer / Dana');
      const trackType = matItem ? (matItem.tracking_type || 'Weight') : (state.rawMaterialItems[0]?.tracking_type || 'Weight');
      const initKg = trackType === 'Piece' ? 0 : (defaultUnit ? Number(defaultUnit.kg_per_unit) : 25);
      tr.innerHTML = `
        <td class="m-full-cell">
          <div class="nr-mat-ss"></div>
          <input type="hidden" class="nr-mat-name" value="${esc(matName)}" />
          <input type="hidden" class="nr-mat-cat" value="${esc(matCat)}" />
          <input type="hidden" class="nr-mat-track" value="${esc(trackType)}" />
        </td>
        <td data-label="Color / Shade"><input class="input nr-color" placeholder="e.g. White / Blue" /></td>
        <td data-label="Unit">
          <select class="nr-unit">
            ${state.units.map((u) => `<option value="${u.id}" data-kg="${u.kg_per_unit}" ${defaultUnit && u.id === defaultUnit.id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}
          </select>
        </td>
        <td data-label="Qty / Units / Pcs"><input class="input text-right nr-qty" type="number" step="0.5" min="0" value="1" /></td>
        <td data-label="Weight (KG)"><input class="input text-right nr-kg" type="number" step="0.01" min="0" value="${initKg}" /></td>
        <td class="m-del-cell"><button type="button" class="icon-btn nr-del" title="Remove">✕</button></td>
      `;
      $rows.appendChild(tr);

      createSearchSelect(tr.querySelector('.nr-mat-ss'), {
        placeholder: 'Material or type new...',
        items: state.rawMaterialItems,
        getLabel: (it) => it.name,
        getTag: (it) => it.tracking_type === 'Piece' ? 'Pieces' : it.category,
        value: matItem ? matItem.id : (state.rawMaterialItems[0]?.id || null),
        allowCustom: true,
        initialText: matName,
        onSelect: (it, customText) => {
          if (it) {
            tr.querySelector('.nr-mat-name').value = it.name;
            tr.querySelector('.nr-mat-cat').value = it.category;
            tr.querySelector('.nr-mat-track').value = it.tracking_type || 'Weight';
            if (it.tracking_type === 'Piece') {
              tr.querySelector('.nr-kg').value = '0';
              recalcTotals();
            } else {
              recalcRowKg();
            }
          } else if (customText !== undefined) {
            tr.querySelector('.nr-mat-name').value = customText;
          }
        },
      });

      const recalcRowKg = () => {
        if (tr.querySelector('.nr-mat-track').value === 'Piece') {
          recalcTotals();
          return;
        }
        const sel = tr.querySelector('.nr-unit');
        const u = state.units.find((x) => x.id === Number(sel.value));
        const qty = Number(tr.querySelector('.nr-qty').value || 0);
        if (u && qty > 0) {
          tr.querySelector('.nr-kg').value = (qty * Number(u.kg_per_unit)).toFixed(2).replace(/\.00$/, '');
        }
        recalcTotals();
      };

      tr.querySelector('.nr-unit').addEventListener('change', recalcRowKg);
      tr.querySelector('.nr-qty').addEventListener('input', recalcRowKg);
      tr.querySelector('.nr-kg').addEventListener('input', recalcTotals);
      tr.querySelector('.nr-del').addEventListener('click', () => {
        tr.remove();
        recalcTotals();
      });

      recalcTotals();
    };

    createSearchSelect(document.getElementById('nr-quick-mat-ss'), {
      placeholder: '⚡ Quick-add saved material (PP Dana, Masterbatch, etc.)...',
      items: state.rawMaterialItems,
      getLabel: (it) => it.name,
      getTag: (it) => it.category,
      onSelect: (it) => {
        if (it) addReceivingRow(it);
      },
    });

    addReceivingRow();

    document.getElementById('nr-back').addEventListener('click', () => navigate('raw_material'));
    document.getElementById('nr-add-row').addEventListener('click', () => addReceivingRow());

    const submitReceiving = async (andPrint = false) => {
      if (!selectedPartyId) {
        showToast('Please select a Party / Client first');
        return;
      }
      const items = [];
      $rows.querySelectorAll('tr').forEach((tr) => {
        const matName = tr.querySelector('.nr-mat-name').value.trim();
        const matCat = tr.querySelector('.nr-mat-cat').value.trim();
        const trackingType = tr.querySelector('.nr-mat-track').value || 'Weight';
        const color = tr.querySelector('.nr-color').value.trim();
        const unitId = tr.querySelector('.nr-unit').value ? Number(tr.querySelector('.nr-unit').value) : null;
        const unitQty = Number(tr.querySelector('.nr-qty').value || 0);
        const weightKg = Number(tr.querySelector('.nr-kg').value || 0);
        if (matName && ((trackingType === 'Weight' && weightKg > 0) || (trackingType === 'Piece' && unitQty > 0))) {
          items.push({ material_name: matName, material_category: matCat, tracking_type: trackingType, color, unit_id: unitId, unit_qty: unitQty, weight_kg: weightKg });
        }
      });
      if (!items.length) {
        showToast('Add at least one material with positive weight (KG)');
        return;
      }
      const res = await api('create_receiving_slip', {
        method: 'POST',
        body: {
          party_id: selectedPartyId,
          slip_date: document.getElementById('nr-date').value,
          slip_no: document.getElementById('nr-slip-no').value.trim(),
          vehicle_no: document.getElementById('nr-vehicle').value.trim(),
          notes: document.getElementById('nr-notes').value.trim(),
          items,
        },
      });
      showToast(`Receiving Slip ${res.slip.slip_no} saved!`);
      state.rmTab = 'slips';
      if (andPrint) {
        printReceivingSlip(res.slip);
      }
      navigate('raw_material');
    };

    document.getElementById('nr-form').addEventListener('submit', (e) => {
      e.preventDefault();
      submitReceiving(false);
    });
    document.getElementById('nr-save-print').addEventListener('click', () => submitReceiving(true));
  }

  function openUnitModal(u = null) {
    openModal(
      u ? 'Edit Unit' : 'Add Unit (1 Unit = ? KG)',
      `<form id="unit-form" class="form-grid">
        <div class="form-group full"><label>Unit Name *</label><input class="input" name="name" required value="${esc(u?.name || '')}" placeholder="e.g. Bag (25 KG) or Drum (200 KG)" /></div>
        <div class="form-group"><label>Short Code *</label><input class="input" name="short_code" required value="${esc(u?.short_code || 'bg')}" placeholder="e.g. bg, sk, kg" /></div>
        <div class="form-group"><label>KG per 1 Unit *</label><input class="input" type="number" step="0.01" min="0.01" name="kg_per_unit" required value="${u ? u.kg_per_unit : 25}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Unit</button></div>
      </form>`
    );
    document.getElementById('unit-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (u) fd.id = u.id;
      await api('save_unit', { method: 'POST', body: fd });
      closeModal();
      showToast('Unit saved');
      if (state.view === 'raw_material') renderRawMaterial();
    });
  }

  function openRawMaterialItemModal(item = null) {
    openModal(
      item ? 'Edit Raw Material' : 'Save Raw Material (Name & Category)',
      `<form id="rmi-form" class="form-grid">
        <div class="form-group full"><label>Raw Material Name *</label><input class="input" name="name" required value="${esc(item?.name || '')}" placeholder="e.g. PP Dana / Chair Pipe / Masterbatch" /></div>
        <div class="form-group"><label>Category *</label><input class="input" name="category" required value="${esc(item?.category || 'Polymer / Dana')}" placeholder="e.g. Polymer / Dana, Pipes / Hardware" /></div>
        <div class="form-group"><label>Track By *</label><select name="tracking_type"><option value="Weight" ${!item || item.tracking_type !== 'Piece' ? 'selected' : ''}>Weight (KG / Bags)</option><option value="Piece" ${item?.tracking_type === 'Piece' ? 'selected' : ''}>Pieces (Pipes / Units)</option></select></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Raw Material</button></div>
      </form>`
    );
    document.getElementById('rmi-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (item) fd.id = item.id;
      await api('save_raw_material_item', { method: 'POST', body: fd });
      closeModal();
      showToast('Raw material saved');
      if (state.view === 'raw_material') renderRawMaterial();
    });
  }

  async function openRawMaterialModal(entryType = 'MaterialIn', prePartyId = null) {
    await ensureLookups();
    const rmRes = await api('raw_materials');
    state.rawMaterialItems = rmRes.items || [];
    state.units = rmRes.units || [];
    const list = state.parties.filter((p) => p.party_type === 'Customer');
    const defaultMat = entryType === 'ScrapOut' ? 'Molding Scrap / Waste' : (state.rawMaterialItems[0]?.name || 'PP Dana / Granules');
    const defaultCat = entryType === 'ScrapOut' ? 'Scrap / Waste' : (state.rawMaterialItems[0]?.category || 'Polymer / Dana');
    const defaultUnit = state.units.find((u) => Number(u.kg_per_unit) === 25) || state.units[0];

    openModal(
      entryType === 'ScrapOut' ? 'Record Scrap / Waste Out (KG)' : 'Receive Party Raw Material (Units / KG)',
      `<form id="rm-form" class="form-grid">
        <input type="hidden" name="entry_type" value="${entryType}" />
        <div class="form-group full"><label>Party / Client *</label><select name="party_id" required><option value="">Select party...</option>${list.map((p) => `<option value="${p.id}" ${prePartyId === p.id ? 'selected' : ''}>${esc(p.name)} (${esc(p.city)})</option>`).join('')}</select></div>
        <div class="form-group"><label>Date *</label><input class="input" type="date" name="entry_date" value="${todayStr()}" required /></div>
        <div class="form-group"><label>Material Name (Search or Type New) *</label><div id="rm-name-ss"></div><input type="hidden" name="material_name" id="rm-name-val" value="${esc(defaultMat)}" /></div>
        <div class="form-group"><label>Material Category (Auto-saved if new)</label><input class="input" name="material_category" id="rm-cat-val" value="${esc(defaultCat)}" /></div>
        <div class="form-group"><label>Unit (1 Bag = ? KG)</label><select name="unit_id" id="rm-unit-sel">${state.units.map((u) => `<option value="${u.id}" data-kg="${u.kg_per_unit}" ${defaultUnit && u.id === defaultUnit.id ? 'selected' : ''}>${esc(u.name)} (${Number(u.kg_per_unit)} kg)</option>`).join('')}</select></div>
        <div class="form-group"><label>Qty / Units</label><input class="input" type="number" step="0.5" min="0" name="unit_qty" id="rm-unit-qty" value="1" /></div>
        <div class="form-group"><label>Total Weight (KG) *</label><input class="input" type="number" step="0.01" min="0.1" name="weight_kg" id="rm-weight-kg" value="${defaultUnit ? Number(defaultUnit.kg_per_unit) : 25}" required /></div>
        <div class="form-group full"><label>Notes</label><input class="input" name="notes" placeholder="Optional vehicle / bilty / remarks" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Entry</button></div>
      </form>`
    );

    const calcWeight = () => {
      const sel = document.getElementById('rm-unit-sel');
      const u = state.units.find((x) => x.id === Number(sel.value));
      const qty = Number(document.getElementById('rm-unit-qty').value || 0);
      if (u && qty > 0) {
        document.getElementById('rm-weight-kg').value = (qty * Number(u.kg_per_unit)).toFixed(2).replace(/\.00$/, '');
      }
    };
    document.getElementById('rm-unit-sel').addEventListener('change', calcWeight);
    document.getElementById('rm-unit-qty').addEventListener('input', calcWeight);

    const matchedItem = state.rawMaterialItems.find((x) => x.name === defaultMat);
    createSearchSelect(document.getElementById('rm-name-ss'), {
      placeholder: 'Search saved material or type new...',
      items: state.rawMaterialItems,
      getLabel: (it) => it.name,
      getTag: (it) => it.category,
      value: matchedItem ? matchedItem.id : null,
      allowCustom: true,
      initialText: defaultMat,
      onSelect: (it, customText) => {
        if (it) {
          document.getElementById('rm-name-val').value = it.name;
          document.getElementById('rm-cat-val').value = it.category;
        } else if (customText !== undefined) {
          document.getElementById('rm-name-val').value = customText;
        }
      },
    });

    document.getElementById('rm-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('create_raw_material', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Raw material entry saved');
      if (state.view === 'raw_material') renderRawMaterial();
    });
  }

  /* ---------------- 6. PRODUCTS & CATEGORIES ---------------- */
  async function renderProducts() {
    const [prRes, catRes] = await Promise.all([api('products'), api('categories')]);
    state.products = prRes.products;
    state.categories = catRes.categories;

    $content.innerHTML = `
      <div class="toolbar">
        <div class="tabs">
          <button class="tab-btn ${state.prodTab === 'products' ? 'active' : ''}" data-pt="products">Chair Models (${state.products.length})</button>
          <button class="tab-btn ${state.prodTab === 'categories' ? 'active' : ''}" data-pt="categories">Categories (${state.categories.length})</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-add-cat">+ Add Category</button>
          <button class="btn btn-primary" id="btn-add-prod">+ Add Chair Model</button>
        </div>
      </div>

      ${
        state.prodTab === 'products'
          ? `<div class="card"><div class="table-wrap"><table class="dt-table">
              <thead><tr><th>SKU</th><th>Chair Model</th><th>Category</th><th>Color</th><th class="text-right">Per-Stroke Rate</th><th class="text-right">Sale Rate</th><th>Mode</th><th class="text-right">Actions</th></tr></thead>
              <tbody>
                ${state.products
                  .map(
                    (p) => `<tr>
                      <td><strong>${esc(p.sku)}</strong></td>
                      <td>${esc(p.name)}</td>
                      <td><span class="badge badge-slate">${esc(p.category_name)}</span></td>
                      <td>${esc(p.color)}</td>
                      <td class="text-right"><strong style="color:var(--primary)">${fmtRs(p.molding_rate || 0)}</strong></td>
                      <td class="text-right">${fmtRs(p.unit_price)}</td>
                      <td>${Number(p.track_stock) ? `<span class="badge ${p.stock_qty <= p.min_stock ? 'badge-red' : 'badge-teal'}">${p.stock_qty} pcs</span>` : '<span class="badge badge-slate">Job-Work (No Stock)</span>'}</td>
                      <td class="text-right" style="white-space:nowrap">
                        ${Number(p.track_stock) ? `<button class="btn btn-outline btn-sm" data-stk="${p.id}">+ Stock</button>` : ''}
                        <button class="btn btn-outline btn-sm" data-edit-pr="${p.id}">Edit</button>
                      </td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div></div>`
          : `<div class="card"><div class="table-wrap"><table class="dt-table">
              <thead><tr><th>Category Name</th><th>Description</th><th class="text-right">Products</th><th class="text-right">Actions</th></tr></thead>
              <tbody>
                ${state.categories
                  .map(
                    (c) => `<tr>
                      <td><strong>${esc(c.name)}</strong></td>
                      <td>${esc(c.description || '-')}</td>
                      <td class="text-right">${c.product_count}</td>
                      <td class="text-right">
                        <button class="btn btn-outline btn-sm" data-edit-cat="${c.id}">Edit</button>
                        <button class="btn btn-danger btn-sm" data-del-cat="${c.id}">Del</button>
                      </td>
                    </tr>`
                  )
                  .join('')}
              </tbody>
            </table></div></div>`
      }
    `;

    $content.querySelectorAll('[data-pt]').forEach((b) =>
      b.addEventListener('click', () => {
        state.prodTab = b.dataset.pt;
        renderProducts();
      })
    );
    document.getElementById('btn-add-cat').addEventListener('click', () => openCategoryModal());
    document.getElementById('btn-add-prod').addEventListener('click', () => openProductModal());
    $content.querySelectorAll('[data-stk]').forEach((b) =>
      b.addEventListener('click', async () => {
        const q = parseInt(prompt('Add produced/received stock quantity:', '50') || '0', 10);
        if (q !== 0) {
          await api('adjust_stock', { method: 'POST', body: { id: Number(b.dataset.stk), delta: q } });
          showToast('Stock updated');
          renderProducts();
        }
      })
    );
    $content.querySelectorAll('[data-edit-pr]').forEach((b) =>
      b.addEventListener('click', () => openProductModal(state.products.find((x) => x.id === Number(b.dataset.editPr))))
    );
    $content.querySelectorAll('[data-edit-cat]').forEach((b) =>
      b.addEventListener('click', () => openCategoryModal(state.categories.find((x) => x.id === Number(b.dataset.editCat))))
    );
    $content.querySelectorAll('[data-del-cat]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete this category?')) return;
        await api('delete_category', { method: 'POST', body: { id: Number(b.dataset.delCat) } });
        showToast('Category deleted');
        renderProducts();
      })
    );
    initDataTables($content);
  }

  /* ---------------- 7. EXPENSE ACCOUNTS ---------------- */
  async function renderExpenses() {
    const res = await api('expenses');
    $content.innerHTML = `
      <div class="toolbar">
        <div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-outline" id="btn-add-exp-acc">+ Add Expense Account</button>
          <button class="btn btn-primary" id="btn-add-exp">+ Record Expense</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Expense Accounts Summary</span></div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Expense Account</th><th>Description</th><th class="text-right">Total Spent</th></tr></thead>
            <tbody>
              ${res.expense_accounts
                .map((ea) => `<tr><td><strong>${esc(ea.name)}</strong></td><td>${esc(ea.description || '-')}</td><td class="text-right amt-debit">${fmtRs(ea.total_spent)}</td></tr>`)
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><span class="card-title">Expense Entries</span></div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Date</th><th>Expense Account</th><th>Paid From</th><th>Description</th><th class="text-right">Amount</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              ${res.expenses
                .map(
                  (e) => `<tr>
                    <td>${esc(e.expense_date)}</td>
                    <td><span class="badge badge-slate">${esc(e.expense_account_name)}</span></td>
                    <td>${esc(e.account_name)}</td>
                    <td>${esc(e.description)}</td>
                    <td class="text-right amt-debit">${fmtRs(e.amount)}</td>
                    <td class="text-right"><button class="btn btn-danger btn-sm" data-del-exp="${e.id}">Del</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-add-exp-acc').addEventListener('click', () => openExpenseAccountModal());
    document.getElementById('btn-add-exp').addEventListener('click', () => openExpenseModal(res.expense_accounts));
    $content.querySelectorAll('[data-del-exp]').forEach((b) =>
      b.addEventListener('click', async () => {
        if (!confirm('Delete expense?')) return;
        await api('delete_expense', { method: 'POST', body: { id: Number(b.dataset.delExp) } });
        showToast('Expense deleted');
        renderExpenses();
      })
    );
    initDataTables($content);
  }

  /* ---------------- 8. STAFF & SALARIES ---------------- */
  async function renderStaff() {
    const res = await api('staff');
    $content.innerHTML = `
      <div class="toolbar">
        <div></div>
        <button class="btn btn-primary" id="btn-add-staff">+ Add Staff Member</button>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Name</th><th>Designation</th><th>Phone</th><th class="text-right">Monthly Salary</th><th class="text-right">Paid / Adv</th><th class="text-right">Payable Bal</th><th class="text-right">Actions</th></tr></thead>
            <tbody>
              ${res.staff
                .map(
                  (s) => `<tr>
                    <td><strong>${esc(s.name)}</strong></td>
                    <td>${esc(s.designation)}</td>
                    <td>${esc(s.phone)}</td>
                    <td class="text-right">${fmtRs(s.monthly_salary)}</td>
                    <td class="text-right">${fmtRs(s.total_paid)}</td>
                    <td class="text-right"><strong class="${s.balance > 0 ? 'amt-debit' : 'amt-credit'}">${fmtRs(s.balance)}</strong></td>
                    <td class="text-right" style="white-space:nowrap">
                      <button class="btn btn-primary btn-sm" data-st-led="${s.id}">📒 Ledger</button>
                      <button class="btn btn-outline btn-sm" data-st-pay="${s.id}">💵 Pay/Adv</button>
                      <button class="btn btn-outline btn-sm" data-st-edit="${s.id}">Edit</button>
                    </td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-add-staff').addEventListener('click', () => openStaffModal());
    $content.querySelectorAll('[data-st-led]').forEach((b) =>
      b.addEventListener('click', () => {
        state.selectedStaffId = Number(b.dataset.stLed);
        navigate('staff_ledger', { staffId: state.selectedStaffId });
      })
    );
    $content.querySelectorAll('[data-st-pay]').forEach((b) =>
      b.addEventListener('click', () => openStaffTxModal(Number(b.dataset.stPay)))
    );
    $content.querySelectorAll('[data-st-edit]').forEach((b) =>
      b.addEventListener('click', () => openStaffModal(res.staff.find((x) => x.id === Number(b.dataset.stEdit))))
    );
    initDataTables($content);
  }

  async function renderStaffLedger(staffId) {
    if (!staffId) return navigate('staff');
    const data = await api('staff_ledger', { params: { staff_id: staffId } });
    const s = data.staff;
    $content.innerHTML = `
      <div class="toolbar no-print">
        <button class="btn btn-outline btn-sm" id="st-back">← All Staff</button>
        <button class="btn btn-primary btn-sm" id="st-add-tx">+ Post Salary / Pay / Advance</button>
      </div>
      <div class="card">
        <div class="card-header">
          <div><div class="card-title">${esc(s.name)} — ${esc(s.designation)}</div><div class="party-meta">Monthly Salary: ${fmtRs(s.monthly_salary)}</div></div>
          <div style="text-align:right"><div class="kpi-label">Salary Balance</div><div class="kpi-value">${fmtRs(data.closing_balance)}</div></div>
        </div>
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Date</th><th>Type</th><th>Account</th><th>Notes</th><th class="text-right">Credit (Salary)</th><th class="text-right">Debit (Paid/Adv)</th><th class="text-right">Balance</th></tr></thead>
            <tbody>
              ${data.entries
                .map(
                  (e) => `<tr>
                    <td>${esc(e.tx_date)}</td>
                    <td><span class="badge ${e.tx_type === 'SalaryAccrual' ? 'badge-teal' : 'badge-amber'}">${esc(e.tx_type)}</span></td>
                    <td>${esc(e.account_name || '-')}</td>
                    <td>${esc(e.notes || '-')}</td>
                    <td class="text-right amt-credit">${e.credit > 0 ? fmtRs(e.credit) : '-'}</td>
                    <td class="text-right amt-debit">${e.debit > 0 ? fmtRs(e.debit) : '-'}</td>
                    <td class="text-right"><strong>${fmtRs(e.balance)}</strong></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('st-back').addEventListener('click', () => navigate('staff'));
    document.getElementById('st-add-tx').addEventListener('click', () => openStaffTxModal(staffId));
    initDataTables($content);
  }

  /* ---------------- 9. USERS & ROLES ---------------- */
  async function renderUsers() {
    const res = await api('users');
    $content.innerHTML = `
      <div class="toolbar">
        <div></div>
        <button class="btn btn-primary" id="btn-add-user">+ Add User</button>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="dt-table">
            <thead><tr><th>Username</th><th>Full Name</th><th>Role</th><th>Status</th><th class="text-right">Action</th></tr></thead>
            <tbody>
              ${res.users
                .map(
                  (u) => `<tr>
                    <td><strong>${esc(u.username)}</strong></td>
                    <td>${esc(u.full_name)}</td>
                    <td><span class="badge badge-teal">${esc(u.role)}</span></td>
                    <td><span class="badge ${u.is_active ? 'badge-green' : 'badge-red'}">${u.is_active ? 'Active' : 'Disabled'}</span></td>
                    <td class="text-right"><button class="btn btn-outline btn-sm" data-edit-u="${u.id}">Edit</button></td>
                  </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    document.getElementById('btn-add-user').addEventListener('click', () => openUserModal());
    $content.querySelectorAll('[data-edit-u]').forEach((b) =>
      b.addEventListener('click', () => openUserModal(res.users.find((x) => x.id === Number(b.dataset.editU))))
    );
    initDataTables($content);
  }

  /* ---------------- MODALS ---------------- */
  function openAccountModal(acc = null) {
    openModal(
      acc ? 'Edit Account' : 'Add Account',
      `<form id="acc-form" class="form-grid">
        <div class="form-group full"><label>Account Name *</label><input class="input" name="name" required value="${esc(acc?.name || '')}" placeholder="e.g. Meezan Bank" /></div>
        <div class="form-group"><label>Type</label><select name="account_type"><option ${acc?.account_type==='Cash'?'selected':''}>Cash</option><option ${acc?.account_type==='Bank'?'selected':''}>Bank</option><option ${acc?.account_type==='Mobile Wallet'?'selected':''}>Mobile Wallet</option></select></div>
        <div class="form-group"><label>Account / IBAN #</label><input class="input" name="account_no" value="${esc(acc?.account_no || '')}" /></div>
        <div class="form-group"><label>Opening Balance</label><input class="input" type="number" name="opening_balance" value="${acc ? acc.opening_balance : 0}" /></div>
        <div class="form-group"><label>Notes</label><input class="input" name="notes" value="${esc(acc?.notes || '')}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Account</button></div>
      </form>`
    );
    document.getElementById('acc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (acc) fd.id = acc.id;
      await api('save_account', { method: 'POST', body: fd });
      closeModal();
      showToast('Account saved');
      renderAccounts();
    });
  }

  async function openTransferModal() {
    await ensureLookups();
    openModal(
      'Transfer Between Accounts',
      `<form id="tr-form" class="form-grid">
        <div class="form-group"><label>From Account *</label><select name="from_account_id" required>${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>To Account *</label><select name="to_account_id" required>${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Date</label><input class="input" type="date" name="transfer_date" value="${todayStr()}" required /></div>
        <div class="form-group"><label>Amount *</label><input class="input" type="number" min="1" name="amount" required /></div>
        <div class="form-group full"><label>Notes</label><input class="input" name="notes" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Transfer</button></div>
      </form>`
    );
    document.getElementById('tr-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('transfer_account', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Transfer completed');
      renderAccounts();
    });
  }

  function openPartyModal(pt = null) {
    openModal(
      pt ? 'Edit Party' : 'Add Customer / Supplier',
      `<form id="pt-form" class="form-grid">
        <div class="form-group"><label>Party Type *</label><select name="party_type"><option ${pt?.party_type==='Customer'?'selected':''}>Customer</option><option ${pt?.party_type==='Supplier'?'selected':''}>Supplier</option></select></div>
        <div class="form-group"><label>Party Name *</label><input class="input" name="name" required value="${esc(pt?.name || '')}" /></div>
        <div class="form-group"><label>City</label><input class="input" name="city" value="${esc(pt?.city || '')}" /></div>
        <div class="form-group"><label>Phone</label><input class="input" name="phone" value="${esc(pt?.phone || '')}" /></div>
        <div class="form-group"><label>Opening Balance</label><input class="input" type="number" name="opening_balance" value="${pt ? pt.opening_balance : 0}" /></div>
        <div class="form-group"><label>Address</label><input class="input" name="address" value="${esc(pt?.address || '')}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Party</button></div>
      </form>`
    );
    document.getElementById('pt-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (pt) fd.id = pt.id;
      await api('save_party', { method: 'POST', body: fd });
      closeModal();
      showToast('Party saved');
      if (state.view === 'parties') renderParties();
    });
  }

  function createSearchSelect(container, { placeholder = 'Search...', items = [], getLabel, getSub, getTag, value = null, allowCustom = false, initialText = '', onSelect, onEmptyEnter }) {
    container.innerHTML = `<div class="ss-wrap"><input type="text" class="input ss-input" placeholder="${esc(placeholder)}" autocomplete="off" /><div class="ss-dropdown hidden"></div></div>`;
    const $inp = container.querySelector('.ss-input');
    const $dd = container.querySelector('.ss-dropdown');
    let selected = items.find((x) => x.id === value) || null;
    let activeIdx = 0;
    let userNavigated = false;
    let currentMatches = [];
    if (selected) $inp.value = getLabel(selected);
    else if (allowCustom && initialText) $inp.value = initialText;

    const pick = (item) => {
      selected = item || null;
      userNavigated = false;
      $inp.value = selected ? getLabel(selected) : '';
      $dd.classList.add('hidden');
      if (onSelect) onSelect(selected, $inp.value);
    };

    const highlight = () => {
      const opts = $dd.querySelectorAll('.ss-opt');
      opts.forEach((el, i) => {
        el.classList.toggle('active', i === activeIdx);
        if (i === activeIdx) el.scrollIntoView({ block: 'nearest' });
      });
    };

    const renderList = (q = '') => {
      const s = q.trim().toLowerCase();
      currentMatches = items
        .filter((it) => getLabel(it).toLowerCase().includes(s) || (getSub && getSub(it).toLowerCase().includes(s)) || (getTag && getTag(it).toLowerCase().includes(s)))
        .slice(0, 25);
      activeIdx = 0;
      $dd.innerHTML = currentMatches.length
        ? currentMatches
            .map(
              (it, i) => `<div class="ss-opt ${i === 0 ? 'active' : ''}" data-id="${it.id}"><span>${esc(getLabel(it))}</span>${getTag ? `<span class="ss-tag">${esc(getTag(it))}</span>` : (getSub ? `<small>${esc(getSub(it))}</small>` : '')}</div>`
            )
            .join('')
        : (allowCustom && q.trim() ? `<div class="ss-empty">+ Use "${esc(q.trim())}" (auto-saves)</div>` : '<div class="ss-empty">No matching results</div>');
      $dd.querySelectorAll('.ss-opt').forEach((opt) => {
        opt.addEventListener('mousedown', (e) => {
          e.preventDefault();
          pick(items.find((x) => x.id === Number(opt.dataset.id)) || null);
        });
      });
    };

    const positionDropdown = () => {
      const rect = $inp.getBoundingClientRect();
      $dd.style.left = rect.left + 'px';
      $dd.style.width = rect.width + 'px';
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      if (spaceBelow < 180 && rect.top > spaceBelow) {
        $dd.style.top = 'auto';
        $dd.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
        $dd.style.maxHeight = Math.min(300, rect.top - 16) + 'px';
      } else {
        $dd.style.bottom = 'auto';
        $dd.style.top = (rect.bottom + 4) + 'px';
        $dd.style.maxHeight = Math.min(300, Math.max(180, spaceBelow)) + 'px';
      }
    };

    $inp.addEventListener('focus', () => {
      userNavigated = false;
      renderList($inp.value === (selected ? getLabel(selected) : '') ? '' : $inp.value);
      $dd.classList.remove('hidden');
      positionDropdown();
    });
    $inp.addEventListener('input', () => {
      userNavigated = false;
      if (allowCustom) {
        selected = null;
        if (onSelect) onSelect(null, $inp.value);
      }
      renderList($inp.value);
      $dd.classList.remove('hidden');
      positionDropdown();
    });
    $inp.addEventListener('keydown', (e) => {
      const isOpen = !$dd.classList.contains('hidden');
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        userNavigated = true;
        if (!isOpen) { renderList(''); $dd.classList.remove('hidden'); positionDropdown(); }
        else if (currentMatches.length) { activeIdx = (activeIdx + 1) % currentMatches.length; highlight(); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        userNavigated = true;
        if (isOpen && currentMatches.length) { activeIdx = (activeIdx - 1 + currentMatches.length) % currentMatches.length; highlight(); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!$inp.value.trim() && !userNavigated && onEmptyEnter) {
          const handled = onEmptyEnter();
          if (handled !== false) {
            $dd.classList.add('hidden');
            return;
          }
        }
        if (isOpen && currentMatches.length > 0) {
          pick(currentMatches[activeIdx] || currentMatches[0]);
        } else if (selected && onSelect) {
          $dd.classList.add('hidden');
          onSelect(selected);
        }
      } else if (e.key === 'Escape') {
        $dd.classList.add('hidden');
      }
    });
    $inp.addEventListener('blur', () => setTimeout(() => $dd.classList.add('hidden'), 150));

    return {
      getSelected: () => selected,
      focus: () => { $inp.focus(); $inp.select(); },
      clear: () => {
        selected = null;
        $inp.value = '';
      },
    };
  }

  async function renderNewBill(opts = {}) {
    await ensureLookups();
    const editBill = opts.editBill || null;
    let billType = editBill
      ? editBill.bill_type
      : (['JobWork', 'Sale', 'Purchase'].includes(opts.billType) ? opts.billType : 'JobWork');
    let selectedPartyId = editBill ? Number(editBill.party_id) : (opts.partyId || null);

    const getRate = (pr) => (billType === 'JobWork' ? Number(pr.molding_rate || pr.unit_price || 0) : (billType === 'Purchase' ? Number(pr.purchase_price || 0) : Number(pr.unit_price || 0)));

    const renderForm = () => {
      const targetType = billType === 'Purchase' ? 'Supplier' : 'Customer';
      const partyList = state.parties.filter((p) => p.party_type === targetType);
      const preParty = partyList.find((p) => p.id === selectedPartyId) || null;

      $content.innerHTML = `
        <div class="toolbar no-print">
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <button class="btn btn-outline btn-sm" id="nb-back">← Back to Bills</button>
            ${editBill ? `<span class="badge badge-amber">Editing ${esc(editBill.bill_no)}</span>` : ''}
            <div class="tabs">
              <button class="tab-btn ${billType === 'JobWork' ? 'active' : ''}" data-nbtype="JobWork">Molding / Per-Stroke</button>
              <button class="tab-btn ${billType === 'Sale' ? 'active' : ''}" data-nbtype="Sale">Sales Bill</button>
              <button class="tab-btn ${billType === 'Purchase' ? 'active' : ''}" data-nbtype="Purchase">Purchase Bill</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center">
            <label style="font-size:12.5px;font-weight:600;color:var(--muted)">Date:</label>
            <input class="input" type="date" id="nb-date" value="${esc(editBill ? editBill.bill_date : todayStr())}" style="width:auto" />
          </div>
        </div>

      <div class="desktop-only" style="margin-bottom:10px;padding:7px 12px;background:var(--surface);border:1px solid var(--border);border-radius:9px;font-size:12px;color:var(--muted);display:flex;gap:12px;flex-wrap:wrap">
        <span>⌨️ <strong>Keyboard Mode:</strong></span>
        <span><code>↑↓</code> + <code>Enter</code> Select</span>
        <span><code>Enter</code> Next Field</span>
        <span>Empty Item + <code>Enter</code> → Discount</span>
        <span><code>F9</code> / <code>Ctrl+Enter</code> Save</span>
        <span><code>F10</code> Save &amp; Print</span>
        <span><code>Alt+T</code> Switch Mode</span>
      </div>

      <form id="nb-form" class="bill-builder-grid">
          <div>
            <div class="card">
              <div class="card-header"><span class="card-title">1. Select ${billType === 'Purchase' ? 'Supplier' : 'Party / Client'} (Searchable)</span></div>
              <div class="card-body">
                <div id="nb-party-ss"></div>
                <div id="nb-party-info" class="party-meta" style="margin-top:8px">
                  ${preParty ? `${esc(preParty.city)} • ${esc(preParty.phone)} • Current Balance: <strong>${fmtRs(preParty.current_balance)}</strong>` : `Search ${targetType.toLowerCase()} by name, city, or phone...`}
                </div>
              </div>
            </div>

            <div class="card bill-items-card">
              <div class="card-header">
                <span class="card-title">2. ${billType === 'JobWork' ? 'Molding / Chair Models (Per-Stroke)' : 'Bill Items'}</span>
                <button type="button" class="btn btn-outline btn-sm" id="nb-add-row">+ Empty Row</button>
              </div>
              <div class="card-body" style="padding-bottom:8px">
                <div style="margin-bottom:12px">
                  <div id="nb-quick-prod-ss"></div>
                </div>
                <div class="table-wrap" style="padding:0">
                  <table class="plain-table">
                    <thead>
                      <tr>
                        <th style="min-width:200px">Chair Model / Mold (Search SKU / Name)</th>
                        <th class="text-right">${billType === 'JobWork' ? 'Color' : 'Stock'}</th>
                        <th class="text-right" style="width:85px">${billType === 'JobWork' ? 'Strokes / Pcs' : 'Qty'}</th>
                        <th class="text-right" style="width:92px">Avg Wt (KG)</th>
                        <th class="text-right" style="width:82px">Wt (KG)</th>
                        <th class="text-right" style="width:110px">${billType === 'JobWork' ? 'Per-Stroke (Rs.)' : 'Rate (Rs.)'}</th>
                        <th class="text-right">Total</th>
                        <th style="width:36px"></th>
                      </tr>
                    </thead>
                    <tbody id="nb-rows"></tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div class="card" style="position:sticky;top:74px">
            <div class="card-header"><span class="card-title">3. Bill Summary &amp; Payment</span></div>
            <div class="card-body">
              <div style="display:flex;justify-content:space-between;margin-bottom:10px;font-size:14px">
                <span>Subtotal</span>
                <strong id="nb-subtotal">Rs. 0</strong>
              </div>
              <div class="form-grid" style="margin-bottom:6px">
                <div class="form-group">
                  <label>Items Weight (KG)</label>
                  <input class="input" type="text" inputmode="decimal" id="nb-weight-kg" value="${editBill ? Number(editBill.weight_kg || 0) : 0}" placeholder="Auto or manual KG" />
                </div>
                <div class="form-group">
                  <label>Scrap / Waste (KG)</label>
                  <input class="input" type="text" inputmode="decimal" id="nb-scrap-kg" value="${editBill ? Number(editBill.scrap_kg || 0) : 0}" placeholder="Optional" />
                </div>
              </div>
              <div style="display:flex;justify-content:space-between;margin-bottom:6px;padding:7px 10px;background:var(--bg);border-radius:8px;font-size:13px">
                <span>Total Weight Out (Items + Scrap)</span>
                <strong id="nb-total-wt-out">0 kg</strong>
              </div>
              <div style="display:flex;justify-content:space-between;margin-bottom:10px;padding:7px 10px;background:var(--bg);border-radius:8px;font-size:13px">
                <span>Total Pipes Used</span>
                <strong id="nb-pipes-used">0 pcs</strong>
              </div>
              <div class="form-group" style="margin-bottom:10px">
                <label>Discount (Rs.)</label>
                <input class="input" type="number" min="0" id="nb-discount" value="${editBill ? Number(editBill.discount || 0) : 0}" />
              </div>
              <div style="display:flex;justify-content:space-between;padding:12px;background:var(--primary-soft);color:var(--primary-dark);border-radius:10px;margin-bottom:14px;font-size:17px">
                <strong>Net Total</strong>
                <strong id="nb-net">Rs. 0</strong>
              </div>
              <div class="form-group ${editBill ? 'hidden' : ''}" style="margin-bottom:10px">
                <label>${billType === 'Purchase' ? 'Paid Now (Rs.)' : 'Cash / Advance Received (Rs.)'}</label>
                <input class="input" type="number" min="0" id="nb-paid" value="0" />
              </div>
              <div class="form-group ${editBill ? 'hidden' : ''}" style="margin-bottom:10px">
                <label>Account (if paid/received now)</label>
                <select id="nb-account">${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select>
              </div>
              <div class="form-group" style="margin-bottom:14px">
                <label>Notes / Bilty / Transport</label>
                <input class="input" id="nb-notes" value="${esc(editBill?.notes || '')}" placeholder="Optional remarks..." />
              </div>
              <div style="display:flex;flex-direction:column;gap:8px">
                <button type="submit" class="btn btn-primary" style="width:100%;padding:11px">${editBill ? '💾 Update Bill &amp; Ledger' : '💾 Save Bill &amp; Update Ledger'}</button>
                <button type="button" id="nb-save-print" class="btn btn-outline" style="width:100%;padding:10px">${editBill ? '🖨️ Update &amp; Print Invoice' : '🖨️ Save &amp; Print Invoice'}</button>
              </div>
            </div>
          </div>
        </form>
      `;

      const partySS = createSearchSelect(document.getElementById('nb-party-ss'), {
        placeholder: `Search ${targetType} by name or city...`,
        items: partyList,
        getLabel: (p) => `${p.name} (${p.city || '-'})`,
        getSub: (p) => `Bal: ${fmtRs(p.current_balance)}`,
        value: selectedPartyId,
        onSelect: (p) => {
          selectedPartyId = p ? p.id : null;
          document.getElementById('nb-party-info').innerHTML = p
            ? `${esc(p.city)} • ${esc(p.phone)} • Balance: <strong>${fmtRs(p.current_balance)}</strong> • Dana: <strong>${p.material_balance_kg ?? 0} kg</strong>`
            : '';
          if (p) setTimeout(() => quickSS.focus(), 20);
        },
      });

      const $tbody = document.getElementById('nb-rows');
      const updateTotalWeightOut = () => {
        const iw = Number(document.getElementById('nb-weight-kg').value || 0);
        const sw = Number(document.getElementById('nb-scrap-kg').value || 0);
        const tot = Number((iw + sw).toFixed(2));
        document.getElementById('nb-total-wt-out').textContent = `${tot} kg`;
      };
      document.getElementById('nb-weight-kg').addEventListener('input', updateTotalWeightOut);
      document.getElementById('nb-scrap-kg').addEventListener('input', updateTotalWeightOut);

      const recalc = () => {
        let sub = 0;
        let sumWt = 0;
        let sumPipes = 0;
        let hasAvgWt = false;
        $tbody.querySelectorAll('tr').forEach((tr) => {
          const pr = tr._getProduct ? tr._getProduct() : null;
          const qty = Number(tr.querySelector('.nb-qty').value || 0);
          const avgWt = Number(tr.querySelector('.nb-avgwt').value || 0);
          const price = Number(tr.querySelector('.nb-price').value || 0);
          const rowWt = qty * avgWt;
          const rowPipes = pr ? qty * Number(pr.pipes_per_unit || 0) : 0;
          if (avgWt > 0) hasAvgWt = true;
          sumWt += rowWt;
          sumPipes += rowPipes;
          tr.querySelector('.nb-row-wt').textContent = rowWt > 0 ? `${Number(rowWt.toFixed(2))} kg` : '-';
          const lt = qty * price;
          tr.querySelector('.nb-lt').textContent = fmtRs(lt);
          sub += lt;
        });
        if (hasAvgWt) {
          document.getElementById('nb-weight-kg').value = sumWt > 0 ? String(Number(sumWt.toFixed(2))) : '0';
        }
        updateTotalWeightOut();
        document.getElementById('nb-pipes-used').textContent = `${sumPipes} pcs`;
        const disc = Number(document.getElementById('nb-discount').value || 0);
        document.getElementById('nb-subtotal').textContent = fmtRs(sub);
        document.getElementById('nb-net').textContent = fmtRs(Math.max(0, sub - disc));
      };

      const addRow = (prod = null, qtyVal = 100, focusQty = false, avgWtVal = 0, priceVal = null) => {
        const tr = document.createElement('tr');
        const rate = priceVal !== null ? Number(priceVal) : (prod ? getRate(prod) : 0);
        const avgStr = avgWtVal > 0 ? String(Number(avgWtVal)) : '';
        tr.innerHTML = `
          <td class="m-full-cell"><div class="nb-row-prod"></div></td>
          <td class="text-right nb-stk" data-label="${billType === 'JobWork' ? 'Color' : 'Stock'}">${prod ? (billType === 'JobWork' ? esc(prod.color) : prod.stock_qty + ' pcs') : '-'}</td>
          <td data-label="${billType === 'JobWork' ? 'Strokes/Pcs' : 'Qty'}"><input type="text" inputmode="numeric" class="input nb-qty text-right" style="min-width:74px" value="${qtyVal}" required /></td>
          <td data-label="Avg Wt (KG)"><input type="text" inputmode="decimal" class="input nb-avgwt text-right" style="min-width:85px" value="${esc(avgStr)}" placeholder="e.g. 2.6" /></td>
          <td class="text-right nb-row-wt" data-label="Row Wt" style="white-space:nowrap">-</td>
          <td data-label="${billType === 'JobWork' ? 'Per-Stroke' : 'Rate'}"><input type="text" inputmode="decimal" class="input nb-price text-right" style="min-width:85px" value="${rate}" required /></td>
          <td class="text-right" data-label="Total"><strong class="nb-lt">${fmtRs(qtyVal * rate)}</strong></td>
          <td class="text-right m-del-cell"><button type="button" class="icon-btn nb-del" tabindex="-1">✕</button></td>
        `;
        const $qty = tr.querySelector('.nb-qty');
        const $avgwt = tr.querySelector('.nb-avgwt');
        const $price = tr.querySelector('.nb-price');
        const prodSS = createSearchSelect(tr.querySelector('.nb-row-prod'), {
          placeholder: 'Search SKU or chair model...',
          items: state.products,
          getLabel: (pr) => `${pr.sku} — ${pr.name}`,
          getSub: (pr) => `${billType === 'JobWork' ? 'Per-Stroke' : 'Rate'}: ${fmtRs(getRate(pr))}`,
          value: prod ? prod.id : null,
          onSelect: (pr) => {
            if (pr) {
              tr.querySelector('.nb-stk').textContent = billType === 'JobWork' ? pr.color : pr.stock_qty + ' pcs';
              $price.value = getRate(pr);
              recalc();
              $qty.focus();
              $qty.select();
            }
          },
        });
        tr._getProduct = () => prodSS.getSelected();
        $qty.addEventListener('input', recalc);
        $avgwt.addEventListener('input', recalc);
        $price.addEventListener('input', recalc);
        $qty.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); $avgwt.focus(); $avgwt.select(); }
        });
        $avgwt.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); $price.focus(); $price.select(); }
        });
        $price.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); quickSS.focus(); }
        });
        tr.querySelector('.nb-del').addEventListener('click', () => {
          if ($tbody.children.length > 1) {
            tr.remove();
            recalc();
          }
        });
        $tbody.appendChild(tr);
        recalc();
        if (focusQty) {
          $qty.focus();
          $qty.select();
        }
      };

      // Quick-add searchable product bar
      const quickSS = createSearchSelect(document.getElementById('nb-quick-prod-ss'), {
        placeholder: '⚡ Quick Add Chair Model: type SKU or name (or press Enter when empty → Discount)...',
        items: state.products,
        getLabel: (pr) => `${pr.sku} — ${pr.name} (${pr.color})`,
        getSub: (pr) => `${billType === 'JobWork' ? 'Per-Stroke' : 'Rate'}: ${fmtRs(getRate(pr))}`,
        onSelect: (pr) => {
          if (!pr) return;
          const first = $tbody.querySelector('tr');
          if ($tbody.children.length === 1 && first && !first._getProduct()) {
            first.remove();
          }
          quickSS.clear();
          addRow(pr, 100, true);
        },
        onEmptyEnter: () => {
          const hasAnyItem = [...$tbody.querySelectorAll('tr')].some((tr) => tr._getProduct());
          if (!hasAnyItem) return false;
          const disc = document.getElementById('nb-discount');
          disc.focus();
          disc.select();
          return true;
        },
      });

      if (editBill && Array.isArray(editBill.items) && editBill.items.length > 0) {
        editBill.items.forEach((it) => {
          const pr = state.products.find((p) => p.id === Number(it.product_id)) || null;
          addRow(pr, Number(it.qty || 1), false, Number(it.avg_weight_kg || 0), Number(it.unit_price || 0));
        });
        recalc();
      } else {
        addRow();
      }
      document.getElementById('nb-add-row').addEventListener('click', () => addRow());
      document.getElementById('nb-discount').addEventListener('input', recalc);
      document.getElementById('nb-date').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); partySS.focus(); }
      });
      document.getElementById('nb-discount').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const p = document.getElementById('nb-paid'); p.focus(); p.select(); }
      });
      document.getElementById('nb-paid').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); document.getElementById('nb-notes').focus(); }
      });
      document.getElementById('nb-account').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); document.getElementById('nb-notes').focus(); }
      });
      document.getElementById('nb-notes').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); submitBill(false); }
      });
      document.getElementById('nb-back').addEventListener('click', () => navigate('bills'));
      $content.querySelectorAll('[data-nbtype]').forEach((b) =>
        b.addEventListener('click', () => {
          billType = b.dataset.nbtype;
          selectedPartyId = null;
          renderForm();
        })
      );

      // Global keyboard shortcuts while on new_bill view
      if (window._nbKeyHandler) document.removeEventListener('keydown', window._nbKeyHandler);
      window._nbKeyHandler = (e) => {
        if (state.view !== 'new_bill') {
          document.removeEventListener('keydown', window._nbKeyHandler);
          return;
        }
        if (e.key === 'F9' || (e.ctrlKey && !e.shiftKey && e.key === 'Enter')) {
          e.preventDefault();
          submitBill(false);
        } else if (e.key === 'F10' || (e.ctrlKey && e.shiftKey && e.key === 'Enter')) {
          e.preventDefault();
          submitBill(true);
        } else if (e.altKey && e.key.toLowerCase() === 't') {
          e.preventDefault();
          const order = ['JobWork', 'Sale', 'Purchase'];
          billType = order[(order.indexOf(billType) + 1) % order.length];
          selectedPartyId = null;
          renderForm();
        } else if (e.altKey && e.key.toLowerCase() === 'p') {
          e.preventDefault();
          partySS.focus();
        } else if (e.altKey && e.key.toLowerCase() === 'i') {
          e.preventDefault();
          quickSS.focus();
        } else if (e.altKey && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          const d = document.getElementById('nb-discount');
          d.focus(); d.select();
        }
      };
      document.addEventListener('keydown', window._nbKeyHandler);

      setTimeout(() => (preParty ? quickSS.focus() : partySS.focus()), 30);
      enhanceSelects($content);

      const submitBill = async (andPrint = false) => {
        const party = partySS.getSelected();
        if (!party) {
          showToast(`Please select a ${targetType}`);
          return;
        }
        const items = [...$tbody.querySelectorAll('tr')]
          .map((tr) => {
            const pr = tr._getProduct();
            const qty = Number(tr.querySelector('.nb-qty').value || 0);
            return {
              product_id: pr ? pr.id : 0,
              qty,
              avg_weight_kg: Number(tr.querySelector('.nb-avgwt').value || 0),
              pipes_used: pr ? qty * Number(pr.pipes_per_unit || 0) : 0,
              unit_price: Number(tr.querySelector('.nb-price').value || 0),
            };
          })
          .filter((x) => x.product_id > 0 && x.qty > 0);

        if (items.length === 0) {
          showToast('Please add at least one product');
          return;
        }

        const payload = {
          bill_type: billType,
          party_id: party.id,
          bill_date: document.getElementById('nb-date').value,
          weight_kg: Number(document.getElementById('nb-weight-kg').value || 0),
          scrap_kg: Number(document.getElementById('nb-scrap-kg').value || 0),
          discount: Number(document.getElementById('nb-discount').value || 0),
          paid_amount: editBill ? 0 : Number(document.getElementById('nb-paid').value || 0),
          account_id: editBill ? 0 : Number(document.getElementById('nb-account').value || 0),
          notes: document.getElementById('nb-notes').value,
          items,
        };
        if (editBill) payload.id = editBill.id;
        const res = await api(editBill ? 'update_bill' : 'create_bill', { method: 'POST', body: payload });
        showToast(`${res.bill_no} ${editBill ? 'updated' : 'saved'}!`);
        if (andPrint) {
          const billsRes = await api('bills', { params: { type: billType } });
          const created = billsRes.bills.find((b) => b.id === res.id);
          await navigate('bills');
          if (created) printBill(created);
        } else {
          navigate('bills');
        }
      };

      document.getElementById('nb-form').addEventListener('submit', (e) => {
        e.preventDefault();
        submitBill(false);
      });
      document.getElementById('nb-save-print').addEventListener('click', () => submitBill(true));
    };

    renderForm();
  }

  function openReturnModal(bill) {
    if (!bill) return;
    openModal(
      `Return Items — ${bill.bill_no} (${bill.party_name})`,
      `<form id="ret-form">
        <div class="form-grid" style="margin-bottom:12px">
          <div class="form-group"><label>Return Date</label><input class="input" type="date" name="return_date" value="${todayStr()}" required /></div>
          <div class="form-group"><label>Reason / Notes</label><input class="input" name="notes" placeholder="e.g. Damaged / Returned" /></div>
        </div>
        <table class="plain-table">
          <thead><tr><th>Product</th><th class="text-right">Billed Qty</th><th class="text-right">Rate</th><th class="text-right">Return Qty</th></tr></thead>
          <tbody>
            ${bill.items
              .map(
                (it) => `<tr class="ret-row" data-pid="${it.product_id}" data-price="${it.unit_price}">
                  <td>${esc(it.product_name)}</td>
                  <td class="text-right">${it.qty}</td>
                  <td class="text-right">${fmtRs(it.unit_price)}</td>
                  <td class="text-right" style="width:100px"><input type="number" class="input ret-qty" min="0" max="${it.qty}" value="0" /></td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
        <div class="modal-footer"><button type="submit" class="btn btn-primary">Process Return &amp; Update Ledger</button></div>
      </form>`
    );
    document.getElementById('ret-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      const items = [...document.querySelectorAll('.ret-row')]
        .map((r) => ({ product_id: Number(r.dataset.pid), unit_price: Number(r.dataset.price), qty: Number(r.querySelector('.ret-qty').value || 0) }))
        .filter((x) => x.qty > 0);
      await api('create_return', { method: 'POST', body: { bill_id: bill.id, ...fd, items } });
      closeModal();
      showToast('Return processed & stock/ledger updated');
      renderBills();
    });
  }

  async function openPaymentModal(paymentType = 'Recovery', prePartyId = null) {
    await ensureLookups();
    const targetType = paymentType === 'SupplierPayment' ? 'Supplier' : 'Customer';
    const list = state.parties.filter((p) => p.party_type === targetType);
    openModal(
      paymentType === 'SupplierPayment' ? 'Pay Supplier' : 'Customer Recovery',
      `<form id="pay-form" class="form-grid">
        <input type="hidden" name="payment_type" value="${paymentType}" />
        <div class="form-group full"><label>${targetType} *</label><select name="party_id" required><option value="">Select...</option>${list.map((p) => `<option value="${p.id}" ${prePartyId === p.id ? 'selected' : ''}>${esc(p.name)} (Bal: ${fmtRs(p.current_balance)})</option>`).join('')}</select></div>
        <div class="form-group"><label>Account *</label><select name="account_id" required>${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Date *</label><input class="input" type="date" name="payment_date" value="${todayStr()}" required /></div>
        <div class="form-group"><label>Amount (Rs.) *</label><input class="input" type="number" min="1" name="amount" required /></div>
        <div class="form-group"><label>Reference #</label><input class="input" name="reference_no" /></div>
        <div class="form-group full"><label>Notes</label><input class="input" name="notes" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Payment</button></div>
      </form>`
    );
    document.getElementById('pay-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('create_payment', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Payment saved');
      navigate(state.view, { partyId: state.selectedPartyId });
    });
  }

  function openCategoryModal(cat = null) {
    openModal(
      cat ? 'Edit Category' : 'Add Category',
      `<form id="cat-form" class="form-grid">
        <div class="form-group full"><label>Category Name *</label><input class="input" name="name" required value="${esc(cat?.name || '')}" /></div>
        <div class="form-group full"><label>Description</label><input class="input" name="description" value="${esc(cat?.description || '')}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Category</button></div>
      </form>`
    );
    document.getElementById('cat-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (cat) fd.id = cat.id;
      await api('save_category', { method: 'POST', body: fd });
      closeModal();
      showToast('Category saved');
      renderProducts();
    });
  }

  async function openProductModal(pr = null) {
    await ensureLookups();
    openModal(
      pr ? 'Edit Chair Model' : 'Add Chair Model',
      `<form id="pr-form" class="form-grid">
        <div class="form-group"><label>SKU *</label><input class="input" name="sku" required value="${esc(pr?.sku || '')}" /></div>
        <div class="form-group"><label>Chair Model Name *</label><input class="input" name="name" required value="${esc(pr?.name || '')}" /></div>
        <div class="form-group"><label>Category *</label><select name="category_id" required>${state.categories.map((c) => `<option value="${c.id}" ${pr?.category_id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Color</label><input class="input" name="color" value="${esc(pr?.color || 'Assorted')}" /></div>
        <div class="form-group"><label>Per-Stroke Molding Rate (Rs.) *</label><input class="input" type="number" name="molding_rate" value="${pr ? pr.molding_rate : 250}" required /></div>
        <div class="form-group"><label>Sale Rate (if sold directly)</label><input class="input" type="number" name="unit_price" value="${pr ? pr.unit_price : 1200}" /></div>
        <div class="form-group"><label>Track Stock?</label><select name="track_stock"><option value="0" ${!pr || !Number(pr.track_stock) ? 'selected' : ''}>No (Job-Work / Molding Only)</option><option value="1" ${pr && Number(pr.track_stock) ? 'selected' : ''}>Yes (Track Finished Stock)</option></select></div>
        <div class="form-group"><label>Stock Qty (if tracked)</label><input class="input" type="number" name="stock_qty" value="${pr ? pr.stock_qty : 0}" /></div>
        <div class="form-group full"><label>Pipes per Chair (e.g. 4 for pipe-leg chairs, 0 if none)</label><input class="input" type="number" min="0" name="pipes_per_unit" value="${pr ? Number(pr.pipes_per_unit || 0) : 0}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Chair Model</button></div>
      </form>`
    );
    document.getElementById('pr-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (pr) fd.id = pr.id;
      await api('save_product', { method: 'POST', body: fd });
      closeModal();
      showToast('Product saved');
      renderProducts();
    });
  }

  function openExpenseAccountModal() {
    openModal(
      'Add Expense Account',
      `<form id="ea-form" class="form-grid">
        <div class="form-group full"><label>Expense Account Name *</label><input class="input" name="name" required placeholder="e.g. Generator Diesel" /></div>
        <div class="form-group full"><label>Description</label><input class="input" name="description" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save</button></div>
      </form>`
    );
    document.getElementById('ea-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('save_expense_account', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Expense account added');
      renderExpenses();
    });
  }

  async function openExpenseModal(expAccounts) {
    await ensureLookups();
    openModal(
      'Record Expense',
      `<form id="exp-form" class="form-grid">
        <div class="form-group"><label>Expense Account *</label><select name="expense_account_id" required>${expAccounts.map((ea) => `<option value="${ea.id}">${esc(ea.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Paid From Account *</label><select name="account_id" required>${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Date</label><input class="input" type="date" name="expense_date" value="${todayStr()}" required /></div>
        <div class="form-group"><label>Amount (Rs.) *</label><input class="input" type="number" min="1" name="amount" required /></div>
        <div class="form-group full"><label>Description *</label><input class="input" name="description" required /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Expense</button></div>
      </form>`
    );
    document.getElementById('exp-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('create_expense', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Expense recorded');
      renderExpenses();
    });
  }

  function openStaffModal(st = null) {
    openModal(
      st ? 'Edit Staff' : 'Add Staff Member',
      `<form id="st-form" class="form-grid">
        <div class="form-group"><label>Name *</label><input class="input" name="name" required value="${esc(st?.name || '')}" /></div>
        <div class="form-group"><label>Designation</label><input class="input" name="designation" value="${esc(st?.designation || 'Machine Operator')}" /></div>
        <div class="form-group"><label>Phone</label><input class="input" name="phone" value="${esc(st?.phone || '')}" /></div>
        <div class="form-group"><label>Monthly Salary</label><input class="input" type="number" name="monthly_salary" value="${st ? st.monthly_salary : 30000}" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Staff</button></div>
      </form>`
    );
    document.getElementById('st-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (st) fd.id = st.id;
      await api('save_staff', { method: 'POST', body: fd });
      closeModal();
      showToast('Staff saved');
      renderStaff();
    });
  }

  async function openStaffTxModal(staffId) {
    await ensureLookups();
    openModal(
      'Staff Salary / Advance Entry',
      `<form id="stx-form" class="form-grid">
        <input type="hidden" name="staff_id" value="${staffId}" />
        <div class="form-group"><label>Transaction Type *</label><select name="tx_type"><option value="SalaryPaid">Salary Paid</option><option value="Advance">Advance</option><option value="SalaryAccrual">Post Monthly Salary (Accrual)</option></select></div>
        <div class="form-group"><label>Account (for Paid/Advance)</label><select name="account_id">${state.accounts.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div>
        <div class="form-group"><label>Date</label><input class="input" type="date" name="tx_date" value="${todayStr()}" required /></div>
        <div class="form-group"><label>Amount (Rs.) *</label><input class="input" type="number" min="1" name="amount" required /></div>
        <div class="form-group full"><label>Notes</label><input class="input" name="notes" /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save Entry</button></div>
      </form>`
    );
    document.getElementById('stx-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('create_staff_tx', { method: 'POST', body: Object.fromEntries(new FormData(e.target).entries()) });
      closeModal();
      showToast('Staff entry saved');
      navigate(state.view, { staffId: state.selectedStaffId });
    });
  }

  function openUserModal(u = null) {
    openModal(
      u ? 'Edit User' : 'Add User',
      `<form id="u-form" class="form-grid">
        <div class="form-group"><label>Username *</label><input class="input" name="username" required value="${esc(u?.username || '')}" /></div>
        <div class="form-group"><label>Full Name *</label><input class="input" name="full_name" required value="${esc(u?.full_name || '')}" /></div>
        <div class="form-group"><label>Role *</label><select name="role"><option ${u?.role==='Admin'?'selected':''}>Admin</option><option ${u?.role==='Manager'?'selected':''}>Manager</option><option ${u?.role==='Accountant'?'selected':''}>Accountant</option><option ${u?.role==='Operator'?'selected':''}>Operator</option></select></div>
        <div class="form-group"><label>Status</label><select name="is_active"><option value="1" ${!u || u.is_active ? 'selected' : ''}>Active</option><option value="0" ${u && !u.is_active ? 'selected' : ''}>Disabled</option></select></div>
        <div class="form-group full"><label>Password ${u ? '(leave blank to keep current)' : '*'}</label><input class="input" type="password" name="password" ${u ? '' : 'required'} /></div>
        <div class="modal-footer form-group full"><button type="submit" class="btn btn-primary">Save User</button></div>
      </form>`
    );
    document.getElementById('u-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (u) fd.id = u.id;
      await api('save_user', { method: 'POST', body: fd });
      closeModal();
      showToast('User saved');
      renderUsers();
    });
  }

  window.addEventListener('popstate', () => {
    if (!state.user) return;
    const { view, extra } = getRouteFromUrl();
    navigate(view, { ...extra, skipUrl: true });
  });

  // Global shortcut: Alt+N opens New Bill without mouse
  document.addEventListener('keydown', (e) => {
    if (state.user && e.altKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      navigate('new_bill', { billType: 'JobWork' });
    }
  });

  // Boot
  api('me')
    .then((res) => (res.user ? showApp(res.user) : showLogin()))
    .catch(() => showLogin());
})();
