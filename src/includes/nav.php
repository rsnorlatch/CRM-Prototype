<?php
$currentPage = $currentPage ?? '';
?>
<aside class="sidebar">
    <a class="brand" href="index.php"><img src="assets/images/logo-suna.png" alt="Logo SUNA"><span>SUNA<small>SUSU SARJANA</small></span></a>
    <nav class="sidebar-nav" aria-label="Navigasi utama">
        <a class="<?= $currentPage === 'home' ? 'on' : '' ?>" href="index.php" <?= $currentPage === 'home' ? 'aria-current="page"' : '' ?>><span class="menu-icon">⌂</span><span class="menu-label">Dashboard</span></a>
        <a class="<?= $currentPage === 'catalog' ? 'on' : '' ?>" href="katalog.php" <?= $currentPage === 'catalog' ? 'aria-current="page"' : '' ?>><span class="menu-icon">▦</span><span class="menu-label">Katalog Menu</span></a>
        <a href="../index.html#preorder" data-customer-link><span class="menu-icon">◷</span><span class="menu-label">Pre-Order</span></a>
        <a href="../index.html#orders" data-orders-link><span class="menu-icon" aria-hidden="true"><svg viewBox="0 0 16 16" focusable="false"><path d="M5 3.5h8v9H5zM2.5 5.5h1M2.5 8h1M2.5 10.5h1M7 6h4M7 8.5h4"/></svg></span><span class="menu-label">Pesanan Saya</span></a>
        <a class="<?= $currentPage === 'feedback' ? 'on' : '' ?>" href="keluhan_form.php" data-customer-link <?= $currentPage === 'feedback' ? 'aria-current="page"' : '' ?>><span class="menu-icon">☷</span><span class="menu-label">Kirim Masukan</span></a>
        <a href="../index.html#broadcast" data-admin-link hidden><span class="menu-icon">✉</span><span class="menu-label">Broadcast Promosi</span></a>
        <a class="<?= $currentPage === 'customers' ? 'on' : '' ?>" href="pelanggan.php" data-admin-link hidden <?= $currentPage === 'customers' ? 'aria-current="page"' : '' ?>><span class="menu-icon">♙</span><span class="menu-label">Data Pelanggan</span></a>
        <a class="<?= $currentPage === 'complaints' ? 'on' : '' ?>" href="keluhan_admin.php" data-admin-link hidden <?= $currentPage === 'complaints' ? 'aria-current="page"' : '' ?>><span class="menu-icon">☷</span><span class="menu-label">Keluhan &amp; Saran</span></a>
    </nav>
    <div class="sidebar-account">
        <span id="account-name">Memeriksa sesi...</span>
        <button id="logout-button" class="logout-button" type="button" hidden>Keluar</button>
    </div>
</aside>
