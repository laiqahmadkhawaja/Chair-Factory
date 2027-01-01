<?php
declare(strict_types=1);

function syncable_actions(): array {
    return [
        'save_account', 'transfer_account', 'save_category', 'delete_category',
        'save_product', 'adjust_stock', 'save_party',
        'create_bill', 'update_bill', 'delete_bill', 'create_return',
        'create_payment', 'delete_payment',
        'save_expense_account', 'create_expense', 'delete_expense',
        'save_staff', 'create_staff_tx',
        'save_unit', 'delete_unit',
        'save_raw_material_item', 'delete_raw_material_item',
        'create_raw_material', 'delete_raw_material',
        'create_receiving_slip', 'delete_receiving_slip',
        'save_user',
    ];
}

function lookup_col(PDO $pdo, string $table, string $col, int $id): string {
    if ($id <= 0) return '';
    $st = $pdo->prepare("SELECT $col FROM $table WHERE id=?");
    $st->execute([$id]);
    return (string)($st->fetchColumn() ?: '');
}

function resolve_id_by(PDO $pdo, string $table, string $col, string $val, int $fallbackId = 0): int {
    if ($val !== '') {
        $st = $pdo->prepare("SELECT id FROM $table WHERE LOWER($col) = LOWER(?) LIMIT 1");
        $st->execute([$val]);
        $found = (int)$st->fetchColumn();
        if ($found > 0) return $found;
    }
    if ($fallbackId > 0) {
        $st = $pdo->prepare("SELECT id FROM $table WHERE id=? LIMIT 1");
        $st->execute([$fallbackId]);
        $found = (int)$st->fetchColumn();
        if ($found > 0) return $found;
    }
    return 0;
}

function enrich_sync_payload(PDO $pdo, string $action, array $in): array {
    if (!empty($in['party_id'])) $in['_party_name'] = lookup_col($pdo, 'parties', 'name', (int)$in['party_id']);
    if (!empty($in['account_id'])) $in['_account_name'] = lookup_col($pdo, 'accounts', 'name', (int)$in['account_id']);
    if (!empty($in['from_account_id'])) $in['_from_account_name'] = lookup_col($pdo, 'accounts', 'name', (int)$in['from_account_id']);
    if (!empty($in['to_account_id'])) $in['_to_account_name'] = lookup_col($pdo, 'accounts', 'name', (int)$in['to_account_id']);
    if (!empty($in['expense_account_id'])) $in['_expense_account_name'] = lookup_col($pdo, 'expense_accounts', 'name', (int)$in['expense_account_id']);
    if (!empty($in['staff_id'])) $in['_staff_name'] = lookup_col($pdo, 'staff', 'name', (int)$in['staff_id']);
    if (!empty($in['category_id'])) $in['_category_name'] = lookup_col($pdo, 'categories', 'name', (int)$in['category_id']);
    if (!empty($in['product_id'])) $in['_product_sku'] = lookup_col($pdo, 'products', 'sku', (int)$in['product_id']);
    if (!empty($in['unit_id'])) $in['_unit_name'] = lookup_col($pdo, 'units', 'name', (int)$in['unit_id']);
    if (!empty($in['bill_id'])) $in['_bill_no'] = lookup_col($pdo, 'bills', 'bill_no', (int)$in['bill_id']);

    if ($action === 'update_bill' || $action === 'delete_bill') {
        $bid = (int)($in['id'] ?? 0);
        if ($bid > 0) $in['_bill_no'] = lookup_col($pdo, 'bills', 'bill_no', $bid);
    }
    if ($action === 'delete_receiving_slip' && !empty($in['id'])) {
        $in['_slip_no'] = lookup_col($pdo, 'receiving_slips', 'slip_no', (int)$in['id']);
    }
    if (!empty($in['items']) && is_array($in['items'])) {
        foreach ($in['items'] as &$it) {
            if (!empty($it['product_id'])) $it['_product_sku'] = lookup_col($pdo, 'products', 'sku', (int)$it['product_id']);
            if (!empty($it['unit_id'])) $it['_unit_name'] = lookup_col($pdo, 'units', 'name', (int)$it['unit_id']);
        }
        unset($it);
    }
    return $in;
}

