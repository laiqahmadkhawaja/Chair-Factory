<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS units (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(120) NOT NULL UNIQUE,
                short_code VARCHAR(30) NOT NULL DEFAULT 'bg',
                kg_per_unit DECIMAL(14,4) NOT NULL DEFAULT 1,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");

        $rmCols = array_column($pdo->query("SHOW COLUMNS FROM raw_material_entries")->fetchAll(), 'Field');
        if (!in_array('unit_id', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN unit_id INT NULL AFTER material_name");
        }
        if (!in_array('unit_qty', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN unit_qty DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER unit_id");
        }
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS units (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                short_code TEXT NOT NULL DEFAULT 'bg',
                kg_per_unit REAL NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");

        $rmCols = array_column($pdo->query("PRAGMA table_info(raw_material_entries)")->fetchAll(), 'name');
        if (!in_array('unit_id', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN unit_id INTEGER");
        }
        if (!in_array('unit_qty', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN unit_qty REAL NOT NULL DEFAULT 0");
        }
    }

    if ((int)$pdo->query("SELECT COUNT(*) FROM units")->fetchColumn() === 0) {
        $stmt = $pdo->prepare("INSERT INTO units (name, short_code, kg_per_unit) VALUES (?, ?, ?)");
        foreach ([
            ['KG', 'kg', 1],
            ['Bag (25 KG)', 'bg', 25],
            ['Bag (50 KG)', 'bg', 50],
            ['Sack (40 KG)', 'sk', 40],
            ['Ton (1000 KG)', 'ton', 1000],
        ] as $u) {
            $stmt->execute($u);
        }
    }
};
