<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <meta name="theme-color" content="#0f766e" />
  <title>Style Molded Furniture — Factory ERP &amp; Accounts</title>
  <link rel="manifest" href="manifest.json" />
  <link rel="stylesheet" href="https://cdn.datatables.net/2.1.8/css/dataTables.dataTables.min.css" />
  <link rel="stylesheet" href="assets/styles.css?v=<?= filemtime(__DIR__ . '/assets/styles.css') ?>" />
  <link rel="stylesheet" href="assets/mobile.css?v=<?= filemtime(__DIR__ . '/assets/mobile.css') ?>" />
</head>
<body>
  <!-- Mobile Branded Splash (hidden on desktop) -->
  <div id="mobile-splash" class="no-print">
    <div class="ms-logo">
      <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
        <path d="M6 3v9h12V3" /><path d="M6 12v9" /><path d="M18 12v9" /><path d="M4 12h16" />
      </svg>
    </div>
    <div class="ms-title">Style Molded Furniture</div>
    <div class="ms-sub">Chair Molding &amp; Factory ERP</div>
    <div class="ms-bar"><div class="ms-bar-fill"></div></div>
  </div>
  <!-- Login Screen -->
  <div id="login-screen" class="login-screen hidden">
    <div class="login-card">
      <div class="login-brand">
        <div class="brand-logo">🪑</div>
        <div>
          <h1>Style Molded Furniture</h1>
          <p>Plastic Chairs Molding &amp; Factory ERP</p>
        </div>
      </div>
      <form id="login-form">
        <div class="form-group">
          <label>Username</label>
          <input class="input" name="username" required placeholder="admin" autofocus />
        </div>
        <div class="form-group" style="margin-top:12px">
          <label>Password</label>
          <input class="input" type="password" name="password" required placeholder="••••••••" />
        </div>
        <div id="login-error" class="login-error hidden"></div>
        <button type="submit" class="btn btn-primary" style="width:100%;margin-top:16px;padding:11px">Sign In</button>
      </form>
      <div class="login-roles-hint">
        <strong>Demo Roles:</strong><br />
        Admin: <code>admin / admin123</code> • Manager: <code>manager / manager123</code><br />
        Accountant: <code>accountant / acc123</code> • Operator: <code>operator / op123</code>
      </div>
    </div>
  </div>

  <!-- App Shell -->
  <div class="app-shell hidden" id="app-shell">
    <div class="sidebar-backdrop hidden no-print" id="sidebar-backdrop"></div>
    <aside class="sidebar no-print" id="sidebar">
      <div class="brand">
        <div class="brand-logo">🪑</div>
        <div>
          <div class="brand-title">Style Molded</div>
          <div class="brand-sub">Factory ERP</div>
        </div>
        <button class="icon-btn mobile-close-btn" id="btn-sidebar-close" aria-label="Close Menu">✕</button>
      </div>

      <nav class="nav-list" id="sidebar-nav">
        <button class="nav-item active" data-view="dashboard"><span class="nav-icon">📊</span><span>Dashboard</span></button>
        <button class="nav-item" data-view="reports"><span class="nav-icon">📈</span><span>Reports &amp; P&amp;L</span></button>
        <button class="nav-item" data-view="accounts"><span class="nav-icon">🏦</span><span>Accounts (Cash/Bank)</span></button>
        <button class="nav-item" data-view="parties"><span class="nav-icon">📒</span><span>Parties &amp; Ledgers</span></button>
        <button class="nav-item" data-view="bills"><span class="nav-icon">🧾</span><span>Bills &amp; Returns</span></button>
        <button class="nav-item" data-view="payments"><span class="nav-icon">💵</span><span>Recoveries &amp; Payments</span></button>
        <button class="nav-item" data-view="raw_material"><span class="nav-icon">⚖️</span><span>Raw Material &amp; Scrap</span></button>
        <button class="nav-item" data-view="products"><span class="nav-icon">🪑</span><span>Models &amp; Categories</span></button>
        <button class="nav-item" data-view="expenses"><span class="nav-icon">📉</span><span>Expense Accounts</span></button>
        <button class="nav-item" data-view="staff"><span class="nav-icon">👷</span><span>Staff &amp; Salaries</span></button>
        <button class="nav-item hidden" data-view="users" id="nav-users"><span class="nav-icon">🔐</span><span>Users &amp; Roles</span></button>
      </nav>

      <div class="sidebar-footer">
        <div class="user-pill">
          <div class="user-avatar" id="user-avatar">A</div>
          <div style="min-width:0;flex:1">
            <div class="user-name" id="user-name">User</div>
            <div class="user-role" id="user-role">Role</div>
          </div>
          <button class="icon-btn" id="btn-logout" title="Logout" style="color:#94a3b8">⏻</button>
        </div>
      </div>
    </aside>

    <div class="main-wrap">
      <header class="topbar no-print">
        <div class="topbar-left">
          <button class="icon-btn mobile-menu-btn" id="btn-mobile-menu" aria-label="Menu">☰</button>
          <div>
            <h1 class="page-title" id="page-title">Dashboard</h1>
          </div>
        </div>
        <div class="topbar-actions">
          <span class="badge badge-teal" id="topbar-role-badge">Admin</span>
          <button class="btn btn-outline btn-sm hidden" id="btn-sync-status" title="Hybrid Cloud Sync">🔄 Sync</button>
          <button class="btn btn-outline btn-sm" id="btn-quick-payment">+ Payment</button>
          <button class="btn btn-primary btn-sm" id="btn-quick-bill">+ New Bill</button>
        </div>
      </header>

      <div id="top-progress-bar" class="hidden no-print"><div class="tpb-fill"></div></div>

      <main class="content" id="app-content">
        <div class="loading-state">Loading...</div>
      </main>
    </div>

    <!-- Mobile Bottom Navigation -->
    <nav class="bottom-nav no-print">
      <button class="bottom-item active" data-view="dashboard">
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        <small>Home</small>
      </button>
      <button class="bottom-item" data-view="parties">
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        <small>Ledgers</small>
      </button>
      <button class="bottom-item" data-view="bills">
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        <small>Bills</small>
      </button>
      <button class="bottom-item" data-view="raw_material">
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        <small>Dana</small>
      </button>
      <button class="bottom-item" id="btn-bottom-more">
        <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
        <small>More</small>
      </button>
    </nav>
  </div>

  <!-- Printable Invoice / Ledger Area -->
  <div id="print-area" class="print-only"></div>

  <!-- Modal -->
  <div class="modal-backdrop hidden no-print" id="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h2 id="modal-title">Modal</h2>
        <button class="icon-btn" id="modal-close" aria-label="Close">✕</button>
      </div>
      <div class="modal-body" id="modal-body"></div>
    </div>
  </div>

  <div class="toast hidden no-print" id="toast"></div>

  <script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
  <script src="https://cdn.datatables.net/2.1.8/js/dataTables.min.js"></script>
  <script src="assets/vendor/jspdf.umd.min.js"></script>
  <script src="assets/vendor/jspdf.plugin.autotable.min.js"></script>
  <script src="assets/vendor/html2canvas.min.js"></script>
  <script src="assets/app.js?v=<?= filemtime(__DIR__ . '/assets/app.js') ?>"></script>
</body>
</html>
