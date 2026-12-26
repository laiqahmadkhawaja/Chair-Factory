<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    // Add molding_rate (per-stroke charge) and track_stock (0 = job-work, no stock) to products
    $cols = [];
    if ($driver === 'mysql') {
        $rows = $pdo->query("SHOW COLUMNS FROM products")->fetchAll();
        foreach ($rows as $r) {
            $cols[] = $r['Field'];
        }
        if (!in_array('molding_rate', $cols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN molding_rate DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER category_id");
        }
        if (!in_array('track_stock', $cols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN track_stock TINYINT(1) NOT NULL DEFAULT 0 AFTER min_stock");
        }
    } else {
        $rows = $pdo->query("PRAGMA table_info(products)")->fetchAll();
        foreach ($rows as $r) {
            $cols[] = $r['name'];
        }
        if (!in_array('molding_rate', $cols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN molding_rate REAL NOT NULL DEFAULT 0");
        }
        if (!in_array('track_stock', $cols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN track_stock INTEGER NOT NULL DEFAULT 0");
        }
    }

    // Set realistic per-stroke molding rates on existing chair models & disable forced stock
    $rates = [
        'SM-101' => 280,
        'SM-102' => 350,
        'SM-201' => 240,
        'SM-301' => 320,
        'SM-401' => 220,
        'SM-501' => 150,
        'SM-601' => 650,
    ];
    $stmt = $pdo->prepare("UPDATE products SET molding_rate = ?, track_stock = 0 WHERE sku = ? AND molding_rate = 0");
    foreach ($rates as $sku => $rate) {
        $stmt->execute([$rate, $sku]);
    }
};
