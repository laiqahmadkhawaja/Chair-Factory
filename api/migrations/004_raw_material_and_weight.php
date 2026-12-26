<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $billCols = array_column($pdo->query("SHOW COLUMNS FROM bills")->fetchAll(), 'Field');
        if (!in_array('weight_kg', $billCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN weight_kg DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER total_amount");
        }
        if (!in_array('scrap_kg', $billCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN scrap_kg DECIMAL(14,2) NOT NULL DEFAULT 0 AFTER weight_kg");
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS raw_material_entries (
                id INT AUTO_INCREMENT PRIMARY KEY,
                party_id INT NOT NULL,
                entry_type VARCHAR(30) NOT NULL DEFAULT 'MaterialIn',
                entry_date DATE NOT NULL,
                material_name VARCHAR(191) NOT NULL DEFAULT 'PP Dana / Granules',
                bags DECIMAL(10,2) NOT NULL DEFAULT 0,
                weight_kg DECIMAL(14,2) NOT NULL DEFAULT 0,
                notes TEXT,
                created_by INT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE RESTRICT
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    } else {
        $billCols = array_column($pdo->query("PRAGMA table_info(bills)")->fetchAll(), 'name');
        if (!in_array('weight_kg', $billCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN weight_kg REAL NOT NULL DEFAULT 0");
        }
        if (!in_array('scrap_kg', $billCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN scrap_kg REAL NOT NULL DEFAULT 0");
        }

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS raw_material_entries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                party_id INTEGER NOT NULL,
                entry_type TEXT NOT NULL DEFAULT 'MaterialIn',
                entry_date TEXT NOT NULL,
                material_name TEXT NOT NULL DEFAULT 'PP Dana / Granules',
                bags REAL NOT NULL DEFAULT 0,
                weight_kg REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                created_by INTEGER,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE RESTRICT
            )
        ");
    }
};