function flush_sync_outbox_op(): void {
    $op = $GLOBALS['_SYNC_PENDING_OP'] ?? null;
    $GLOBALS['_SYNC_PENDING_OP'] = null;
    if (!$op || empty($op['pdo']) || empty($op['action'])) return;
    try {
        /** @var PDO $pdo */
        $pdo = $op['pdo'];
        $stmt = $pdo->prepare("INSERT INTO sync_outbox (action, payload_json) VALUES (?, ?)");
        $stmt->execute([$op['action'], json_encode($op['payload'], JSON_UNESCAPED_UNICODE)]);
    } catch (Throwable $e) {
        // Never fail the primary response if outbox logging fails
    }
}

function require_sync_auth(PDO $pdo, array $in): array {
    if (!empty($_SESSION['user'])) {
        return $_SESSION['user'];
    }
    $username = trim((string)($in['sync_user'] ?? ($_SERVER['PHP_AUTH_USER'] ?? '')));
    $password = (string)($in['sync_pass'] ?? ($_SERVER['PHP_AUTH_PW'] ?? ''));
    if ($username === '' || $password === '') {
        json_response(['error' => 'Sync authentication required', 'auth_required' => true], 401);
    }
    $st = $pdo->prepare("SELECT * FROM users WHERE username=? AND is_active=1 LIMIT 1");
    $st->execute([$username]);
    $u = $st->fetch();
    if (!$u || !password_verify($password, $u['password_hash'])) {
        json_response(['error' => 'Invalid sync username or password'], 401);
    }
    return $u;
}

function sync_table_order(): array {
    return [
        'users',
        'accounts',
        'account_transfers',
        'categories',
        'products',
        'parties',
        'bills',
        'bill_items',
        'bill_returns',
        'payments',
        'expense_accounts',
        'expenses',
        'staff',
        'staff_transactions',
        'raw_material_items',
        'units',
        'receiving_slips',
        'raw_material_entries',
    ];
}

function export_sync_tables(PDO $pdo): array {
    $out = [];
    foreach (sync_table_order() as $tbl) {
        $out[$tbl] = $pdo->query("SELECT * FROM $tbl ORDER BY id ASC")->fetchAll();
    }
    return $out;
}

