<?php
declare(strict_types=1);

function get_db_driver(): string {
    static $driver = null;
    if ($driver === null) {
        get_db($driver);
    }
    return $driver ?? 'sqlite';
}

function get_db(?string &$activeDriver = null): PDO {
    static $pdo = null;
    static $driver = null;

    if ($pdo !== null) {
        $activeDriver = $driver;
        return $pdo;
    }

    $cfg = require __DIR__ . '/config.php';
    $mode = $cfg['driver'] ?? 'auto';

    if ($mode === 'mysql' || $mode === 'auto') {
        try {
            $m = $cfg['mysql'];
            $dsnBase = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $m['host'], $m['port']);
            $tmp = new PDO($dsnBase, $m['username'], $m['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_TIMEOUT => 2,
            ]);
            $dbName = preg_replace('/[^a-zA-Z0-9_]/', '', $m['dbname']);
            $tmp->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
            $tmp = null;

            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $m['host'], $m['port'], $dbName);
            $pdo = new PDO($dsn, $m['username'], $m['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            $driver = 'mysql';
            $activeDriver = $driver;
            run_migrations($pdo, $driver);
            return $pdo;
        } catch (Throwable $e) {
            if ($mode === 'mysql') {
                throw $e;
            }
            // Fallback to SQLite in 'auto' mode
            $pdo = null;
        }
    }

    $dbPath = $cfg['sqlite']['path'];
    $dataDir = dirname($dbPath);
    if (!is_dir($dataDir)) {
        mkdir($dataDir, 0777, true);
    }

    $pdo = new PDO('sqlite:' . $dbPath);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA foreign_keys = ON;');

    // Cleanly reset legacy v1 prototype DB if it lacks the users table
    $hasUsers = (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='users'")->fetchColumn();
    $hasAnyTable = (int)$pdo->query("SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")->fetchColumn();
    if ($hasAnyTable > 0 && $hasUsers === 0) {
        $pdo = null;
        @unlink($dbPath);
        $pdo = new PDO('sqlite:' . $dbPath);
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $pdo->exec('PRAGMA foreign_keys = ON;');
    }

    $driver = 'sqlite';
    $activeDriver = $driver;
    run_migrations($pdo, $driver);

    return $pdo;
}

function run_migrations(PDO $pdo, string $driver): void {
    if ($driver === 'mysql') {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS migrations (
                id INT AUTO_INCREMENT PRIMARY KEY,
                version VARCHAR(191) NOT NULL UNIQUE,
                applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
    } else {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS migrations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                version TEXT NOT NULL UNIQUE,
                applied_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    }

    $applied = $pdo->query("SELECT version FROM migrations")->fetchAll(PDO::FETCH_COLUMN);
    $appliedMap = array_flip($applied);

    $files = glob(__DIR__ . DIRECTORY_SEPARATOR . 'migrations' . DIRECTORY_SEPARATOR . '*.php') ?: [];
    sort($files, SORT_NATURAL);

    $stmtInsert = $pdo->prepare("INSERT INTO migrations (version) VALUES (?)");

    foreach ($files as $file) {
        $version = basename($file, '.php');
        if (isset($appliedMap[$version])) {
            continue;
        }

        $migration = require $file;
        if (!is_callable($migration)) {
            throw new RuntimeException("Migration {$version} must return a callable.");
        }

        if ($driver === 'sqlite') {
            $pdo->beginTransaction();
        }
        try {
            $migration($pdo, $driver);
            $stmtInsert->execute([$version]);
            if ($driver === 'sqlite' && $pdo->inTransaction()) {
                $pdo->commit();
            }
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }
}
