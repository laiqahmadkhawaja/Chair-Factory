<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS receiving_slips (
                id INT AUTO_INCREMENT PRIMARY KEY,
                slip_no VARCHAR(80) NOT NULL UNIQUE,
                party_id INT NOT NULL,
                slip_date DATE NOT NULL,
                vehicle_no VARCHAR(120) NOT NULL DEFAULT '',
                total_units DECIMAL(14,2) NOT NULL DEFAULT 0,
                total_weight_kg DECIMAL(14,2) NOT NULL DEFAULT 0,
                notes TEXT,
                created_by INT NULL,
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE RESTRICT
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");

        $rmCols = array_column($pdo->query("SHOW COLUMNS FROM raw_material_entries")->fetchAll(), 'Field');
        if (!in_array('slip_id', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN slip_id INT NULL AFTER party_id");
        }
        if (!in_array('color', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN color VARCHAR(120) NOT NULL DEFAULT '' AFTER material_name");
        }
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS receiving_slips (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slip_no TEXT NOT NULL UNIQUE,
                party_id INTEGER NOT NULL,
                slip_date TEXT NOT NULL,
                vehicle_no TEXT NOT NULL DEFAULT '',
                total_units REAL NOT NULL DEFAULT 0,
                total_weight_kg REAL NOT NULL DEFAULT 0,
                notes TEXT NOT NULL DEFAULT '',
                created_by INTEGER,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY (party_id) REFERENCES parties(id) ON DELETE RESTRICT
            )
        ");

        $rmCols = array_column($pdo->query("PRAGMA table_info(raw_material_entries)")->fetchAll(), 'name');
        if (!in_array('slip_id', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN slip_id INTEGER");
        }
        if (!in_array('color', $rmCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN color TEXT NOT NULL DEFAULT ''");
        }
    }
};