function apply_sync_pull(PDO $pdo, string $driver, array $tables, string $serverTime): void {
    if ($driver === 'sqlite') {
        $pdo->exec('PRAGMA foreign_keys = OFF;');
    } else {
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 0;');
    }

    $pdo->beginTransaction();
    try {
        $order = sync_table_order();
        foreach (array_reverse($order) as $tbl) {
            if (!isset($tables[$tbl])) continue;
            $pdo->exec("DELETE FROM $tbl");
        }
        foreach ($order as $tbl) {
            $rows = $tables[$tbl] ?? [];
            if (!is_array($rows) || count($rows) === 0) continue;
            $cols = array_keys($rows[0]);
            $colList = implode(',', array_map(fn($c) => "`$c`", $cols));
            $placeholders = implode(',', array_fill(0, count($cols), '?'));
            $stmt = $pdo->prepare("INSERT INTO $tbl ($colList) VALUES ($placeholders)");
            foreach ($rows as $row) {
                $vals = [];
                foreach ($cols as $c) {
                    $vals[] = $row[$c] ?? null;
                }
                $stmt->execute($vals);
            }
        }
        if ($driver === 'sqlite') {
            $pdo->prepare("INSERT OR REPLACE INTO sync_meta (k, v) VALUES ('last_synced_at', ?)")->execute([$serverTime]);
        } else {
            $pdo->prepare("REPLACE INTO sync_meta (k, v) VALUES ('last_synced_at', ?)")->execute([$serverTime]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        if ($driver === 'sqlite') $pdo->exec('PRAGMA foreign_keys = ON;');
        else $pdo->exec('SET FOREIGN_KEY_CHECKS = 1;');
        throw $e;
    }

    if ($driver === 'sqlite') {
        $pdo->exec('PRAGMA foreign_keys = ON;');
    } else {
        $pdo->exec('SET FOREIGN_KEY_CHECKS = 1;');
    }
}

function replay_sync_op(PDO $pdo, string $driver, array $user, string $action, array $in): void {
    $clampSub = $driver === 'mysql' ? 'GREATEST(0, stock_qty - ?)' : 'MAX(0, stock_qty - ?)';
    switch ($action) {
        case 'save_party': {
            $type = ($in['party_type'] ?? 'Customer') === 'Supplier' ? 'Supplier' : 'Customer';
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') return;
            $existingId = !empty($in['id']) ? resolve_id_by($pdo, 'parties', 'name', $name, (int)$in['id']) : resolve_id_by($pdo, 'parties', 'name', $name);
            $city = trim((string)($in['city'] ?? ''));
            $phone = trim((string)($in['phone'] ?? ''));
            $address = trim((string)($in['address'] ?? ''));
            $opening = (float)($in['opening_balance'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($existingId > 0) {
                $pdo->prepare("UPDATE parties SET party_type=?, name=?, city=?, phone=?, address=?, opening_balance=?, notes=? WHERE id=?")
                    ->execute([$type, $name, $city, $phone, $address, $opening, $notes, $existingId]);
            } else {
                $pdo->prepare("INSERT INTO parties (party_type, name, city, phone, address, opening_balance, notes) VALUES (?,?,?,?,?,?,?)")
                    ->execute([$type, $name, $city, $phone, $address, $opening, $notes]);
            }
            return;
        }
        case 'save_account': {
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') return;
            $id = resolve_id_by($pdo, 'accounts', 'name', $name, (int)($in['id'] ?? 0));
            $type = in_array($in['account_type'] ?? '', ['Cash', 'Bank', 'MobileWallet'], true) ? $in['account_type'] : 'Cash';
            $no = trim((string)($in['account_no'] ?? ''));
            $open = (float)($in['opening_balance'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($id > 0) {
                $pdo->prepare("UPDATE accounts SET name=?, account_type=?, account_no=?, opening_balance=?, notes=? WHERE id=?")
                    ->execute([$name, $type, $no, $open, $notes, $id]);
            } else {
                $pdo->prepare("INSERT INTO accounts (name, account_type, account_no, opening_balance, notes) VALUES (?,?,?,?,?)")
                    ->execute([$name, $type, $no, $open, $notes]);
            }
            return;
        }
        case 'transfer_account': {
            $from = resolve_id_by($pdo, 'accounts', 'name', (string)($in['_from_account_name'] ?? ''), (int)($in['from_account_id'] ?? 0));
            $to = resolve_id_by($pdo, 'accounts', 'name', (string)($in['_to_account_name'] ?? ''), (int)($in['to_account_id'] ?? 0));
            $amount = (float)($in['amount'] ?? 0);
            $date = trim((string)($in['transfer_date'] ?? date('Y-m-d')));
            $notes = trim((string)($in['notes'] ?? ''));
            if ($from > 0 && $to > 0 && $from !== $to && $amount > 0) {
                $pdo->prepare("INSERT INTO account_transfers (from_account_id, to_account_id, transfer_date, amount, notes) VALUES (?,?,?,?,?)")
                    ->execute([$from, $to, $date, $amount, $notes]);
            }
            return;
        }
        case 'save_category': {
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') return;
            $id = resolve_id_by($pdo, 'categories', 'name', $name, (int)($in['id'] ?? 0));
            $desc = trim((string)($in['description'] ?? ''));
            if ($id > 0) $pdo->prepare("UPDATE categories SET name=?, description=? WHERE id=?")->execute([$name, $desc, $id]);
            else $pdo->prepare("INSERT INTO categories (name, description) VALUES (?,?)")->execute([$name, $desc]);
            return;
        }
        case 'save_product': {
            $sku = trim((string)($in['sku'] ?? ''));
            $name = trim((string)($in['name'] ?? ''));
            if ($sku === '' || $name === '') return;
            $id = resolve_id_by($pdo, 'products', 'sku', $sku, (int)($in['id'] ?? 0));
            $catId = resolve_id_by($pdo, 'categories', 'name', (string)($in['_category_name'] ?? ''), (int)($in['category_id'] ?? 0));
            $color = trim((string)($in['color'] ?? 'Assorted'));
            $purchasePrice = (float)($in['purchase_price'] ?? 0);
            $unitPrice = (float)($in['unit_price'] ?? 0);
            $moldingRate = (float)($in['molding_rate'] ?? $unitPrice);
            $stock = (int)($in['stock_qty'] ?? 0);
            $min = (int)($in['min_stock'] ?? 25);
            $trackStock = isset($in['track_stock']) ? (int)$in['track_stock'] : 1;
            $pipesPerUnit = max(0, (int)($in['pipes_per_unit'] ?? 0));
            if ($id > 0) {
                $pdo->prepare("UPDATE products SET sku=?, name=?, category_id=?, color=?, purchase_price=?, unit_price=?, molding_rate=?, min_stock=?, track_stock=?, pipes_per_unit=? WHERE id=?")
                    ->execute([$sku, $name, $catId, $color, $purchasePrice, $unitPrice, $moldingRate, $min, $trackStock, $pipesPerUnit, $id]);
            } else {
                $pdo->prepare("INSERT INTO products (sku, name, category_id, color, purchase_price, unit_price, molding_rate, stock_qty, min_stock, track_stock, pipes_per_unit) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
                    ->execute([$sku, $name, $catId, $color, $purchasePrice, $unitPrice, $moldingRate, $stock, $min, $trackStock, $pipesPerUnit]);
            }
            return;
        }
        case 'adjust_stock': {
            $pid = resolve_id_by($pdo, 'products', 'sku', (string)($in['_product_sku'] ?? ''), (int)($in['product_id'] ?? 0));
            $delta = (int)($in['delta'] ?? 0);
            if ($pid > 0 && $delta !== 0) {
                $pdo->prepare("UPDATE products SET stock_qty = " . ($driver === 'mysql' ? 'GREATEST(0, stock_qty + ?)' : 'MAX(0, stock_qty + ?)') . " WHERE id=?")
                    ->execute([$delta, $pid]);
            }
            return;
        }
        case 'create_bill': {
            $billType = in_array($in['bill_type'] ?? '', ['JobWork', 'Sale', 'Purchase'], true) ? $in['bill_type'] : 'JobWork';
            $partyId = resolve_id_by($pdo, 'parties', 'name', (string)($in['_party_name'] ?? ''), (int)($in['party_id'] ?? 0));
            $billDate = trim((string)($in['bill_date'] ?? date('Y-m-d')));
            $discount = max(0.0, (float)($in['discount'] ?? 0));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));
            $scrapKg = max(0.0, (float)($in['scrap_kg'] ?? 0));
            $paidNow = max(0.0, (float)($in['paid_amount'] ?? 0));
            $accountId = resolve_id_by($pdo, 'accounts', 'name', (string)($in['_account_name'] ?? ''), (int)($in['account_id'] ?? 0));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];
            if ($partyId <= 0 || !$items) return;

            $subtotal = 0.0;
            $sumRowWt = 0.0;
            $sumPipes = 0;
            $clean = [];
            $stmtPP = $pdo->prepare("SELECT pipes_per_unit FROM products WHERE id=?");
            foreach ($items as $it) {
                $pid = resolve_id_by($pdo, 'products', 'sku', (string)($it['_product_sku'] ?? ''), (int)($it['product_id'] ?? 0));
                $qty = (int)($it['qty'] ?? 0);
                $avgWt = max(0.0, (float)($it['avg_weight_kg'] ?? 0));
                $rowWt = round($qty * $avgWt, 2);
                $price = (float)($it['unit_price'] ?? 0);
                if ($pid <= 0 || $qty <= 0) continue;
                if (isset($it['pipes_used'])) {
                    $rowPipes = max(0, (int)$it['pipes_used']);
                } else {
                    $stmtPP->execute([$pid]);
                    $rowPipes = $qty * max(0, (int)$stmtPP->fetchColumn());
                }
                $lt = $qty * $price;
                $subtotal += $lt;
                $sumRowWt += $rowWt;
                $sumPipes += $rowPipes;
                $clean[] = [$pid, $qty, $avgWt, $rowWt, $rowPipes, $price, $lt];
            }
            if (!$clean) return;
            if ($weightKg <= 0 && $sumRowWt > 0) $weightKg = round($sumRowWt, 2);
            $total = max(0.0, $subtotal - $discount);
            $prefix = $billType === 'Purchase' ? 'PUR-' : ($billType === 'JobWork' ? 'JOB-' : 'INV-');
            $nextNum = (int)$pdo->query("SELECT COALESCE(MAX(id),0)+1001 FROM bills")->fetchColumn();
            $billNo = $prefix . $nextNum;

            $pdo->prepare("INSERT INTO bills (bill_no, bill_type, party_id, bill_date, subtotal, discount, total_amount, weight_kg, scrap_kg, pipes_used, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
                ->execute([$billNo, $billType, $partyId, $billDate, $subtotal, $discount, $total, $weightKg, $scrapKg, $sumPipes, $notes, $user['id']]);
            $billId = (int)$pdo->lastInsertId();
            $insItem = $pdo->prepare("INSERT INTO bill_items (bill_id, product_id, qty, avg_weight_kg, row_weight_kg, pipes_used, unit_price, line_total) VALUES (?,?,?,?,?,?,?,?)");
            $updStock = $billType === 'Sale'
                ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                : ($billType === 'Purchase' ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1") : null);
            foreach ($clean as $c) {
                $insItem->execute([$billId, $c[0], $c[1], $c[2], $c[3], $c[4], $c[5], $c[6]]);
                if ($updStock) $updStock->execute([$c[1], $c[0]]);
            }
            if ($paidNow > 0 && $accountId > 0) {
                $payType = $billType === 'Purchase' ? 'SupplierPayment' : 'Recovery';
                $pdo->prepare("INSERT INTO payments (payment_type, party_id, account_id, payment_date, amount, reference_no, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                    ->execute([$payType, $partyId, $accountId, $billDate, $paidNow, $billNo, 'Paid with ' . $billNo, $user['id']]);
            }
            return;
        }
        case 'update_bill': {
            $id = resolve_id_by($pdo, 'bills', 'bill_no', (string)($in['_bill_no'] ?? ''), (int)($in['id'] ?? 0));
            if ($id <= 0) return;
            $bill = $pdo->query("SELECT * FROM bills WHERE id=$id")->fetch();
            if (!$bill) return;
            $billType = in_array($in['bill_type'] ?? '', ['JobWork', 'Sale', 'Purchase'], true) ? $in['bill_type'] : $bill['bill_type'];
            $partyId = resolve_id_by($pdo, 'parties', 'name', (string)($in['_party_name'] ?? ''), (int)($in['party_id'] ?? 0));
            $billDate = trim((string)($in['bill_date'] ?? $bill['bill_date']));
            $discount = max(0.0, (float)($in['discount'] ?? 0));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));
            $scrapKg = max(0.0, (float)($in['scrap_kg'] ?? 0));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];
            if ($partyId <= 0 || !$items) return;

            $oldItems = $pdo->query("SELECT product_id, qty FROM bill_items WHERE bill_id=$id")->fetchAll();
            $revStock = $bill['bill_type'] === 'Sale'
                ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                : ($bill['bill_type'] === 'Purchase' ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1") : null);
            if ($revStock) foreach ($oldItems as $oi) $revStock->execute([$oi['qty'], $oi['product_id']]);
            $pdo->prepare("DELETE FROM bill_items WHERE bill_id=?")->execute([$id]);

            $subtotal = 0.0;
            $sumRowWt = 0.0;
            $sumPipes = 0;
            $clean = [];
            $stmtPP = $pdo->prepare("SELECT pipes_per_unit FROM products WHERE id=?");
            foreach ($items as $it) {
                $pid = resolve_id_by($pdo, 'products', 'sku', (string)($it['_product_sku'] ?? ''), (int)($it['product_id'] ?? 0));
                $qty = (int)($it['qty'] ?? 0);
                $avgWt = max(0.0, (float)($it['avg_weight_kg'] ?? 0));
                $rowWt = round($qty * $avgWt, 2);
                $price = (float)($it['unit_price'] ?? 0);
                if ($pid <= 0 || $qty <= 0) continue;
                if (isset($it['pipes_used'])) {
                    $rowPipes = max(0, (int)$it['pipes_used']);
                } else {
                    $stmtPP->execute([$pid]);
                    $rowPipes = $qty * max(0, (int)$stmtPP->fetchColumn());
                }
                $lt = $qty * $price;
                $subtotal += $lt;
                $sumRowWt += $rowWt;
                $sumPipes += $rowPipes;
                $clean[] = [$pid, $qty, $avgWt, $rowWt, $rowPipes, $price, $lt];
            }
            if ($weightKg <= 0 && $sumRowWt > 0) $weightKg = round($sumRowWt, 2);
            $total = max(0.0, $subtotal - $discount);
            $pdo->prepare("UPDATE bills SET bill_type=?, party_id=?, bill_date=?, subtotal=?, discount=?, total_amount=?, weight_kg=?, scrap_kg=?, pipes_used=?, notes=? WHERE id=?")
                ->execute([$billType, $partyId, $billDate, $subtotal, $discount, $total, $weightKg, $scrapKg, $sumPipes, $notes, $id]);
            $insItem = $pdo->prepare("INSERT INTO bill_items (bill_id, product_id, qty, avg_weight_kg, row_weight_kg, pipes_used, unit_price, line_total) VALUES (?,?,?,?,?,?,?,?)");
            $updStock = $billType === 'Sale'
                ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1")
                : ($billType === 'Purchase' ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1") : null);
            foreach ($clean as $c) {
                $insItem->execute([$id, $c[0], $c[1], $c[2], $c[3], $c[4], $c[5], $c[6]]);
                if ($updStock) $updStock->execute([$c[1], $c[0]]);
            }
            return;
        }
        case 'delete_bill': {
            $id = resolve_id_by($pdo, 'bills', 'bill_no', (string)($in['_bill_no'] ?? ''), (int)($in['id'] ?? 0));
            if ($id <= 0) return;
            $bill = $pdo->query("SELECT * FROM bills WHERE id=$id")->fetch();
            if (!$bill) return;
            $items = $pdo->query("SELECT product_id, qty FROM bill_items WHERE bill_id=$id")->fetchAll();
            $adj = $bill['bill_type'] === 'Sale'
                ? $pdo->prepare("UPDATE products SET stock_qty = stock_qty + ? WHERE id=? AND track_stock=1")
                : ($bill['bill_type'] === 'Purchase' ? $pdo->prepare("UPDATE products SET stock_qty = $clampSub WHERE id=? AND track_stock=1") : null);
            if ($adj) foreach ($items as $it) $adj->execute([$it['qty'], $it['product_id']]);
            $pdo->prepare("DELETE FROM bills WHERE id=?")->execute([$id]);
            return;
        }
        case 'create_payment': {
            $type = ($in['payment_type'] ?? 'Recovery') === 'SupplierPayment' ? 'SupplierPayment' : 'Recovery';
            $partyId = resolve_id_by($pdo, 'parties', 'name', (string)($in['_party_name'] ?? ''), (int)($in['party_id'] ?? 0));
            $accountId = resolve_id_by($pdo, 'accounts', 'name', (string)($in['_account_name'] ?? ''), (int)($in['account_id'] ?? 0));
            $date = trim((string)($in['payment_date'] ?? date('Y-m-d')));
            $amount = (float)($in['amount'] ?? 0);
            $ref = trim((string)($in['reference_no'] ?? ''));
            $notes = trim((string)($in['notes'] ?? ''));
            if ($partyId > 0 && $accountId > 0 && $amount > 0) {
                $pdo->prepare("INSERT INTO payments (payment_type, party_id, account_id, payment_date, amount, reference_no, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                    ->execute([$type, $partyId, $accountId, $date, $amount, $ref, $notes, $user['id']]);
            }
            return;
        }
        case 'save_expense_account': {
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') return;
            $id = resolve_id_by($pdo, 'expense_accounts', 'name', $name, (int)($in['id'] ?? 0));
            $desc = trim((string)($in['description'] ?? ''));
            if ($id > 0) $pdo->prepare("UPDATE expense_accounts SET name=?, description=? WHERE id=?")->execute([$name, $desc, $id]);
            else $pdo->prepare("INSERT INTO expense_accounts (name, description) VALUES (?,?)")->execute([$name, $desc]);
            return;
        }
        case 'create_expense': {
            $expAccId = resolve_id_by($pdo, 'expense_accounts', 'name', (string)($in['_expense_account_name'] ?? ''), (int)($in['expense_account_id'] ?? 0));
            $accId = resolve_id_by($pdo, 'accounts', 'name', (string)($in['_account_name'] ?? ''), (int)($in['account_id'] ?? 0));
            $date = trim((string)($in['expense_date'] ?? date('Y-m-d')));
            $amount = (float)($in['amount'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($expAccId > 0 && $accId > 0 && $amount > 0) {
                $pdo->prepare("INSERT INTO expenses (expense_account_id, account_id, expense_date, amount, notes, created_by) VALUES (?,?,?,?,?,?)")
                    ->execute([$expAccId, $accId, $date, $amount, $notes, $user['id']]);
            }
            return;
        }
        case 'save_staff': {
            $name = trim((string)($in['name'] ?? ''));
            if ($name === '') return;
            $id = resolve_id_by($pdo, 'staff', 'name', $name, (int)($in['id'] ?? 0));
            $desig = trim((string)($in['designation'] ?? 'Operator'));
            $phone = trim((string)($in['phone'] ?? ''));
            $sal = (float)($in['monthly_salary'] ?? 0);
            $join = trim((string)($in['joining_date'] ?? date('Y-m-d')));
            $open = (float)($in['opening_balance'] ?? 0);
            if ($id > 0) {
                $pdo->prepare("UPDATE staff SET name=?, designation=?, phone=?, monthly_salary=?, joining_date=?, opening_balance=? WHERE id=?")
                    ->execute([$name, $desig, $phone, $sal, $join, $open, $id]);
            } else {
                $pdo->prepare("INSERT INTO staff (name, designation, phone, monthly_salary, joining_date, opening_balance) VALUES (?,?,?,?,?,?)")
                    ->execute([$name, $desig, $phone, $sal, $join, $open]);
            }
            return;
        }
        case 'create_staff_tx': {
            $sid = resolve_id_by($pdo, 'staff', 'name', (string)($in['_staff_name'] ?? ''), (int)($in['staff_id'] ?? 0));
            $type = in_array($in['tx_type'] ?? '', ['SalaryAccrual', 'SalaryPaid', 'Advance'], true) ? $in['tx_type'] : 'SalaryPaid';
            $accId = !empty($in['account_id']) ? resolve_id_by($pdo, 'accounts', 'name', (string)($in['_account_name'] ?? ''), (int)$in['account_id']) : null;
            $date = trim((string)($in['tx_date'] ?? date('Y-m-d')));
            $amount = (float)($in['amount'] ?? 0);
            $notes = trim((string)($in['notes'] ?? ''));
            if ($sid > 0 && $amount > 0) {
                $pdo->prepare("INSERT INTO staff_transactions (staff_id, tx_type, account_id, tx_date, amount, notes, created_by) VALUES (?,?,?,?,?,?,?)")
                    ->execute([$sid, $type, $accId, $date, $amount, $notes, $user['id']]);
            }
            return;
        }
        case 'save_unit': {
            $name = trim((string)($in['name'] ?? ''));
            $short = trim((string)($in['short_code'] ?? 'bg'));
            $kgPer = (float)($in['kg_per_unit'] ?? 0);
            if ($name === '' || $kgPer <= 0) return;
            $id = resolve_id_by($pdo, 'units', 'name', $name, (int)($in['id'] ?? 0));
            if ($id > 0) $pdo->prepare("UPDATE units SET name=?, short_code=?, kg_per_unit=? WHERE id=?")->execute([$name, $short, $kgPer, $id]);
            else $pdo->prepare("INSERT INTO units (name, short_code, kg_per_unit) VALUES (?,?,?)")->execute([$name, $short, $kgPer]);
            return;
        }
        case 'save_raw_material_item': {
            $name = trim((string)($in['name'] ?? ''));
            $cat = trim((string)($in['category'] ?? 'Polymer / Dana'));
            $trackType = ($in['tracking_type'] ?? 'Weight') === 'Piece' ? 'Piece' : 'Weight';
            if ($name === '') return;
            $id = resolve_id_by($pdo, 'raw_material_items', 'name', $name, (int)($in['id'] ?? 0));
            if ($id > 0) $pdo->prepare("UPDATE raw_material_items SET name=?, category=?, tracking_type=? WHERE id=?")->execute([$name, $cat, $trackType, $id]);
            else $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)")->execute([$name, $cat, $trackType]);
            return;
        }
        case 'create_raw_material': {
            $partyId = resolve_id_by($pdo, 'parties', 'name', (string)($in['_party_name'] ?? ''), (int)($in['party_id'] ?? 0));
            $entryType = ($in['entry_type'] ?? 'MaterialIn') === 'ScrapOut' ? 'ScrapOut' : 'MaterialIn';
            $entryDate = trim((string)($in['entry_date'] ?? date('Y-m-d')));
            $matName = trim((string)($in['material_name'] ?? 'PP Dana / Granules'));
            $matCat = trim((string)($in['material_category'] ?? 'Polymer / Dana'));
            $trackType = ($in['tracking_type'] ?? 'Weight') === 'Piece' ? 'Piece' : 'Weight';
            $color = trim((string)($in['color'] ?? ''));
            $unitId = !empty($in['unit_id']) ? resolve_id_by($pdo, 'units', 'name', (string)($in['_unit_name'] ?? ''), (int)$in['unit_id']) : null;
            $unitQty = max(0.0, (float)($in['unit_qty'] ?? 0));
            $weightKg = max(0.0, (float)($in['weight_kg'] ?? 0));
            $notes = trim((string)($in['notes'] ?? ''));
            if ($partyId <= 0 || $matName === '' || ($trackType === 'Weight' && $weightKg <= 0) || ($trackType === 'Piece' && $unitQty <= 0)) return;
            if (resolve_id_by($pdo, 'raw_material_items', 'name', $matName) === 0) {
                $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)")->execute([$matName, $matCat, $trackType]);
            }
            $pdo->prepare("INSERT INTO raw_material_entries (party_id, entry_type, entry_date, material_name, tracking_type, color, unit_id, unit_qty, bags, weight_kg, notes, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
                ->execute([$partyId, $entryType, $entryDate, $matName, $trackType, $color, $unitId ?: null, $unitQty, $unitQty, $weightKg, $notes, $user['id']]);
            return;
        }
        case 'create_receiving_slip': {
            $partyId = resolve_id_by($pdo, 'parties', 'name', (string)($in['_party_name'] ?? ''), (int)($in['party_id'] ?? 0));
            $slipDate = trim((string)($in['slip_date'] ?? date('Y-m-d')));
            $slipNo = trim((string)($in['slip_no'] ?? ''));
            $vehicleNo = trim((string)($in['vehicle_no'] ?? ''));
            $notes = trim((string)($in['notes'] ?? ''));
            $items = $in['items'] ?? [];
            if ($partyId <= 0 || !$items) return;
            if ($slipNo === '') {
                $nextNum = (int)$pdo->query("SELECT COALESCE(MAX(id), 0) + 1 FROM receiving_slips")->fetchColumn();
                $slipNo = sprintf('RCV-%s-%04d', date('Y'), $nextNum);
            }
            $totalUnits = 0.0;
            $totalWeightKg = 0.0;
            $clean = [];
            foreach ($items as $it) {
                $matName = trim((string)($it['material_name'] ?? ''));
                $matCat = trim((string)($it['material_category'] ?? 'Polymer / Dana'));
                $trackType = ($it['tracking_type'] ?? 'Weight') === 'Piece' ? 'Piece' : 'Weight';
                $color = trim((string)($it['color'] ?? ''));
                $unitId = !empty($it['unit_id']) ? resolve_id_by($pdo, 'units', 'name', (string)($it['_unit_name'] ?? ''), (int)$it['unit_id']) : null;
                $unitQty = max(0.0, (float)($it['unit_qty'] ?? 0));
                $weightKg = max(0.0, (float)($it['weight_kg'] ?? 0));
                if ($matName === '' || ($trackType === 'Weight' && $weightKg <= 0) || ($trackType === 'Piece' && $unitQty <= 0)) continue;
                $totalUnits += $unitQty;
                $totalWeightKg += $weightKg;
                $clean[] = [$matName, $matCat, $trackType, $color, $unitId ?: null, $unitQty, $weightKg];
            }
            if (!$clean) return;
            $pdo->prepare("INSERT INTO receiving_slips (slip_no, party_id, slip_date, vehicle_no, total_units, total_weight_kg, notes, created_by) VALUES (?,?,?,?,?,?,?,?)")
                ->execute([$slipNo, $partyId, $slipDate, $vehicleNo, $totalUnits, $totalWeightKg, $notes, $user['id']]);
            $slipId = (int)$pdo->lastInsertId();
            $itemNotes = $slipNo . ($vehicleNo !== '' ? ' • ' . $vehicleNo : '') . ($notes !== '' ? ' • ' . $notes : '');
            foreach ($clean as [$matName, $matCat, $trackType, $color, $unitId, $unitQty, $weightKg]) {
                if (resolve_id_by($pdo, 'raw_material_items', 'name', $matName) === 0) {
                    $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?,?,?)")->execute([$matName, $matCat ?: 'Polymer / Dana', $trackType]);
                }
                $pdo->prepare("INSERT INTO raw_material_entries (party_id, slip_id, entry_type, entry_date, material_name, tracking_type, color, unit_id, unit_qty, bags, weight_kg, notes, created_by) VALUES (?,?,'MaterialIn',?,?,?,?,?,?,?,?,?,?)")
                    ->execute([$partyId, $slipId, $slipDate, $matName, $trackType, $color, $unitId, $unitQty, $unitQty, $weightKg, $itemNotes, $user['id']]);
            }
            return;
        }
        case 'delete_receiving_slip': {
            $id = resolve_id_by($pdo, 'receiving_slips', 'slip_no', (string)($in['_slip_no'] ?? ''), (int)($in['id'] ?? 0));
            if ($id > 0) {
                $pdo->prepare("DELETE FROM raw_material_entries WHERE slip_id=?")->execute([$id]);
                $pdo->prepare("DELETE FROM receiving_slips WHERE id=?")->execute([$id]);
            }
            return;
        }
    }
}
