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
    $available = PDO::getAvailableDrivers();
    $mysqlErr = null;

    if ($mode === 'mysql' || $mode === 'auto') {
        if (!in_array('mysql', $available, true)) {
            $mysqlErr = 'PHP pdo_mysql extension is not enabled on this server.';
            if ($mode === 'mysql') {
                throw new RuntimeException($mysqlErr);
            }
        } else {
            try {
                $m = $cfg['mysql'];
                $dbName = preg_replace('/[^a-zA-Z0-9_]/', '', $m['dbname']);
                $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $m['host'], $m['port'], $dbName);
                try {
                    $pdo = new PDO($dsn, $m['username'], $m['password'], [
                        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                        PDO::ATTR_TIMEOUT => 3,
                    ]);
                } catch (PDOException $connEx) {
                    // If database doesn't exist (1049), try creating it (works on local/VPS)
                    if (strpos($connEx->getMessage(), '1049') !== false || strpos($connEx->getMessage(), 'Unknown database') !== false) {
                        $dsnBase = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $m['host'], $m['port']);
                        $tmp = new PDO($dsnBase, $m['username'], $m['password'], [
                            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                            PDO::ATTR_TIMEOUT => 3,
                        ]);
                        $tmp->exec("CREATE DATABASE IF NOT EXISTS `{$dbName}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
                        $tmp = null;
                        $pdo = new PDO($dsn, $m['username'], $m['password'], [
                            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                            PDO::ATTR_TIMEOUT => 3,
                        ]);
                    } else {
                        throw $connEx;
                    }
                }
                $driver = 'mysql';
                $activeDriver = $driver;
                run_migrations($pdo, $driver);
                return $pdo;
            } catch (Throwable $e) {
                $mysqlErr = $e->getMessage();
                if ($mode === 'mysql') {
                    throw $e;
                }
                // Fallback to SQLite in 'auto' mode
                $pdo = null;
            }
        }
    }

    if (!in_array('sqlite', $available, true)) {
        $msg = 'No supported PDO driver (pdo_sqlite is not enabled).';
        if ($mysqlErr) {
            $msg = 'MySQL Error: ' . $mysqlErr . ' | Fallback failed: pdo_sqlite is not enabled on this server. Set live DB credentials in api/config.local.php.';
        }
        throw new RuntimeException($msg);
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

    $migDir = __DIR__ . DIRECTORY_SEPARATOR . 'migrations';
    $files = [];
    if (is_dir($migDir)) {
        foreach (scandir($migDir) ?: [] as $entry) {
            if (substr($entry, -4) === '.php') {
                $files[] = $migDir . DIRECTORY_SEPARATOR . $entry;
            }
        }
    }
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
