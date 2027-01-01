<?php
declare(strict_types=1);

session_start();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/sync.php';

function json_response(array $data, int $status = 200): void {
    if ($status >= 200 && $status < 300) {
        flush_sync_outbox_op();
    }
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

function get_json_input(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) return $_POST;
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function current_user(): ?array {
    return $_SESSION['user'] ?? null;
}

function require_auth(): array {
    $u = current_user();
    if (!$u) json_response(['error' => 'Unauthorized. Please login.', 'auth_required' => true], 401);
    return $u;
}

function require_role(array $allowed): array {
    $u = require_auth();
    if (!in_array($u['role'], $allowed, true)) {
        json_response(['error' => 'Access denied for role: ' . $u['role']], 403);
    }
    return $u;
}

function compute_account_balance(PDO $pdo, int $accountId, float $opening): float {
    $inPay = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE account_id=$accountId AND payment_type='Recovery'")->fetchColumn();
    $outPay = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE account_id=$accountId AND payment_type='SupplierPayment'")->fetchColumn();
    $outExp = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM expenses WHERE account_id=$accountId")->fetchColumn();
    $outStaff = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM staff_transactions WHERE account_id=$accountId AND tx_type IN ('SalaryPaid','Advance')")->fetchColumn();
    $inTr = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM account_transfers WHERE to_account_id=$accountId")->fetchColumn();
    $outTr = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM account_transfers WHERE from_account_id=$accountId")->fetchColumn();
    return $opening + $inPay + $inTr - $outPay - $outExp - $outStaff - $outTr;
}

function get_party_material_summary(PDO $pdo, int $partyId): array {
    $inKg = (float)$pdo->query("SELECT COALESCE(SUM(weight_kg),0) FROM raw_material_entries WHERE party_id=$partyId AND entry_type='MaterialIn' AND COALESCE(tracking_type,'Weight')='Weight'")->fetchColumn();
    $scrapEntryKg = (float)$pdo->query("SELECT COALESCE(SUM(weight_kg),0) FROM raw_material_entries WHERE party_id=$partyId AND entry_type='ScrapOut' AND COALESCE(tracking_type,'Weight')='Weight'")->fetchColumn();
    $usedBillKg = (float)$pdo->query("SELECT COALESCE(SUM(weight_kg),0) FROM bills WHERE party_id=$partyId AND bill_type IN ('JobWork','Sale')")->fetchColumn();
    $scrapBillKg = (float)$pdo->query("SELECT COALESCE(SUM(scrap_kg),0) FROM bills WHERE party_id=$partyId AND bill_type IN ('JobWork','Sale')")->fetchColumn();
    $scrapTotal = $scrapEntryKg + $scrapBillKg;

    $pipesIn = (int)$pdo->query("SELECT COALESCE(SUM(unit_qty),0) FROM raw_material_entries WHERE party_id=$partyId AND entry_type='MaterialIn' AND tracking_type='Piece'")->fetchColumn();
    $pipesOutEntry = (int)$pdo->query("SELECT COALESCE(SUM(unit_qty),0) FROM raw_material_entries WHERE party_id=$partyId AND entry_type='ScrapOut' AND tracking_type='Piece'")->fetchColumn();
    $pipesUsedBill = (int)$pdo->query("SELECT COALESCE(SUM(pipes_used),0) FROM bills WHERE party_id=$partyId AND bill_type IN ('JobWork','Sale')")->fetchColumn();
    $pipesUsedTotal = $pipesUsedBill + $pipesOutEntry;

    return [
        'material_in_kg' => $inKg,
        'used_kg' => $usedBillKg,
        'scrap_kg' => $scrapTotal,
        'balance_kg' => $inKg - $usedBillKg - $scrapTotal,
        'pipes_in' => $pipesIn,
        'pipes_used' => $pipesUsedTotal,
        'pipes_balance' => $pipesIn - $pipesUsedTotal,
    ];
}

try {
    $driver = null;
    $pdo = get_db($driver);
    $action = $_GET['action'] ?? 'me';
    $method = $_SERVER['REQUEST_METHOD'];

    // Public auth endpoints
    if ($action === 'login') {
        if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
        $in = get_json_input();
        $username = trim((string)($in['username'] ?? ''));
        $password = (string)($in['password'] ?? '');
        $stmt = $pdo->prepare("SELECT * FROM users WHERE username = ? AND is_active = 1");
        $stmt->execute([$username]);
        $user = $stmt->fetch();
        if (!$user || !password_verify($password, $user['password_hash'])) {
            json_response(['error' => 'Invalid username or password'], 401);
        }
        $_SESSION['user'] = [
            'id' => (int)$user['id'],
            'username' => $user['username'],
            'full_name' => $user['full_name'],
            'role' => $user['role'],
        ];
        json_response(['user' => $_SESSION['user']]);
    }

    if ($action === 'logout') {
        session_destroy();
        json_response(['ok' => true]);
    }

    if ($action === 'me') {
        json_response(['user' => current_user(), 'db_driver' => $driver]);
    }

    // Remote server sync endpoints (authenticate via session OR sync_user/sync_pass)
    if ($action === 'sync_pull') {
        $in = $method === 'POST' ? get_json_input() : $_GET;
        require_sync_auth($pdo, $in);
        json_response([
            'ok' => true,
            'server_time' => date('Y-m-d H:i:s'),
            'db_driver' => $driver,
            'tables' => export_sync_tables($pdo),
        ]);
    }

    if ($action === 'sync_push') {
        if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
        $in = get_json_input();
        $syncUser = require_sync_auth($pdo, $in);
        $ops = $in['ops'] ?? [];
        if (!is_array($ops)) json_response(['error' => 'Invalid ops payload'], 422);

        $appliedIds = [];
        $errors = [];
        foreach ($ops as $op) {
            $opId = (int)($op['id'] ?? 0);
            $opAction = (string)($op['action'] ?? '');
            $opPayload = is_array($op['payload'] ?? null) ? $op['payload'] : [];
            if ($opAction === '') continue;
            $pdo->beginTransaction();
            try {
                replay_sync_op($pdo, $driver, $syncUser, $opAction, $opPayload);
                $pdo->commit();
                if ($opId > 0) $appliedIds[] = $opId;
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                $errors[] = ['id' => $opId, 'action' => $opAction, 'error' => $e->getMessage()];
            }
        }
        json_response(['ok' => true, 'applied_ids' => $appliedIds, 'errors' => $errors]);
    }

    // All other endpoints require authentication
    $user = require_auth();

    // Auto-queue local SQLite writes for Hybrid Sync
    if ($driver === 'sqlite' && $method === 'POST' && in_array($action, syncable_actions(), true)) {
        $GLOBALS['_SYNC_PENDING_OP'] = [
            'pdo' => $pdo,
            'action' => $action,
            'payload' => enrich_sync_payload($pdo, $action, get_json_input()),
        ];
    }

    switch ($action) {
        /* ---------------- DASHBOARD ---------------- */
        case 'dashboard': {
            $monthStart = date('Y-m-01');
            $accounts = $pdo->query("SELECT * FROM accounts ORDER BY id ASC")->fetchAll();
            $totalCashBank = 0.0;
            foreach ($accounts as &$a) {
                $a['current_balance'] = compute_account_balance($pdo, (int)$a['id'], (float)$a['opening_balance']);
                $totalCashBank += $a['current_balance'];
            }
            unset($a);

            // Customer Receivable & Supplier Payable
            $custParties = $pdo->query("SELECT id, opening_balance FROM parties WHERE party_type='Customer'")->fetchAll();
            $totalReceivable = 0.0;
            foreach ($custParties as $cp) {
                $pid = (int)$cp['id'];
                $b = (float)$pdo->query("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE party_id=$pid AND bill_type IN ('Sale','JobWork')")->fetchColumn();
                $r = (float)$pdo->query("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.party_id=$pid AND b.bill_type IN ('Sale','JobWork')")->fetchColumn();
                $p = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE party_id=$pid AND payment_type='Recovery'")->fetchColumn();
                $totalReceivable += (float)$cp['opening_balance'] + $b - $r - $p;
            }

            $supParties = $pdo->query("SELECT id, opening_balance FROM parties WHERE party_type='Supplier'")->fetchAll();
            $totalPayable = 0.0;
            foreach ($supParties as $sp) {
                $pid = (int)$sp['id'];
                $b = (float)$pdo->query("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE party_id=$pid AND bill_type='Purchase'")->fetchColumn();
                $r = (float)$pdo->query("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.party_id=$pid AND b.bill_type='Purchase'")->fetchColumn();
                $p = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE party_id=$pid AND payment_type='SupplierPayment'")->fetchColumn();
                $totalPayable += (float)$sp['opening_balance'] + $b - $r - $p;
            }

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE bill_type IN ('Sale','JobWork') AND bill_date >= ?");
            $stmt->execute([$monthStart]);
            $monthSales = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(bi.qty),0) FROM bill_items bi JOIN bills b ON b.id=bi.bill_id WHERE b.bill_type IN ('Sale','JobWork') AND b.bill_date >= ?");
            $stmt->execute([$monthStart]);
            $monthStrokes = (int)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM payments WHERE payment_type='Recovery' AND payment_date >= ?");
            $stmt->execute([$monthStart]);
            $monthRecoveries = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM expenses WHERE expense_date >= ?");
            $stmt->execute([$monthStart]);
            $monthExpenses = (float)$stmt->fetchColumn();

            $totalUnits = (int)$pdo->query("SELECT COALESCE(SUM(stock_qty),0) FROM products")->fetchColumn();
            $stockValue = (float)$pdo->query("SELECT COALESCE(SUM(stock_qty * unit_price),0) FROM products")->fetchColumn();
            $lowStock = $pdo->query("SELECT id, sku, name, stock_qty, min_stock FROM products WHERE stock_qty <= min_stock ORDER BY stock_qty ASC LIMIT 6")->fetchAll();

            $recentBills = $pdo->query("
                SELECT b.id, b.bill_no, b.bill_type, b.bill_date, b.total_amount, p.name AS party_name, p.id AS party_id
                FROM bills b JOIN parties p ON p.id = b.party_id
                ORDER BY b.bill_date DESC, b.id DESC LIMIT 6
            ")->fetchAll();

            $trend = [];
            for ($i = 5; $i >= 0; $i--) {
                $m = date('Y-m', strtotime("-$i months"));
                $label = date('M', strtotime("-$i months"));
                $sStmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE bill_type IN ('Sale','JobWork') AND bill_date LIKE ?");
                $sStmt->execute([$m . '%']);
                $rStmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM payments WHERE payment_type='Recovery' AND payment_date LIKE ?");
                $rStmt->execute([$m . '%']);
                $trend[] = ['month' => $label, 'sales' => (float)$sStmt->fetchColumn(), 'recoveries' => (float)$rStmt->fetchColumn()];
            }

            json_response([
                'db_driver' => $driver,
                'kpis' => [
                    'total_cash_bank' => $totalCashBank,
                    'total_receivable' => $totalReceivable,
                    'total_payable' => $totalPayable,
                    'month_sales' => $monthSales,
                    'month_strokes' => $monthStrokes,
                    'month_recoveries' => $monthRecoveries,
                    'month_expenses' => $monthExpenses,
                    'total_units' => $totalUnits,
                    'stock_value' => $stockValue,
                ],
                'accounts' => $accounts,
                'low_stock' => $lowStock,
                'recent_bills' => $recentBills,
                'trend' => $trend,
            ]);
        }

        case 'reports': {
            $from = trim((string)($_GET['from'] ?? ''));
            $to = trim((string)($_GET['to'] ?? ''));

            $dateCond = function (string $col) use ($from, $to): array {
                $clauses = [];
                $params = [];
                if ($from !== '') {
                    $clauses[] = "$col >= ?";
                    $params[] = $from;
                }
                if ($to !== '') {
                    $clauses[] = "$col <= ?";
                    $params[] = $to;
                }
                return [$clauses ? ' AND ' . implode(' AND ', $clauses) : '', $params];
            };

            [$bWhere, $bParams] = $dateCond('b.bill_date');
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills b WHERE b.bill_type='JobWork' $bWhere");
            $stmt->execute($bParams);
            $jobworkSales = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills b WHERE b.bill_type='Sale' $bWhere");
            $stmt->execute($bParams);
            $directSales = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(weight_kg),0) AS w, COALESCE(SUM(scrap_kg),0) AS s FROM bills b WHERE b.bill_type IN ('JobWork','Sale') $bWhere");
            $stmt->execute($bParams);
            $wRow = $stmt->fetch() ?: ['w' => 0, 's' => 0];

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(bi.qty),0) FROM bill_items bi JOIN bills b ON b.id=bi.bill_id WHERE b.bill_type IN ('JobWork','Sale') $bWhere");
            $stmt->execute($bParams);
            $totalStrokes = (int)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills b WHERE b.bill_type='Purchase' $bWhere");
            $stmt->execute($bParams);
            $purchases = (float)$stmt->fetchColumn();

            [$rWhere, $rParams] = $dateCond('br.return_date');
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.bill_type IN ('JobWork','Sale') $rWhere");
            $stmt->execute($rParams);
            $salesReturns = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.bill_type='Purchase' $rWhere");
            $stmt->execute($rParams);
            $purchaseReturns = (float)$stmt->fetchColumn();

            [$pWhere, $pParams] = $dateCond('p.payment_date');
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.payment_type='Recovery' $pWhere");
            $stmt->execute($pParams);
            $recoveries = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM payments p WHERE p.payment_type='SupplierPayment' $pWhere");
            $stmt->execute($pParams);
            $supplierPayments = (float)$stmt->fetchColumn();

            [$eWhere, $eParams] = $dateCond('e.expense_date');
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM expenses e WHERE 1=1 $eWhere");
            $stmt->execute($eParams);
            $expensesTotal = (float)$stmt->fetchColumn();

            [$sWhere, $sParams] = $dateCond('st.tx_date');
            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM staff_transactions st WHERE st.tx_type IN ('SalaryPaid','Advance') $sWhere");
            $stmt->execute($sParams);
            $staffPaid = (float)$stmt->fetchColumn();

            $stmt = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM staff_transactions st WHERE st.tx_type='SalaryAccrual' $sWhere");
            $stmt->execute($sParams);
            $staffAccrued = (float)$stmt->fetchColumn();

            $totalSales = $jobworkSales + $directSales;
            $netSales = $totalSales - $salesReturns;
            $netPurchases = $purchases - $purchaseReturns;
            $grossProfit = $netSales - $netPurchases;
            $netProfit = $grossProfit - $expensesTotal - $staffPaid;

            $stmt = $pdo->prepare("
                SELECT pr.id, pr.sku, pr.name AS product_name, pr.color, COALESCE(c.name,'') AS category_name,
                       SUM(bi.qty) AS total_qty, SUM(bi.line_total) AS total_amount
                FROM bill_items bi
                JOIN bills b ON b.id = bi.bill_id
                JOIN products pr ON pr.id = bi.product_id
                LEFT JOIN categories c ON c.id = pr.category_id
                WHERE b.bill_type IN ('JobWork','Sale') $bWhere
                GROUP BY pr.id, pr.sku, pr.name, pr.color, c.name
                ORDER BY total_amount DESC, total_qty DESC
            ");
            $stmt->execute($bParams);
            $modelSales = $stmt->fetchAll();

            $stmt = $pdo->prepare("
                SELECT b.id, b.bill_no, b.bill_type, b.bill_date, b.weight_kg, b.scrap_kg, b.total_amount, p.name AS party_name
                FROM bills b
                JOIN parties p ON p.id = b.party_id
                WHERE 1=1 $bWhere
                ORDER BY b.bill_date DESC, b.id DESC
            ");
            $stmt->execute($bParams);
            $billsList = $stmt->fetchAll();

            $partiesAll = $pdo->query("SELECT * FROM parties ORDER BY party_type ASC, name ASC")->fetchAll();
            $partyBalances = [];
            foreach ($partiesAll as $pt) {
                $pid = (int)$pt['id'];
                $isSup = $pt['party_type'] === 'Supplier';
                $btFilter = $isSup ? "bill_type='Purchase'" : "bill_type IN ('Sale','JobWork')";
                $ptFilter = $isSup ? "payment_type='SupplierPayment'" : "payment_type='Recovery'";
                $tb = (float)$pdo->query("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE party_id=$pid AND $btFilter")->fetchColumn();
                $tr = (float)$pdo->query("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.party_id=$pid AND $btFilter")->fetchColumn();
                $tp = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE party_id=$pid AND $ptFilter")->fetchColumn();
                $ms = !$isSup ? get_party_material_summary($pdo, $pid) : ['material_in_kg' => 0, 'used_kg' => 0, 'scrap_kg' => 0, 'balance_kg' => 0, 'pipes_in' => 0, 'pipes_used' => 0, 'pipes_balance' => 0];
                $partyBalances[] = [
                    'id' => $pid,
                    'party_type' => $pt['party_type'],
                    'name' => $pt['name'],
                    'city' => $pt['city'],
                    'phone' => $pt['phone'],
                    'opening_balance' => (float)$pt['opening_balance'],
                    'total_bills' => $tb,
                    'total_returns' => $tr,
                    'total_payments' => $tp,
                    'current_balance' => (float)$pt['opening_balance'] + $tb - $tr - $tp,
                    'material_in_kg' => $ms['material_in_kg'],
                    'used_kg' => $ms['used_kg'],
                    'scrap_kg' => $ms['scrap_kg'],
                    'material_balance_kg' => $ms['balance_kg'],
                    'pipes_in' => $ms['pipes_in'],
                    'pipes_used' => $ms['pipes_used'],
                    'pipes_balance' => $ms['pipes_balance'],
                ];
            }

            [$rmWhere, $rmParams] = $dateCond('rm.entry_date');
            $stmt = $pdo->prepare("
                SELECT rm.material_name, rm.color, rm.entry_type, SUM(rm.unit_qty) AS total_units, SUM(rm.weight_kg) AS total_kg
                FROM raw_material_entries rm
                WHERE 1=1 $rmWhere
                GROUP BY rm.material_name, rm.color, rm.entry_type
                ORDER BY total_kg DESC
            ");
            $stmt->execute($rmParams);
            $materialBreakdown = $stmt->fetchAll();

            $stmt = $pdo->prepare("
                SELECT ea.name AS account_name, COALESCE(ea.description, '') AS category, COUNT(e.id) AS tx_count, COALESCE(SUM(e.amount),0) AS total_amount
                FROM expense_accounts ea
                LEFT JOIN expenses e ON e.expense_account_id = ea.id $eWhere
                GROUP BY ea.id, ea.name, ea.description
                ORDER BY total_amount DESC, ea.name ASC
            ");
            $stmt->execute($eParams);
            $expenseBreakdown = $stmt->fetchAll();

            $stmt = $pdo->prepare("
                SELECT s.id, s.name, s.designation, s.monthly_salary,
                       COALESCE(SUM(CASE WHEN st.tx_type='SalaryAccrual' THEN st.amount ELSE 0 END), 0) AS accrued,
                       COALESCE(SUM(CASE WHEN st.tx_type='SalaryPaid' THEN st.amount ELSE 0 END), 0) AS paid,
                       COALESCE(SUM(CASE WHEN st.tx_type='Advance' THEN st.amount ELSE 0 END), 0) AS advance
                FROM staff s
                LEFT JOIN staff_transactions st ON st.staff_id = s.id $sWhere
                GROUP BY s.id, s.name, s.designation, s.monthly_salary
                ORDER BY s.name ASC
            ");
            $stmt->execute($sParams);
            $staffSummary = $stmt->fetchAll();

            json_response([
                'from' => $from,
                'to' => $to,
                'summary' => [
                    'jobwork_sales' => $jobworkSales,
                    'direct_sales' => $directSales,
                    'total_sales' => $totalSales,
                    'sales_returns' => $salesReturns,
                    'net_sales' => $netSales,
                    'purchases' => $purchases,
                    'purchase_returns' => $purchaseReturns,
                    'net_purchases' => $netPurchases,
                    'expenses' => $expensesTotal,
                    'staff_paid' => $staffPaid,
                    'staff_accrued' => $staffAccrued,
                    'recoveries' => $recoveries,
                    'supplier_payments' => $supplierPayments,
                    'gross_profit' => $grossProfit,
                    'net_profit' => $netProfit,
                    'total_weight_out_kg' => (float)$wRow['w'],
                    'total_scrap_bills_kg' => (float)$wRow['s'],
                    'total_strokes' => $totalStrokes,
                ],
                'model_sales' => $modelSales,
                'bills' => $billsList,
                'party_balances' => $partyBalances,
                'material_breakdown' => $materialBreakdown,
                'expense_breakdown' => $expenseBreakdown,
                'staff_summary' => $staffSummary,
            ]);
        }

        /* ---------------- ACCOUNTS ---------------- */
        case 'accounts': {
            $accounts = $pdo->query("SELECT * FROM accounts ORDER BY id ASC")->fetchAll();
            foreach ($accounts as &$a) {
                $a['current_balance'] = compute_account_balance($pdo, (int)$a['id'], (float)$a['opening_balance']);
            }
            unset($a);
            $transfers = $pdo->query("
                SELECT t.*, fa.name AS from_name, ta.name AS to_name
                FROM account_transfers t
                JOIN accounts fa ON fa.id = t.from_account_id
                JOIN accounts ta ON ta.id = t.to_account_id
                ORDER BY t.transfer_date DESC, t.id DESC
            ")->fetchAll();
            json_response(['accounts' => $accounts, 'transfers' => $transfers]);
        }

        case 'save_account': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') json_response(['error' => 'Account name is required'], 422);
            $type = trim((string)($in['account_type'] ?? 'Cash'));
            $no = trim((string)($in['account_no'] ?? ''));
            $opening = (float)($in['opening_balance'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($id) {
                $pdo->prepare("UPDATE accounts SET name=?, account_type=?, account_no=?, opening_balance=?, notes=? WHERE id=?")
                    ->execute([$name, $type, $no, $opening, $notes, $id]);
            } else {
                $pdo->prepare("INSERT INTO accounts (name, account_type, account_no, opening_balance, notes) VALUES (?,?,?,?,?)")
                    ->execute([$name, $type, $no, $opening, $notes]);
            }
            json_response(['ok' => true]);
        }

        case 'transfer_account': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $from = (int)($in['from_account_id'] ?? 0);
            $to = (int)($in['to_account_id'] ?? 0);
            $amount = (float)($in['amount'] ?? 0);
            $date = trim((string)($in['transfer_date'] ?? date('Y-m-d')));
            $notes = trim((string)($in['notes'] ?? ''));
            if ($from <= 0 || $to <= 0 || $from === $to || $amount <= 0) {
                json_response(['error' => 'Valid source, destination accounts and positive amount are required'], 422);
            }
            $pdo->prepare("INSERT INTO account_transfers (from_account_id, to_account_id, transfer_date, amount, notes) VALUES (?,?,?,?,?)")
                ->execute([$from, $to, $date, $amount, $notes]);
            json_response(['ok' => true]);
        }

        /* ---------------- CATEGORIES & PRODUCTS ---------------- */
        case 'categories': {
            $cats = $pdo->query("
                SELECT c.*, COUNT(p.id) AS product_count
                FROM categories c LEFT JOIN products p ON p.category_id = c.id
                GROUP BY c.id ORDER BY c.name ASC
            ")->fetchAll();
            json_response(['categories' => $cats]);
        }

        case 'save_category': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $name = trim((string)($in['name'] ?? ''));
            $desc = trim((string)($in['description'] ?? ''));
            if ($name === '') json_response(['error' => 'Category name is required'], 422);
            if ($id) {
                $pdo->prepare("UPDATE categories SET name=?, description=? WHERE id=?")->execute([$name, $desc, $id]);
            } else {
                $pdo->prepare("INSERT INTO categories (name, description) VALUES (?,?)")->execute([$name, $desc]);
            }
            json_response(['ok' => true]);
        }

        case 'delete_category': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $cnt = (int)$pdo->query("SELECT COUNT(*) FROM products WHERE category_id=$id")->fetchColumn();
            if ($cnt > 0) json_response(['error' => 'Cannot delete category with existing products'], 422);
            $pdo->prepare("DELETE FROM categories WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        case 'products': {
            $products = $pdo->query("
                SELECT p.*, c.name AS category_name
                FROM products p JOIN categories c ON c.id = p.category_id
                ORDER BY p.sku ASC
            ")->fetchAll();
            json_response(['products' => $products]);
        }

        case 'save_product': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $sku = trim((string)($in['sku'] ?? ''));
            $name = trim((string)($in['name'] ?? ''));
            $catId = (int)($in['category_id'] ?? 0);
            if ($sku === '' || $name === '' || $catId <= 0) json_response(['error' => 'SKU, Name, and Category are required'], 422);
            $color = trim((string)($in['color'] ?? 'Assorted'));
            $moldingRate = (float)($in['molding_rate'] ?? 0);
            $purPrice = (float)($in['purchase_price'] ?? 0);
            $unitPrice = (float)($in['unit_price'] ?? 0);
            $stock = (int)($in['stock_qty'] ?? 0);
            $minStock = (int)($in['min_stock'] ?? 25);
            $trackStock = !empty($in['track_stock']) ? 1 : 0;
            $pipesPerUnit = max(0, (int)($in['pipes_per_unit'] ?? 0));

            if ($id) {
                $pdo->prepare("UPDATE products SET sku=?, name=?, category_id=?, color=?, molding_rate=?, purchase_price=?, unit_price=?, stock_qty=?, min_stock=?, track_stock=?, pipes_per_unit=? WHERE id=?")
                    ->execute([$sku, $name, $catId, $color, $moldingRate, $purPrice, $unitPrice, $stock, $minStock, $trackStock, $pipesPerUnit, $id]);
            } else {
                $pdo->prepare("INSERT INTO products (sku, name, category_id, color, molding_rate, purchase_price, unit_price, stock_qty, min_stock, track_stock, pipes_per_unit) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
                    ->execute([$sku, $name, $catId, $color, $moldingRate, $purPrice, $unitPrice, $stock, $minStock, $trackStock, $pipesPerUnit]);
            }
            json_response(['ok' => true]);
        }

        case 'adjust_stock': {
            require_role(['Admin', 'Manager', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = (int)($in['id'] ?? 0);
            $delta = (int)($in['delta'] ?? 0);
            if ($id <= 0 || $delta === 0) json_response(['error' => 'Invalid adjustment'], 422);
            $clampAdd = $driver === 'mysql' ? 'GREATEST(0, stock_qty + ?)' : 'MAX(0, stock_qty + ?)';
            $pdo->prepare("UPDATE products SET stock_qty = $clampAdd WHERE id=?")->execute([$delta, $id]);
            json_response(['ok' => true]);
        }

        /* ---------------- PARTIES (CUSTOMERS & SUPPLIERS) ---------------- */
        case 'parties': {
            $type = $_GET['type'] ?? '';
            $where = '';
            $params = [];
            if ($type === 'Customer' || $type === 'Supplier') {
                $where = 'WHERE p.party_type = ?';
                $params[] = $type;
            }
            $stmt = $pdo->prepare("SELECT p.* FROM parties p $where ORDER BY p.name ASC");
            $stmt->execute($params);
            $parties = $stmt->fetchAll();

            foreach ($parties as &$pt) {
                $pid = (int)$pt['id'];
                $billFilter = $pt['party_type'] === 'Supplier' ? "bill_type='Purchase'" : "bill_type IN ('Sale','JobWork')";
                $payType = $pt['party_type'] === 'Supplier' ? 'SupplierPayment' : 'Recovery';

                $totalBills = (float)$pdo->query("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE party_id=$pid AND $billFilter")->fetchColumn();
                $totalReturns = (float)$pdo->query("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.party_id=$pid AND b.$billFilter")->fetchColumn();
                $totalPayments = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM payments WHERE party_id=$pid AND payment_type='$payType'")->fetchColumn();

                $pt['total_bills'] = $totalBills;
                $pt['total_returns'] = $totalReturns;
                $pt['total_payments'] = $totalPayments;
                $pt['current_balance'] = (float)$pt['opening_balance'] + $totalBills - $totalReturns - $totalPayments;
                $msPt = get_party_material_summary($pdo, $pid);
                $pt['material_balance_kg'] = $msPt['balance_kg'];
                $pt['pipes_balance'] = $msPt['pipes_balance'];
            }
            unset($pt);
            json_response(['parties' => $parties]);
        }

        case 'save_party': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $type = ($in['party_type'] ?? 'Customer') === 'Supplier' ? 'Supplier' : 'Customer';
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') json_response(['error' => 'Party name is required'], 422);
            $city = trim((string)($in['city'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $address = trim((string)($in['address'] ?? ''));
            $opening = (float)($in['opening_balance'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));

            if ($id) {
                $pdo->prepare("UPDATE parties SET party_type=?, name=?, city=?, phone=?, address=?, opening_balance=?, notes=? WHERE id=?")
                    ->execute([$type, $name, $city, $phone, $address, $opening, $notes, $id]);
            } else {
                $pdo->prepare("INSERT INTO parties (party_type, name, city, phone, address, opening_balance, notes) VALUES (?,?,?,?,?,?,?)")
                    ->execute([$type, $name, $city, $phone, $address, $opening, $notes]);
            }
            json_response(['ok' => true]);
        }

        case 'party_ledger': {
            $partyId = (int)($_GET['party_id'] ?? 0);
            $stmt = $pdo->prepare("SELECT * FROM parties WHERE id=?");
            $stmt->execute([$partyId]);
            $party = $stmt->fetch();
            if (!$party) json_response(['error' => 'Party not found'], 404);

            $from = trim((string)($_GET['from'] ?? ''));
            $to = trim((string)($_GET['to'] ?? ''));
            $isSup = $party['party_type'] === 'Supplier';
            $billCond = $isSup ? "bill_type='Purchase'" : "bill_type IN ('Sale','JobWork')";
            $payType = $isSup ? 'SupplierPayment' : 'Recovery';

            $bf = (float)$party['opening_balance'];
            if ($from !== '') {
                $s1 = $pdo->prepare("SELECT COALESCE(SUM(total_amount),0) FROM bills WHERE party_id=? AND $billCond AND bill_date < ?");
                $s1->execute([$partyId, $from]);
                $s2 = $pdo->prepare("SELECT COALESCE(SUM(br.total_amount),0) FROM bill_returns br JOIN bills b ON b.id=br.bill_id WHERE b.party_id=? AND b.$billCond AND br.return_date < ?");
                $s2->execute([$partyId, $from]);
                $s3 = $pdo->prepare("SELECT COALESCE(SUM(amount),0) FROM payments WHERE party_id=? AND payment_type=? AND payment_date < ?");
                $s3->execute([$partyId, $payType, $from]);
                $bf += (float)$s1->fetchColumn() - (float)$s2->fetchColumn() - (float)$s3->fetchColumn();
            }

            $wDateB = ''; $pB = [$partyId];
            $wDateR = ''; $pR = [$partyId];
            $wDateP = ''; $pP = [$partyId, $payType];
            if ($from !== '') {
                $wDateB .= ' AND b.bill_date >= ?'; $pB[] = $from;
                $wDateR .= ' AND br.return_date >= ?'; $pR[] = $from;
                $wDateP .= ' AND py.payment_date >= ?'; $pP[] = $from;
            }
            if ($to !== '') {
                $wDateB .= ' AND b.bill_date <= ?'; $pB[] = $to;
                $wDateR .= ' AND br.return_date <= ?'; $pR[] = $to;
                $wDateP .= ' AND py.payment_date <= ?'; $pP[] = $to;
            }

            $itemsExpr = $driver === 'mysql'
                ? "GROUP_CONCAT(CONCAT(pr.name, ' x', bi.qty) SEPARATOR ', ')"
                : "GROUP_CONCAT(pr.name || ' x' || bi.qty, ', ')";
            $retPartExpr = $driver === 'mysql'
                ? "CONCAT('Return against ', b.bill_no)"
                : "('Return against ' || b.bill_no)";
            $payPartExpr = $driver === 'mysql'
                ? "CONCAT(py.payment_type, ' via ', ac.name)"
                : "(py.payment_type || ' via ' || ac.name)";

            $bStmt = $pdo->prepare("
                SELECT b.id, b.bill_date AS tx_date, 'bill' AS type, b.bill_no AS ref,
                       b.total_amount AS debit, 0.0 AS credit, b.notes,
                       (SELECT $itemsExpr FROM bill_items bi JOIN products pr ON pr.id=bi.product_id WHERE bi.bill_id=b.id) AS particulars
                FROM bills b WHERE b.party_id=? AND b.$billCond $wDateB
            ");
            $bStmt->execute($pB);

            $rStmt = $pdo->prepare("
                SELECT br.id, br.return_date AS tx_date, 'return' AS type, br.return_no AS ref,
                       0.0 AS debit, br.total_amount AS credit, br.notes,
                       $retPartExpr AS particulars
                FROM bill_returns br JOIN bills b ON b.id=br.bill_id
                WHERE b.party_id=? AND b.$billCond $wDateR
            ");
            $rStmt->execute($pR);

            $pStmt = $pdo->prepare("
                SELECT py.id, py.payment_date AS tx_date, 'payment' AS type,
                       COALESCE(NULLIF(py.reference_no,''), ac.name) AS ref,
                       0.0 AS debit, py.amount AS credit, py.notes,
                       $payPartExpr AS particulars
                FROM payments py JOIN accounts ac ON ac.id=py.account_id
                WHERE py.party_id=? AND py.payment_type=? $wDateP
            ");
            $pStmt->execute($pP);

            $entries = array_merge($bStmt->fetchAll(), $rStmt->fetchAll(), $pStmt->fetchAll());
            usort($entries, fn($a, $b) => strcmp($a['tx_date'], $b['tx_date']) ?: ($a['id'] <=> $b['id']));

            $running = $bf;
            $totDebit = 0.0;
            $totCredit = 0.0;
            foreach ($entries as &$e) {
                $d = (float)$e['debit'];
                $c = (float)$e['credit'];
                $running += $d - $c;
                $totDebit += $d;
                $totCredit += $c;
                $e['balance'] = $running;
            }
            unset($e);

            json_response([
                'party' => $party,
                'material_summary' => get_party_material_summary($pdo, $partyId),
                'brought_forward' => $bf,
                'total_debit' => $totDebit,
                'total_credit' => $totCredit,
                'closing_balance' => $running,
                'entries' => $entries,
            ]);
        }

        /* ---------------- BILLS (SALE & PURCHASE) & RETURNS ---------------- */
        case 'bills': {
            $type = $_GET['type'] ?? '';
            $where = in_array($type, ['JobWork', 'Sale', 'Purchase'], true) ? "WHERE b.bill_type = '$type'" : '';
            $bills = $pdo->query("
                SELECT b.*, p.name AS party_name, p.city AS party_city, p.phone AS party_phone, p.address AS party_address, p.party_type,
                       COALESCE((SELECT SUM(br.total_amount) FROM bill_returns br WHERE br.bill_id = b.id), 0) AS returned_amount
                FROM bills b
                JOIN parties p ON p.id = b.party_id
                $where
                ORDER BY b.bill_date DESC, b.id DESC
            ")->fetchAll();

            $itStmt = $pdo->prepare("SELECT bi.*, pr.sku, pr.name AS product_name, pr.color FROM bill_items bi JOIN products pr ON pr.id=bi.product_id WHERE bi.bill_id=?");
            $retStmt = $pdo->prepare("SELECT * FROM bill_returns WHERE bill_id=? ORDER BY return_date DESC, id DESC");
            foreach ($bills as &$b) {
                $itStmt->execute([$b['id']]);
                $b['items'] = $itStmt->fetchAll();
                $retStmt->execute([$b['id']]);
                $b['returns'] = $retStmt->fetchAll();
            }
            unset($b);
            json_response(['bills' => $bills]);
        }

        case 'create_bill': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $billType = in_array($in['bill_type'] ?? '', ['JobWork', 'Sale', 'Purchase'], true) ? $in['bill_type'] : 'JobWork';
            $partyId = (int)($in['party_id'] ?? 0);
            $billDate = trim((string)($in['bill_date'] ?? date('Y-m-d')));
            $discount = max(0.0, (float)($in['discount'] ?? 0));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));
            $scrapKg = max(0.0, (float)($in['scrap_kg'] ?? 0));
            $paidNow = max(0.0, (float)($in['paid_amount'] ?? 0));
            $accountId = (int)($in['account_id'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];

            if ($partyId <= 0 || !is_array($items) || count($items) === 0) {
                json_response(['error' => 'Party and at least one item are required'], 422);
            }
            if ($paidNow > 0 && $accountId <= 0) {
                json_response(['error' => 'Please select an Account for the paid amount'], 422);
            }

            $pdo->beginTransaction();
            try {
                $subtotal = 0.0;
                $sumRowWt = 0.0;
                $sumPipes = 0;
                $clean = [];
                $stmtPipesPer = $pdo->prepare("SELECT pipes_per_unit FROM products WHERE id=?");
                foreach ($items as $it) {
                    $pid = (int)($it['product_id'] ?? 0);
                    $qty = (int)($it['qty'] ?? 0);
                    $avgWt = max(0.0, (float)($it['avg_weight_kg'] ?? 0));
                    $rowWt = round($qty * $avgWt, 2);
                    $price = (float)($it['unit_price'] ?? 0);
                    if ($pid <= 0 || $qty <= 0 || $price < 0) throw new RuntimeException('Invalid bill item');
                    if (isset($it['pipes_used'])) {
                        $rowPipes = max(0, (int)$it['pipes_used']);
                    } else {
                        $stmtPipesPer->execute([$pid]);
                        $ppu = max(0, (int)$stmtPipesPer->fetchColumn());
                        $rowPipes = $qty * $ppu;
                    }
                    $lt = $qty * $price;
                    $subtotal += $lt;
                    $sumRowWt += $rowWt;
                    $sumPipes += $rowPipes;
                    $clean[] = [$pid, $qty, $avgWt, $rowWt, $rowPipes, $price, $lt];
                }
                if ($weightKg <= 0 && $sumRowWt > 0) {
                    $weightKg = round($sumRowWt, 2);
                }
                $total = max(0.0, $subtotal - $discount);
                $prefix = $billType === 'Purchase' ? 'PUR-' : ($billType === 'JobWork' ? 'JOB-' : 'INV-');
                $nextNum = (int)$pdo->query("SELECT COALESCE(MAX(id),0)+1001 FROM bills")->fetchColumn();
                $billNo = $prefix . $nextNum;

                $pdo->prepare("INSERT INTO bills (bill_no, bill_type, party_id, bill_date, subtotal, discount, total_amount, weight_kg, scrap_kg, pipes_used, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
                    ->execute([$billNo, $billType, $partyId, $billDate, $subtotal, $discount, $total, $weightKg, $scrapKg, $sumPipes, $notes, $user['id']]);
                $billId = (int)$pdo->lastInsertId();

                $insItem = $pdo->prepare("INSERT INTO bill_items (bill_id, product_id, qty, avg_weight_kg, row_weight_kg, pipes_used, unit_price, line_total) VALUES (?,?,?,?,?,?,?,?)");
                $clampSub = $driver === 'mysql' ? 'GREATEST(0, stock_qty - ?)' : 'MAX(0, stock_qty - ?)';
                $updStock = $billType === 'Sale'
                    ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                    : ($billType === 'Purchase'
                        ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                        : null);
                foreach ($clean as $c) {
                    $insItem->execute([$billId, $c[0], $c[1], $c[2], $c[3], $c[4], $c[5], $c[6]]);
                    if ($updStock) $updStock->execute([$c[1], $c[0]]);
                }

                if ($paidNow > 0 && $accountId > 0) {
                    $payType = $billType === 'Purchase' ? 'SupplierPayment' : 'Recovery';
                    $pdo->prepare("INSERT INTO payments (payment_type, party_id, account_id, payment_date, amount, reference_no, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                        ->execute([$payType, $partyId, $accountId, $billDate, $paidNow, $billNo, 'Paid with ' . $billNo, $user['id']]);
                }

                $pdo->commit();
                json_response(['ok' => true, 'id' => $billId, 'bill_no' => $billNo]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 422);
            }
        }

        case 'update_bill': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = (int)($in['id'] ?? 0);
            $bill = $pdo->query("SELECT * FROM bills WHERE id=$id")->fetch();
            if (!$bill) json_response(['error' => 'Bill not found'], 404);

            $billType = in_array($in['bill_type'] ?? '', ['JobWork', 'Sale', 'Purchase'], true) ? $in['bill_type'] : $bill['bill_type'];
            $partyId = (int)($in['party_id'] ?? 0);
            $billDate = trim((string)($in['bill_date'] ?? $bill['bill_date']));
            $discount = max(0.0, (float)($in['discount'] ?? 0));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));
            $scrapKg = max(0.0, (float)($in['scrap_kg'] ?? 0));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];

            if ($partyId <= 0 || !is_array($items) || count($items) === 0) {
                json_response(['error' => 'Party and at least one item are required'], 422);
            }

            $pdo->beginTransaction();
            try {
                // Reverse old stock effect
                $oldItems = $pdo->query("SELECT product_id, qty FROM bill_items WHERE bill_id=$id")->fetchAll();
                $clampSub = $driver === 'mysql' ? 'GREATEST(0, stock_qty - ?)' : 'MAX(0, stock_qty - ?)';
                $revStock = $bill['bill_type'] === 'Sale'
                    ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                    : ($bill['bill_type'] === 'Purchase'
                        ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                        : null);
                if ($revStock) {
                    foreach ($oldItems as $oi) $revStock->execute([$oi['qty'], $oi['product_id']]);
                }

                $pdo->prepare("DELETE FROM bill_items WHERE bill_id=?")->execute([$id]);

                $subtotal = 0.0;
                $sumRowWt = 0.0;
                $sumPipes = 0;
                $clean = [];
                $stmtPipesPer = $pdo->prepare("SELECT pipes_per_unit FROM products WHERE id=?");
                foreach ($items as $it) {
                    $pid = (int)($it['product_id'] ?? 0);
                    $qty = (int)($it['qty'] ?? 0);
                    $avgWt = max(0.0, (float)($it['avg_weight_kg'] ?? 0));
                    $rowWt = round($qty * $avgWt, 2);
                    $price = (float)($it['unit_price'] ?? 0);
                    if ($pid <= 0 || $qty <= 0 || $price < 0) throw new RuntimeException('Invalid bill item');
                    if (isset($it['pipes_used'])) {
                        $rowPipes = max(0, (int)$it['pipes_used']);
                    } else {
                        $stmtPipesPer->execute([$pid]);
                        $ppu = max(0, (int)$stmtPipesPer->fetchColumn());
                        $rowPipes = $qty * $ppu;
                    }
                    $lt = $qty * $price;
                    $subtotal += $lt;
                    $sumRowWt += $rowWt;
                    $sumPipes += $rowPipes;
                    $clean[] = [$pid, $qty, $avgWt, $rowWt, $rowPipes, $price, $lt];
                }
                if ($weightKg <= 0 && $sumRowWt > 0) {
                    $weightKg = round($sumRowWt, 2);
                }
                $total = max(0.0, $subtotal - $discount);

                $pdo->prepare("UPDATE bills SET bill_type=?, party_id=?, bill_date=?, subtotal=?, discount=?, total_amount=?, weight_kg=?, scrap_kg=?, pipes_used=?, notes=? WHERE id=?")
                    ->execute([$billType, $partyId, $billDate, $subtotal, $discount, $total, $weightKg, $scrapKg, $sumPipes, $notes, $id]);

                $insItem = $pdo->prepare("INSERT INTO bill_items (bill_id, product_id, qty, avg_weight_kg, row_weight_kg, pipes_used, unit_price, line_total) VALUES (?,?,?,?,?,?,?,?)");
                $updStock = $billType === 'Sale'
                    ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                    : ($billType === 'Purchase'
                        ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                        : null);
                foreach ($clean as $c) {
                    $insItem->execute([$id, $c[0], $c[1], $c[2], $c[3], $c[4], $c[5], $c[6]]);
                    if ($updStock) $updStock->execute([$c[1], $c[0]]);
                }

                $pdo->commit();
                json_response(['ok' => true, 'id' => $id, 'bill_no' => $bill['bill_no']]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 422);
            }
        }

        case 'delete_bill': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $bill = $pdo->query("SELECT * FROM bills WHERE id=$id")->fetch();
            if (!$bill) json_response(['error' => 'Bill not found'], 404);

            $pdo->beginTransaction();
            try {
                $items = $pdo->query("SELECT product_id, qty FROM bill_items WHERE bill_id=$id")->fetchAll();
                $clampSub = $driver === 'mysql' ? 'GREATEST(0, stock_qty - ?)' : 'MAX(0, stock_qty - ?)';
                $adj = $bill['bill_type'] === 'Sale'
                    ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                    : ($bill['bill_type'] === 'Purchase'
                        ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                        : null);
                if ($adj) {
                    foreach ($items as $it) $adj->execute([$it['qty'], $it['product_id']]);
                }
                $pdo->prepare("DELETE FROM bills WHERE id=?")->execute([$id]);
                $pdo->commit();
                json_response(['ok' => true]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 500);
            }
        }

        case 'create_return': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $billId = (int)($in['bill_id'] ?? 0);
            $retDate = trim((string)($in['return_date'] ?? date('Y-m-d')));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];

            $bill = $pdo->query("SELECT * FROM bills WHERE id=$billId")->fetch();
            if (!$bill || !is_array($items) || count($items) === 0) {
                json_response(['error' => 'Valid bill and return items are required'], 422);
            }

            $pdo->beginTransaction();
            try {
                $total = 0.0;
                $clean = [];
                foreach ($items as $it) {
                    $pid = (int)($it['product_id'] ?? 0);
                    $qty = (int)($it['qty'] ?? 0);
                    $price = (float)($it['unit_price'] ?? 0);
                    if ($qty <= 0) continue;
                    $lt = $qty * $price;
                    $total += $lt;
                    $clean[] = [$pid, $qty, $price, $lt];
                }
                if (count($clean) === 0) throw new RuntimeException('Enter return quantity for at least one item');

                $nextNum = (int)$pdo->query("SELECT COALESCE(MAX(id),0)+1001 FROM bill_returns")->fetchColumn();
                $retNo = 'RET-' . $nextNum;

                $pdo->prepare("INSERT INTO bill_returns (return_no, bill_id, return_date, total_amount, notes, created_by) VALUES (?,?,?,?,?,?)")
                    ->execute([$retNo, $billId, $retDate, $total, $notes, $user['id']]);
                $retId = (int)$pdo->lastInsertId();

                $insRI = $pdo->prepare("INSERT INTO bill_return_items (return_id, product_id, qty, unit_price, line_total) VALUES (?,?,?,?,?)");
                $clampSub = $driver === 'mysql' ? 'GREATEST(0, stock_qty - ?)' : 'MAX(0, stock_qty - ?)';
                $adjStock = $bill['bill_type'] === 'Sale'
                    ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                    : ($bill['bill_type'] === 'Purchase'
                        ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                        : null);
                foreach ($clean as $c) {
                    $insRI->execute([$retId, $c[0], $c[1], $c[2], $c[3]]);
                    if ($adjStock) $adjStock->execute([$c[1], $c[0]]);
                }

                $pdo->commit();
                json_response(['ok' => true, 'return_no' => $retNo]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 422);
            }
        }

        /* ---------------- PAYMENTS (RECOVERIES & SUPPLIER PAYMENTS) ---------------- */
        case 'payments': {
            $type = $_GET['type'] ?? '';
            $where = ($type === 'Recovery' || $type === 'SupplierPayment') ? "WHERE py.payment_type = '$type'" : '';
            $rows = $pdo->query("
                SELECT py.*, p.name AS party_name, p.city AS party_city, p.party_type, ac.name AS account_name
                FROM payments py
                JOIN parties p ON p.id = py.party_id
                JOIN accounts ac ON ac.id = py.account_id
                $where
                ORDER BY py.payment_date DESC, py.id DESC
            ")->fetchAll();
            json_response(['payments' => $rows]);
        }

        case 'create_payment': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $payType = ($in['payment_type'] ?? 'Recovery') === 'SupplierPayment' ? 'SupplierPayment' : 'Recovery';
            $partyId = (int)($in['party_id'] ?? 0);
            $accId = (int)($in['account_id'] ?? 0);
            $date = trim((string)($in['payment_date'] ?? date('Y-m-d')));
            $amount = (float)($in['amount'] ?? 0);
            $ref = trim((string)($in['reference_no'] ?? ''));
            $notes = trim((string)($in['notes'] ?? ''));
            if ($partyId <= 0 || $accId <= 0 || $amount <= 0) json_response(['error' => 'Party, Account, and positive Amount are required'], 422);

            $pdo->prepare("INSERT INTO payments (payment_type, party_id, account_id, payment_date, amount, reference_no, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                ->execute([$payType, $partyId, $accId, $date, $amount, $ref, $notes, $user['id']]);
            json_response(['ok' => true]);
        }

        case 'delete_payment': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->prepare("DELETE FROM payments WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        /* ---------------- EXPENSE ACCOUNTS & EXPENSES ---------------- */
        case 'expenses': {
            $expAccounts = $pdo->query("
                SELECT ea.*, COALESCE(SUM(e.amount),0) AS total_spent
                FROM expense_accounts ea LEFT JOIN expenses e ON e.expense_account_id = ea.id
                GROUP BY ea.id ORDER BY ea.name ASC
            ")->fetchAll();
            $expenses = $pdo->query("
                SELECT e.*, ea.name AS expense_account_name, ac.name AS account_name
                FROM expenses e
                JOIN expense_accounts ea ON ea.id = e.expense_account_id
                JOIN accounts ac ON ac.id = e.account_id
                ORDER BY e.expense_date DESC, e.id DESC
            ")->fetchAll();
            json_response(['expense_accounts' => $expAccounts, 'expenses' => $expenses]);
        }

        case 'save_expense_account': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $name = trim((string)($in['name'] ?? ''));
            $desc = trim((string)($in['description'] ?? ''));
            if ($name === '') json_response(['error' => 'Expense account name is required'], 422);
            $pdo->prepare("INSERT INTO expense_accounts (name, description) VALUES (?,?)")->execute([$name, $desc]);
            json_response(['ok' => true]);
        }

        case 'create_expense': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $eaId = (int)($in['expense_account_id'] ?? 0);
            $accId = (int)($in['account_id'] ?? 0);
            $date = trim((string)($in['expense_date'] ?? date('Y-m-d')));
            $desc = trim((string)($in['description'] ?? ''));
            $amount = (float)($in['amount'] ?? 0);
            $ref = trim((string)($in['reference_no'] ?? ''));
            if ($eaId <= 0 || $accId <= 0 || $desc === '' || $amount <= 0) {
                json_response(['error' => 'Expense account, payment account, description, and positive amount are required'], 422);
            }
            $pdo->prepare("INSERT INTO expenses (expense_account_id, account_id, expense_date, description, amount, reference_no, created_by) VALUES (?,?,?,?,?,?,?)")
                ->execute([$eaId, $accId, $date, $desc, $amount, $ref, $user['id']]);
            json_response(['ok' => true]);
        }

        case 'delete_expense': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->prepare("DELETE FROM expenses WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        /* ---------------- STAFF & SALARIES ---------------- */
        case 'staff': {
            $rows = $pdo->query("SELECT * FROM staff ORDER BY name ASC")->fetchAll();
            foreach ($rows as &$s) {
                $sid = (int)$s['id'];
                $accrued = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM staff_transactions WHERE staff_id=$sid AND tx_type='SalaryAccrual'")->fetchColumn();
                $paid = (float)$pdo->query("SELECT COALESCE(SUM(amount),0) FROM staff_transactions WHERE staff_id=$sid AND tx_type IN ('SalaryPaid','Advance')")->fetchColumn();
                $s['total_accrued'] = $accrued;
                $s['total_paid'] = $paid;
                $s['balance'] = (float)$s['opening_balance'] + $accrued - $paid;
            }
            unset($s);
            json_response(['staff' => $rows]);
        }

        case 'save_staff': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') json_response(['error' => 'Staff name is required'], 422);
            $desig = trim((string)($in['designation'] ?? 'Operator'));
            $phone = trim((string)($in['phone'] ?? ''));
            $sal = (float)($in['monthly_salary'] ?? 0);
            $join = trim((string)($in['joining_date'] ?? date('Y-m-d')));
            $open = (float)($in['opening_balance'] ?? 0);
            if ($id) {
                $pdo->prepare("UPDATE staff SET name=?, designation=?, phone=?, monthly_salary=?, joining_date=?, opening_balance=? WHERE id=?")
                    ->execute([$name, $desig, $phone, $sal, $join, $open, $id]);
            } else {
                $pdo->prepare("INSERT INTO staff (name, designation, phone, monthly_salary, joining_date, opening_balance) VALUES (?,?,?,?,?,?)")
                    ->execute([$name, $desig, $phone, $sal, $join, $open]);
            }
            json_response(['ok' => true]);
        }

        case 'staff_ledger': {
            $sid = (int)($_GET['staff_id'] ?? 0);
            $st = $pdo->query("SELECT * FROM staff WHERE id=$sid")->fetch();
            if (!$st) json_response(['error' => 'Staff not found'], 404);
            $txs = $pdo->query("
                SELECT st.*, ac.name AS account_name
                FROM staff_transactions st LEFT JOIN accounts ac ON ac.id = st.account_id
                WHERE st.staff_id = $sid
                ORDER BY st.tx_date ASC, st.id ASC
            ")->fetchAll();
            $running = (float)$st['opening_balance'];
            foreach ($txs as &$t) {
                if ($t['tx_type'] === 'SalaryAccrual') {
                    $t['credit'] = (float)$t['amount'];
                    $t['debit'] = 0.0;
                    $running += $t['credit'];
                } else {
                    $t['debit'] = (float)$t['amount'];
                    $t['credit'] = 0.0;
                    $running -= $t['debit'];
                }
                $t['balance'] = $running;
            }
            unset($t);
            json_response(['staff' => $st, 'entries' => $txs, 'closing_balance' => $running]);
        }

        case 'create_staff_tx': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $sid = (int)($in['staff_id'] ?? 0);
            $type = in_array($in['tx_type'] ?? '', ['SalaryAccrual', 'SalaryPaid', 'Advance'], true) ? $in['tx_type'] : 'SalaryPaid';
            $accId = !empty($in['account_id']) ? (int)$in['account_id'] : null;
            $date = trim((string)($in['tx_date'] ?? date('Y-m-d')));
            $amount = (float)($in['amount'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($sid <= 0 || $amount <= 0) json_response(['error' => 'Staff and positive amount required'], 422);
            if ($type !== 'SalaryAccrual' && !$accId) json_response(['error' => 'Select payment account'], 422);

            $pdo->prepare("INSERT INTO staff_transactions (staff_id, tx_type, account_id, tx_date, amount, notes, created_by) VALUES (?,?,?,?,?,?,?)")
                ->execute([$sid, $type, $accId, $date, $amount, $notes, $user['id']]);
            json_response(['ok' => true]);
        }

        /* ---------------- RAW MATERIAL & SCRAP (KG / BAGS) ---------------- */
        case 'raw_materials': {
            $entries = $pdo->query("
                SELECT rm.*, p.name AS party_name, p.city AS party_city, u.name AS unit_name, u.short_code AS unit_short, rs.slip_no
                FROM raw_material_entries rm
                JOIN parties p ON p.id = rm.party_id
                LEFT JOIN units u ON u.id = rm.unit_id
                LEFT JOIN receiving_slips rs ON rs.id = rm.slip_id
                ORDER BY rm.entry_date DESC, rm.id DESC
            ")->fetchAll();
            $parties = $pdo->query("SELECT id, name, city FROM parties WHERE party_type='Customer' ORDER BY name ASC")->fetchAll();
            $summary = [];
            foreach ($parties as $pt) {
                $ms = get_party_material_summary($pdo, (int)$pt['id']);
                $summary[] = array_merge($pt, $ms);
            }
            $items = $pdo->query("SELECT * FROM raw_material_items ORDER BY name ASC")->fetchAll();
            $units = $pdo->query("SELECT * FROM units ORDER BY kg_per_unit ASC, name ASC")->fetchAll();
            $slips = $pdo->query("
                SELECT rs.*, p.name AS party_name, p.city AS party_city, p.phone AS party_phone, p.address AS party_address
                FROM receiving_slips rs
                JOIN parties p ON p.id = rs.party_id
                ORDER BY rs.slip_date DESC, rs.id DESC
            ")->fetchAll();
            $slipItemsStmt = $pdo->prepare("
                SELECT rm.*, u.name AS unit_name, u.short_code AS unit_short, u.kg_per_unit
                FROM raw_material_entries rm
                LEFT JOIN units u ON u.id = rm.unit_id
                WHERE rm.slip_id = ?
                ORDER BY rm.id ASC
            ");
            foreach ($slips as &$sl) {
                $slipItemsStmt->execute([(int)$sl['id']]);
                $sl['items'] = $slipItemsStmt->fetchAll();
            }
            unset($sl);
            json_response(['entries' => $entries, 'summary' => $summary, 'items' => $items, 'units' => $units, 'slips' => $slips]);
        }

        case 'receiving_slips': {
            $slips = $pdo->query("
                SELECT rs.*, p.name AS party_name, p.city AS party_city, p.phone AS party_phone, p.address AS party_address
                FROM receiving_slips rs
                JOIN parties p ON p.id = rs.party_id
                ORDER BY rs.slip_date DESC, rs.id DESC
            ")->fetchAll();
            $slipItemsStmt = $pdo->prepare("
                SELECT rm.*, u.name AS unit_name, u.short_code AS unit_short, u.kg_per_unit
                FROM raw_material_entries rm
                LEFT JOIN units u ON u.id = rm.unit_id
                WHERE rm.slip_id = ?
                ORDER BY rm.id ASC
            ");
            foreach ($slips as &$sl) {
                $slipItemsStmt->execute([(int)$sl['id']]);
                $sl['items'] = $slipItemsStmt->fetchAll();
            }
            unset($sl);
            json_response(['slips' => $slips]);
        }

        case 'create_receiving_slip': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $partyId = (int)($in['party_id'] ?? 0);
            $slipDate = trim((string)($in['slip_date'] ?? date('Y-m-d')));
            $slipNo = trim((string)($in['slip_no'] ?? ''));
            $vehicleNo = trim((string)($in['vehicle_no'] ?? ''));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];

            if ($partyId <= 0 || !is_array($items) || count($items) === 0) {
                json_response(['error' => 'Party and at least one receiving item are required'], 422);
            }

            $pdo->beginTransaction();
            try {
                if ($slipNo === '') {
                    $nextNum = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) + 1 FROM receiving_slips")->fetchColumn();
                    $slipNo = sprintf('RCV-%s-%04d', date('Y'), $nextNum);
                }

                $totalUnits = 0.0;
                $totalWeightKg = 0.0;
                $clean = [];
                $chkMat = $pdo->prepare("SELECT id, tracking_type FROM raw_material_items WHERE LOWER(name) = LOWER(?)");
                foreach ($items as $it) {
                    $matName = trim((string)($it['material_name'] ?? ''));
                    $matCat = trim((string)($it['material_category'] ?? 'Polymer / Dana'));
                    $color = trim((string)($it['color'] ?? ''));
                    $unitId = !empty($it['unit_id']) ? (int)$it['unit_id'] : null;
                    $unitQty = max(0.0, (float)($it['unit_qty'] ?? 0));
                    $weightKg = max(0.0, (float)($it['weight_kg'] ?? 0));
                    $chkMat->execute([$matName]);
                    $matRow = $chkMat->fetch();
                    $trackType = ($it['tracking_type'] ?? ($matRow['tracking_type'] ?? 'Weight')) === 'Piece' ? 'Piece' : 'Weight';
                    if ($trackType === 'Weight' && $weightKg <= 0 && $unitId && $unitQty > 0) {
                        $stmtU = $pdo->prepare("SELECT kg_per_unit FROM units WHERE id=?");
                        $stmtU->execute([$unitId]);
                        $kgPer = (float)$stmtU->fetchColumn();
                        $weightKg = $unitQty * $kgPer;
                    }
                    if ($matName === '' || ($trackType === 'Weight' && $weightKg <= 0) || ($trackType === 'Piece' && $unitQty <= 0)) {
                        throw new RuntimeException('Each item must have a material name and positive weight (KG) or piece quantity');
                    }
                    $totalUnits += $unitQty;
                    $totalWeightKg += $weightKg;
                    $clean[] = [$matName, $matCat, $trackType, $color, $unitId, $unitQty, $weightKg];
                }

                $pdo->prepare("INSERT INTO receiving_slips (slip_no, party_id, slip_date, vehicle_no, total_units, total_weight_kg, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                    ->execute([$slipNo, $partyId, $slipDate, $vehicleNo, $totalUnits, $totalWeightKg, $notes, $user['id']]);
                $slipId = (int)$pdo->lastInsertId();

                $insMat = $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)");
                $insEntry = $pdo->prepare("INSERT INTO raw_material_entries (party_id, slip_id, entry_type, entry_date, material_name, tracking_type, color, unit_id, unit_qty, bags, weight_kg, notes, created_by) VALUES (?,?,'MaterialIn',?,?,?,?,?,?,?,?,?,?)");

                $itemNotes = $slipNo . ($vehicleNo !== '' ? ' • ' . $vehicleNo : '') . ($notes !== '' ? ' • ' . $notes : '');
                foreach ($clean as [$matName, $matCat, $trackType, $color, $unitId, $unitQty, $weightKg]) {
                    $chkMat->execute([$matName]);
                    if (!$chkMat->fetch()) {
                        $insMat->execute([$matName, $matCat !== '' ? $matCat : 'Polymer / Dana', $trackType]);
                    }
                    $insEntry->execute([$partyId, $slipId, $slipDate, $matName, $trackType, $color, $unitId, $unitQty, $unitQty, $weightKg, $itemNotes, $user['id']]);
                }

                $pdo->commit();

                $stmtSlip = $pdo->prepare("
                    SELECT rs.*, p.name AS party_name, p.city AS party_city, p.phone AS party_phone, p.address AS party_address
                    FROM receiving_slips rs
                    JOIN parties p ON p.id = rs.party_id
                    WHERE rs.id = ?
                ");
                $stmtSlip->execute([$slipId]);
                $slip = $stmtSlip->fetch();
                $stmtItems = $pdo->prepare("
                    SELECT rm.*, u.name AS unit_name, u.short_code AS unit_short, u.kg_per_unit
                    FROM raw_material_entries rm
                    LEFT JOIN units u ON u.id = rm.unit_id
                    WHERE rm.slip_id = ?
                    ORDER BY rm.id ASC
                ");
                $stmtItems->execute([$slipId]);
                $slip['items'] = $stmtItems->fetchAll();
                json_response(['slip' => $slip], 201);
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 422);
            }
        }

        case 'delete_receiving_slip': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->beginTransaction();
            try {
                $pdo->prepare("DELETE FROM raw_material_entries WHERE slip_id=?")->execute([$id]);
                $pdo->prepare("DELETE FROM receiving_slips WHERE id=?")->execute([$id]);
                $pdo->commit();
            } catch (Throwable $e) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                json_response(['error' => $e->getMessage()], 422);
            }
            json_response(['ok' => true]);
        }

        case 'units': {
            $units = $pdo->query("SELECT * FROM units ORDER BY kg_per_unit ASC, name ASC")->fetchAll();
            json_response(['units' => $units]);
        }

        case 'save_unit': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $name = trim((string)($in['name'] ?? ''));
            $short = trim((string)($in['short_code'] ?? 'bg'));
            $kgPerUnit = (float)($in['kg_per_unit'] ?? 0);
            if ($name === '' || $kgPerUnit <= 0) {
                json_response(['error' => 'Unit name and positive KG per unit are required'], 422);
            }
            if ($id) {
                $pdo->prepare("UPDATE units SET name=?, short_code=?, kg_per_unit=? WHERE id=?")->execute([$name, $short, $kgPerUnit, $id]);
            } else {
                $pdo->prepare("INSERT INTO units (name, short_code, kg_per_unit) VALUES (?,?,?)")->execute([$name, $short, $kgPerUnit]);
            }
            json_response(['ok' => true]);
        }

        case 'delete_unit': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->prepare("DELETE FROM units WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        case 'save_raw_material_item': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $name = trim((string)($in['name'] ?? ''));
            $cat = trim((string)($in['category'] ?? 'Polymer / Dana'));
            $trackType = ($in['tracking_type'] ?? 'Weight') === 'Piece' ? 'Piece' : 'Weight';
            if ($name === '') json_response(['error' => 'Material name is required'], 422);
            if ($id) {
                $pdo->prepare("UPDATE raw_material_items SET name=?, category=?, tracking_type=? WHERE id=?")->execute([$name, $cat, $trackType, $id]);
            } else {
                $exists = $pdo->prepare("SELECT id FROM raw_material_items WHERE LOWER(name) = LOWER(?)");
                $exists->execute([$name]);
                if ($exists->fetchColumn()) {
                    $pdo->prepare("UPDATE raw_material_items SET category=?, tracking_type=? WHERE LOWER(name)=LOWER(?)")->execute([$cat, $trackType, $name]);
                } else {
                    $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)")->execute([$name, $cat, $trackType]);
                }
            }
            json_response(['ok' => true]);
        }

        case 'delete_raw_material_item': {
            require_role(['Admin', 'Manager']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->prepare("DELETE FROM raw_material_items WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        case 'create_raw_material': {
            require_role(['Admin', 'Manager', 'Accountant', 'Operator']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $partyId = (int)($in['party_id'] ?? 0);
            $entryType = ($in['entry_type'] ?? 'MaterialIn') === 'ScrapOut' ? 'ScrapOut' : 'MaterialIn';
            $entryDate = trim((string)($in['entry_date'] ?? date('Y-m-d')));
            $materialName = trim((string)($in['material_name'] ?? 'PP Dana / Granules'));
            $materialCat = trim((string)($in['material_category'] ?? ($entryType === 'ScrapOut' ? 'Scrap / Waste' : 'Polymer / Dana')));
            $color = trim((string)($in['color'] ?? ''));
            $unitId = !empty($in['unit_id']) ? (int)$in['unit_id'] : null;
            $unitQty = max(0.0, (float)($in['unit_qty'] ?? 0));
            $bags = max(0.0, (float)($in['bags'] ?? $unitQty));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));

            $chk = $pdo->prepare("SELECT id, tracking_type FROM raw_material_items WHERE LOWER(name) = LOWER(?)");
            $chk->execute([$materialName]);
            $matRow = $chk->fetch();
            $trackType = ($in['tracking_type'] ?? ($matRow['tracking_type'] ?? 'Weight')) === 'Piece' ? 'Piece' : 'Weight';

            if ($trackType === 'Weight' && $weightKg <= 0 && $unitId && $unitQty > 0) {
                $kgPer = (float)$pdo->query("SELECT kg_per_unit FROM units WHERE id=$unitId")->fetchColumn();
                $weightKg = $unitQty * $kgPer;
            }
            $notes = trim((string)($in['notes'] ?? ''));
            if ($partyId <= 0 || $materialName === '' || ($trackType === 'Weight' && $weightKg <= 0) || ($trackType === 'Piece' && $unitQty <= 0)) {
                json_response(['error' => 'Party, material name, and positive weight (KG) or piece quantity are required'], 422);
            }

            if (!$matRow) {
                $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)")->execute([$materialName, $materialCat, $trackType]);
            }

            $pdo->prepare("INSERT INTO raw_material_entries (party_id, entry_type, entry_date, material_name, tracking_type, color, unit_id, unit_qty, bags, weight_kg, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
                ->execute([$partyId, $entryType, $entryDate, $materialName, $trackType, $color, $unitId, $unitQty, $bags, $weightKg, $notes, $user['id']]);
            json_response(['ok' => true]);
        }

        case 'delete_raw_material': {
            require_role(['Admin', 'Manager', 'Accountant']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $id = (int)(get_json_input()['id'] ?? 0);
            $pdo->prepare("DELETE FROM raw_material_entries WHERE id=?")->execute([$id]);
            json_response(['ok' => true]);
        }

        /* ---------------- USERS & ROLES ---------------- */
        case 'users': {
            require_role(['Admin']);
            $users = $pdo->query("SELECT id, username, full_name, role, is_active, created_at FROM users ORDER BY id ASC")->fetchAll();
            json_response(['users' => $users]);
        }

        case 'save_user': {
            require_role(['Admin']);
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $id = !empty($in['id']) ? (int)$in['id'] : null;
            $username = trim((string)($in['username'] ?? ''));
            $fullName = trim((string)($in['full_name'] ?? ''));
            $role = in_array($in['role'] ?? '', ['Admin', 'Manager', 'Accountant', 'Operator'], true) ? $in['role'] : 'Operator';
            $password = (string)($in['password'] ?? '');
            $isActive = isset($in['is_active']) ? (int)$in['is_active'] : 1;

            if ($username === '' || $fullName === '') json_response(['error' => 'Username and Full Name are required'], 422);
            if ($id) {
                if ($password !== '') {
                    $pdo->prepare("UPDATE users SET username=?, full_name=?, role=?, is_active=?, password_hash=? WHERE id=?")
                        ->execute([$username, $fullName, $role, $isActive, password_hash($password, PASSWORD_DEFAULT), $id]);
                } else {
                    $pdo->prepare("UPDATE users SET username=?, full_name=?, role=?, is_active=? WHERE id=?")
                        ->execute([$username, $fullName, $role, $isActive, $id]);
                }
            } else {
                if ($password === '') json_response(['error' => 'Password is required for new user'], 422);
                $pdo->prepare("INSERT INTO users (username, full_name, role, is_active, password_hash) VALUES (?,?,?,?,?)")
                    ->execute([$username, $fullName, $role, $isActive, password_hash($password, PASSWORD_DEFAULT)]);
            }
            json_response(['ok' => true]);
        }

        /* ---------------- HYBRID CLOUD SYNC ---------------- */
        case 'sync_status': {
            $metaRows = $pdo->query("SELECT k, v FROM sync_meta")->fetchAll();
            $meta = [];
            foreach ($metaRows as $r) {
                $meta[$r['k']] = $r['v'];
            }
            $pending = $pdo->query("SELECT id, action, payload_json, created_at FROM sync_outbox WHERE synced_at IS NULL ORDER BY id ASC")->fetchAll();
            foreach ($pending as &$p) {
                $p['payload'] = json_decode($p['payload_json'], true) ?: [];
                unset($p['payload_json']);
            }
            unset($p);
            json_response([
                'is_sqlite' => ($driver === 'sqlite'),
                'db_driver' => $driver,
                'pending_count' => count($pending),
                'pending_items' => $pending,
                'meta' => [
                    'server_url' => $meta['server_url'] ?? 'https://mobile.darearqamgrw.io/chair',
                    'sync_user' => $meta['sync_user'] ?? '',
                    'sync_pass' => $meta['sync_pass'] ?? '',
                    'last_synced_at' => $meta['last_synced_at'] ?? '',
                    'auto_sync' => ($meta['auto_sync'] ?? '1') === '1',
                ],
            ]);
        }

        case 'sync_save_config': {
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $pairs = [
                'server_url' => rtrim(trim((string)($in['server_url'] ?? '')), '/'),
                'sync_user' => trim((string)($in['sync_user'] ?? '')),
                'auto_sync' => !empty($in['auto_sync']) ? '1' : '0',
            ];
            if (isset($in['sync_pass']) && (string)$in['sync_pass'] !== '') {
                $pairs['sync_pass'] = (string)$in['sync_pass'];
            }
            $stmt = $driver === 'sqlite'
                ? $pdo->prepare("INSERT OR REPLACE INTO sync_meta (k, v) VALUES (?, ?)")
                : $pdo->prepare("REPLACE INTO sync_meta (k, v) VALUES (?, ?)");
            foreach ($pairs as $k => $v) {
                $stmt->execute([$k, $v]);
            }
            json_response(['ok' => true]);
        }

        case 'sync_mark_pushed': {
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $ids = get_json_input()['ids'] ?? [];
            if (is_array($ids) && count($ids) > 0) {
                $cleanIds = array_values(array_filter(array_map('intval', $ids), fn($x) => $x > 0));
                if ($cleanIds) {
                    $ph = implode(',', array_fill(0, count($cleanIds), '?'));
                    $now = date('Y-m-d H:i:s');
                    $pdo->prepare("UPDATE sync_outbox SET synced_at = ? WHERE id IN ($ph)")->execute(array_merge([$now], $cleanIds));
                }
            }
            json_response(['ok' => true]);
        }

        case 'sync_apply_pull': {
            if ($method !== 'POST') json_response(['error' => 'Method not allowed'], 405);
            $in = get_json_input();
            $tables = $in['tables'] ?? [];
            $serverTime = trim((string)($in['server_time'] ?? date('Y-m-d H:i:s')));
            if (!is_array($tables) || empty($tables)) {
                json_response(['error' => 'No tables data received'], 422);
            }
            apply_sync_pull($pdo, $driver, $tables, $serverTime);
            json_response(['ok' => true, 'last_synced_at' => $serverTime]);
        }

        default:
            json_response(['error' => 'Unknown action: ' . $action], 404);
    }
} catch (Throwable $e) {
    json_response(['error' => $e->getMessage()], 500);
}
