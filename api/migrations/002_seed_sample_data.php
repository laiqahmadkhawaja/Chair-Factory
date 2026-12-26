<?php
declare(strict_types=1);

return function (PDO $pdo): void {
    // Only seed if database is empty (preserves existing data if upgrading)
    if ((int)$pdo->query("SELECT COUNT(*) FROM users")->fetchColumn() > 0) {
        return;
    }

    // Users
    $stmtU = $pdo->prepare("INSERT INTO users (username, full_name, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)");
    $stmtU->execute(['admin', 'Factory Owner (Admin)', password_hash('admin123', PASSWORD_DEFAULT), 'Admin']);
    $stmtU->execute(['manager', 'Usman Tariq (Manager)', password_hash('manager123', PASSWORD_DEFAULT), 'Manager']);
    $stmtU->execute(['accountant', 'Bilal Ahmed (Accountant)', password_hash('acc123', PASSWORD_DEFAULT), 'Accountant']);
    $stmtU->execute(['operator', 'Hamza Ali (Sales Operator)', password_hash('op123', PASSWORD_DEFAULT), 'Operator']);

    // Accounts
    $stmtA = $pdo->prepare("INSERT INTO accounts (name, account_type, account_no, opening_balance, notes) VALUES (?, ?, ?, ?, ?)");
    $stmtA->execute(['Factory Cash Drawer', 'Cash', 'CASH-01', 250000, 'Daily cash counter']);
    $stmtA->execute(['HBL Business Account', 'Bank', 'PK32HABB000123456789', 850000, 'Main factory bank account']);
    $stmtA->execute(['Meezan Bank', 'Bank', 'PK18MEZN000987654321', 420000, 'Supplier & raw material payments']);
    $stmtA->execute(['JazzCash Business', 'Mobile Wallet', '0300-4128890', 65000, 'Quick mobile recoveries']);

    // Categories
    $stmtC = $pdo->prepare("INSERT INTO categories (name, description) VALUES (?, ?)");
    $categories = [
        ['Arm Chair', 'Standard & heavy-duty plastic arm chairs'],
        ['Armless Chair', 'Dining and event armless chairs'],
        ['Outdoor & Lawn', 'UV-resistant patio & lawn chairs'],
        ['Banquet / Event', 'Stackable marriage hall chairs'],
        ['Kids Furniture', 'Junior study and play chairs'],
        ['Plastic Tables', 'Center and dining plastic tables'],
    ];
    foreach ($categories as $c) $stmtC->execute($c);

    // Products
    $stmtP = $pdo->prepare("INSERT INTO products (sku, name, category_id, color, purchase_price, unit_price, stock_qty, min_stock) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    $products = [
        ['SM-101', 'Classic Arm Chair', 1, 'Teak Brown', 1050, 1450, 320, 50],
        ['SM-102', 'Royal High-Back Chair', 1, 'Mahogany', 1350, 1850, 180, 40],
        ['SM-201', 'Elegant Dining Chair', 2, 'Ivory White', 850, 1200, 410, 60],
        ['SM-301', 'Heavy Duty Lawn Chair', 3, 'Forest Green', 1180, 1650, 95, 30],
        ['SM-401', 'Banquet Stackable Chair', 4, 'Pearl White', 780, 1100, 540, 100],
        ['SM-501', 'Junior Kids Chair', 5, 'Sky Blue', 450, 680, 22, 30],
        ['SM-601', 'Center Plastic Table (4x2)', 6, 'Teak Wood', 2500, 3400, 45, 15],
    ];
    foreach ($products as $p) $stmtP->execute($p);

    // Parties (Customers & Suppliers)
    $stmtPt = $pdo->prepare("INSERT INTO parties (party_type, name, city, phone, address, opening_balance, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
    $parties = [
        ['Customer', 'Al-Madina Furniture Mart', 'Lahore', '0300-4128890', 'Hall Road, Lahore', 45000, 'Wholesale dealer'],
        ['Customer', 'Bismillah Plastic Center', 'Gujranwala', '0321-8841200', 'GT Road, Gujranwala', 18000, 'Monthly settlement'],
        ['Customer', 'Karachi Chair House', 'Karachi', '0333-2190445', 'Nursery Furniture Market, Karachi', 120000, 'Transport via bilty'],
        ['Customer', 'Sargodha Home Needs', 'Sargodha', '0345-6671234', 'Kutchery Bazar, Sargodha', 0, 'Cash + 15 days credit'],
        ['Supplier', 'Sabic Polymer Traders', 'Lahore', '0300-8451122', 'Sundar Industrial Estate, Lahore', 95000, 'PP & HDPE Granules Supplier'],
        ['Supplier', 'Pak Masterbatch & Pigments', 'Sheikhupura', '0322-4419900', 'Sheikhupura Road', 30000, 'Color masterbatch supplier'],
    ];
    foreach ($parties as $pt) $stmtPt->execute($pt);

    // Sample Bills & Returns
    $today = date('Y-m-d');
    $d1 = date('Y-m-d', strtotime('-15 days'));
    $d2 = date('Y-m-d', strtotime('-10 days'));
    $d3 = date('Y-m-d', strtotime('-5 days'));
    $d4 = date('Y-m-d', strtotime('-2 days'));

    $stmtB = $pdo->prepare("INSERT INTO bills (bill_no, bill_type, party_id, bill_date, subtotal, discount, total_amount, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmtBI = $pdo->prepare("INSERT INTO bill_items (bill_id, product_id, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)");

    $stmtB->execute(['INV-1001', 'Sale', 1, $d1, 145000, 5000, 140000, 'Dispatched via Shahbaz Transport', 1]);
    $stmtBI->execute([1, 1, 100, 1450, 145000]);

    $stmtB->execute(['INV-1002', 'Sale', 2, $d2, 92500, 0, 92500, '50x Royal High-Back Chair', 1]);
    $stmtBI->execute([2, 2, 50, 1850, 92500]);

    $stmtB->execute(['INV-1003', 'Sale', 3, $d3, 220000, 10000, 210000, 'Karachi Bilty #449', 1]);
    $stmtBI->execute([3, 5, 200, 1100, 220000]);

    $stmtB->execute(['PUR-1001', 'Purchase', 5, $d2, 210000, 0, 210000, 'Raw Material & Moulded Stock Batch', 1]);
    $stmtBI->execute([4, 1, 200, 1050, 210000]);

    $stmtB->execute(['INV-1004', 'Sale', 4, $today, 72000, 0, 72000, '60x Elegant Dining Chair', 1]);
    $stmtBI->execute([5, 3, 60, 1200, 72000]);

    $stmtR = $pdo->prepare("INSERT INTO bill_returns (return_no, bill_id, return_date, total_amount, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)");
    $stmtRI = $pdo->prepare("INSERT INTO bill_return_items (return_id, product_id, qty, unit_price, line_total) VALUES (?, ?, ?, ?, ?)");
    $stmtR->execute(['RET-1001', 1, $d4, 7250, '5 chairs returned from transit', 1]);
    $stmtRI->execute([1, 1, 5, 1450, 7250]);

    $stmtPay = $pdo->prepare("INSERT INTO payments (payment_type, party_id, account_id, payment_date, amount, reference_no, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
    $stmtPay->execute(['Recovery', 1, 2, $d2, 100000, 'HBL-88412', 'Partial recovery against INV-1001', 1]);
    $stmtPay->execute(['Recovery', 2, 1, $d3, 60000, 'RCPT-201', 'Cash collected', 1]);
    $stmtPay->execute(['Recovery', 3, 2, $d4, 150000, 'MCB-99201', 'Advance + old balance', 1]);
    $stmtPay->execute(['SupplierPayment', 5, 3, $d4, 180000, 'MEZN-4410', 'Paid to Sabic Polymer Traders', 1]);

    // Expense Accounts & Expenses
    $stmtEA = $pdo->prepare("INSERT INTO expense_accounts (name, description) VALUES (?, ?)");
    foreach ([
        ['Raw Material (PP/HDPE)', 'Plastic granules & masterbatch purchases'],
        ['Electricity & Generator', 'WAPDA industrial bills and diesel'],
        ['Factory Maintenance', 'Molding machine & die repairs'],
        ['Transport & Freight', 'Delivery loader rent and fuel'],
        ['Office & Tea/Misc', 'Daily factory petty cash'],
    ] as $ec) {
        $stmtEA->execute($ec);
    }

    $stmtExp = $pdo->prepare("INSERT INTO expenses (expense_account_id, account_id, expense_date, description, amount, reference_no, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)");
    $stmtExp->execute([2, 2, $d2, 'WAPDA Industrial Bill', 78500, 'BILL-9021', 1]);
    $stmtExp->execute([4, 1, $d3, 'Local Delivery Loader Fuel', 14500, 'CASH-11', 1]);
    $stmtExp->execute([3, 1, $today, 'Hydraulic Seal Replacement', 9200, 'CASH-14', 1]);

    // Staff & Transactions
    $stmtSt = $pdo->prepare("INSERT INTO staff (name, designation, phone, monthly_salary, joining_date, opening_balance) VALUES (?, ?, ?, ?, ?, ?)");
    $stmtSt->execute(['Muhammad Akram', 'Senior Molding Operator', '0301-4455667', 45000, '2024-03-01', 0]);
    $stmtSt->execute(['Asif Mehmood', 'Helper / Packer', '0302-9988776', 28000, '2025-01-15', 0]);
    $stmtSt->execute(['Sajid Hussain', 'Loader Driver', '0334-1122334', 35000, '2024-08-10', 0]);

    $stmtST = $pdo->prepare("INSERT INTO staff_transactions (staff_id, tx_type, account_id, tx_date, amount, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)");
    $stmtST->execute([1, 'SalaryAccrual', null, $d1, 45000, 'Monthly salary posted', 1]);
    $stmtST->execute([1, 'SalaryPaid', 1, $d3, 30000, 'Partial salary paid in cash', 1]);
    $stmtST->execute([2, 'SalaryAccrual', null, $d1, 28000, 'Monthly salary posted', 1]);
    $stmtST->execute([2, 'Advance', 1, $d4, 5000, 'Cash advance', 1]);
};
