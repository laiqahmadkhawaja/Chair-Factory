<?php
declare(strict_types=1);

$config = [
    // 'auto' = use MySQL if available, otherwise fallback to SQLite
    // 'mysql' = force MySQL/MariaDB
    // 'sqlite' = force SQLite
    'driver' => getenv('CHAIR_DB_DRIVER') ?: (getenv('APP_DB_DRIVER') ?: 'auto'),
    'mysql' => [
        'host' => getenv('CHAIR_MYSQL_HOST') ?: '127.0.0.1',
        'port' => (int)(getenv('CHAIR_MYSQL_PORT') ?: 3306),
        'dbname' => getenv('CHAIR_MYSQL_DB') ?: 'chair_erp',
        'username' => getenv('CHAIR_MYSQL_USER') ?: 'root',
        'password' => getenv('CHAIR_MYSQL_PASS') ?: '',
    ],
    'sqlite' => [
        'path' => getenv('CHAIR_SQLITE_PATH') ?: (getenv('APP_SQLITE_PATH') ?: (dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'chair.db')),
    ],
];

$localConfigPath = __DIR__ . '/config.local.php';
if (file_exists($localConfigPath)) {
    $local = require $localConfigPath;
    if (is_array($local)) {
        $config = array_replace_recursive($config, $local);
    }
}

return $config;
