<?php
declare(strict_types=1);

return function (PDO $pdo, string $driver = 'sqlite'): void {
    if ($driver === 'mysql') {
        $pCols = array_column($pdo->query("SHOW COLUMNS FROM products")->fetchAll(), 'Field');
        if (!in_array('pipes_per_unit', $pCols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN pipes_per_unit INT NOT NULL DEFAULT 0 AFTER track_stock");
        }

        $bCols = array_column($pdo->query("SHOW COLUMNS FROM bills")->fetchAll(), 'Field');
        if (!in_array('pipes_used', $bCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN pipes_used INT NOT NULL DEFAULT 0 AFTER scrap_kg");
        }

        $biCols = array_column($pdo->query("SHOW COLUMNS FROM bill_items")->fetchAll(), 'Field');
        if (!in_array('pipes_used', $biCols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN pipes_used INT NOT NULL DEFAULT 0 AFTER row_weight_kg");
        }

        $rmiCols = array_column($pdo->query("SHOW COLUMNS FROM raw_material_items")->fetchAll(), 'Field');
        if (!in_array('tracking_type', $rmiCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_items ADD COLUMN tracking_type VARCHAR(20) NOT NULL DEFAULT 'Weight' AFTER category");
        }

        $rmeCols = array_column($pdo->query("SHOW COLUMNS FROM raw_material_entries")->fetchAll(), 'Field');
        if (!in_array('tracking_type', $rmeCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN tracking_type VARCHAR(20) NOT NULL DEFAULT 'Weight' AFTER material_name");
        }
    } else {
        $pCols = array_column($pdo->query("PRAGMA table_info(products)")->fetchAll(), 'name');
        if (!in_array('pipes_per_unit', $pCols, true)) {
            $pdo->exec("ALTER TABLE products ADD COLUMN pipes_per_unit INTEGER NOT NULL DEFAULT 0");
        }

        $bCols = array_column($pdo->query("PRAGMA table_info(bills)")->fetchAll(), 'name');
        if (!in_array('pipes_used', $bCols, true)) {
            $pdo->exec("ALTER TABLE bills ADD COLUMN pipes_used INTEGER NOT NULL DEFAULT 0");
        }

        $biCols = array_column($pdo->query("PRAGMA table_info(bill_items)")->fetchAll(), 'name');
        if (!in_array('pipes_used', $biCols, true)) {
            $pdo->exec("ALTER TABLE bill_items ADD COLUMN pipes_used INTEGER NOT NULL DEFAULT 0");
        }

        $rmiCols = array_column($pdo->query("PRAGMA table_info(raw_material_items)")->fetchAll(), 'name');
        if (!in_array('tracking_type', $rmiCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_items ADD COLUMN tracking_type TEXT NOT NULL DEFAULT 'Weight'");
        }

        $rmeCols = array_column($pdo->query("PRAGMA table_info(raw_material_entries)")->fetchAll(), 'name');
        if (!in_array('tracking_type', $rmeCols, true)) {
            $pdo->exec("ALTER TABLE raw_material_entries ADD COLUMN tracking_type TEXT NOT NULL DEFAULT 'Weight'");
        }
    }

    // Seed Chair Pipe in raw_material_items if not present
    $chk = $pdo->prepare("SELECT id FROM raw_material_items WHERE LOWER(name) = LOWER(?)");
    $chk->execute(['Chair Pipe']);
    if (!$chk->fetchColumn()) {
        $pdo->prepare("INSERT INTO raw_material_items (name, category, tracking_type) VALUES (?, ?, ?)")
            ->execute(['Chair Pipe', 'Pipes / Hardware', 'Piece']);
    }
};
