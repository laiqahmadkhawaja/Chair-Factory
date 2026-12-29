<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $cols = array_column($pdo->query("SHOW COLUMNS FROM bill_items")->fetchAll(), 'Field');
        if (!in_array('avg_weight_kg', $cols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN avg_weight_kg DECIMAL(10,4) NOT NULL DEFAULT 0 AFTER qty");
        }
        if (!in_array('row_weight_kg', $cols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN row_weight_kg DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER avg_weight_kg");
        }
    } else {
        $cols = array_column($pdo->query("PRAGMA table_info(bill_items)")->fetchAll(), 'name');
        if (!in_array('avg_weight_kg', $cols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN avg_weight_kg REAL NOT NULL DEFAULT 0");
        }
        if (!in_array('row_weight_kg', $cols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN row_weight_kg REAL NOT NULL DEFAULT 0");
        }
    }
};
