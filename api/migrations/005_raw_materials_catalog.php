<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS raw_material_items (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(191) NOT NULL UNIQUE,
                category VARCHAR(120) NOT NULL DEFAULT 'Polymer / Dana',
                created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS raw_material_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL DEFAULT 'Polymer / Dana',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    }

    if ((int)$pdo->query("SELECT COUNT(*) FROM raw_material_items")->fetchColumn() === 0) {
        $stmt = $pdo->prepare("INSERT INTO raw_material_items (name, category) VALUES (?, ?)");
        foreach ([
            ['PP Dana / Granules', 'Polymer / Dana'],
            ['HDPE Dana', 'Polymer / Dana'],
            ['PPCP (Copolymer)', 'Polymer / Dana'],
            ['Calcium Filler', 'Filler / Additive'],
            ['Molding Scrap / Waste', 'Scrap / Waste'],
        ] as $row) {
            $stmt->execute($row);
        }
    }
};
