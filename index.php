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
</head>
<body>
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
    <aside class="sidebar no-print" id="sidebar">
      <div class="brand">
        <div class="brand-logo">🪑</div>
        <div>
          <div class="brand-title">Style Molded</div>
          <div class="brand-sub">Factory ERP</div>
        </div>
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

      <main class="content" id="app-content">
        <div class="loading-state">Loading...</div>
      </main>
    </div>

    <!-- Mobile Bottom Navigation -->
    <nav class="bottom-nav no-print">
      <button class="bottom-item active" data-view="dashboard"><span>📊</span><small>Home</small></button>
      <button class="bottom-item" data-view="accounts"><span>🏦</span><small>Accounts</small></button>
      <button class="bottom-item" data-view="parties"><span>📒</span><small>Ledgers</small></button>
      <button class="bottom-item" data-view="bills"><span>🧾</span><small>Bills</small></button>
      <button class="bottom-item" data-view="products"><span>🪑</span><small>Stock</small></button>
      <button class="bottom-item" data-view="staff"><span>👷</span><small>Staff</small></button>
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
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js"></script>
  <script src="assets/app.js?v=<?= filemtime(__DIR__ . '/assets/app.js') ?>"></script>
</body>
</html>
