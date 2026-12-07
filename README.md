# SUNA CRM Prototype

Prototipe CRM untuk worksheet P11 SUNA. Aplikasi menggunakan halaman PHP yang sudah ada pada project (`src/`) dan Supabase untuk login serta penyimpanan data. Tampilan mengikuti wireframe GitHub: sidebar biru, panel konten putih, tabel abu-abu, dan logo SUNA.

## Fitur yang disesuaikan

- **Pendaftaran member / QR:** buka `src/index.php?source=qr` dan gunakan URL tersebut sebagai tujuan QR. Pelanggan dapat masuk atau mendaftar; persetujuan WhatsApp tidak wajib dan dapat diubah dari halaman akun.
- **Data pelanggan:** pencarian dan perubahan nama/nomor. Nomor WhatsApp disamarkan di daftar.
- **Katalog menu:** admin dapat melihat, menambah, mengubah, dan menghapus menu.
- **Keluhan & saran:** pelanggan mengirim masukan, admin menunjuk PIC (termasuk Nopal/Febri) serta memperbarui status.
- **Pre-order dan status pesanan:** gunakan `index.html#preorder` dan `index.html#orders`.
- **POV pelanggan:** menu admin (Data Pelanggan, Keluhan & Saran, Broadcast, form katalog) disembunyikan dari pelanggan. Pelanggan mendapat menu **Pesanan Saya** (status + rating) dan **Kirim Masukan** (dengan riwayat masukan sendiri). Admin melihat **Pesanan & Rating**.
- **Nomor HP khusus WhatsApp:** input `Nomor WhatsApp aktif` dinormalisasi ke `+62...` (menerima `0812…`, `812…`, `+62…`) dan divalidasi sebagai nomor seluler. Pelanggan dapat mengubah nomornya sendiri di dashboard. Logika bersama ada di `src/assets/js/phone.js`.
- **Rating pelayanan:** pelanggan memberi 1–5 bintang + komentar opsional pada pesanan berstatus *Selesai* (satu rating per pesanan). Admin melihat rating per pesanan dan rata-rata keseluruhan.
- **Broadcast promosi:** tersedia di `index.html#broadcast`; pesan hanya dikirim kepada pelanggan yang menyetujui promo.

## Menyiapkan Supabase

1. Buat project Supabase dan jalankan seluruh `supabase/schema.sql` di **SQL Editor**. SQL menyiapkan tabel pelanggan, katalog, pre-order, keluhan, kampanye, kebijakan RLS, dan beberapa menu simulasi.
2. Salin **Project URL** dan **publishable key** ke `config.js`. Jangan pernah menaruh service-role key atau token WhatsApp di file web.
3. Daftarkan akun admin melalui halaman pendaftaran. Cari UUID akun tersebut di **Authentication → Users**, lalu jadikan admin melalui SQL Editor:

   ```sql
   update public.profiles
   set role = 'admin'
   where id = 'AUTH_USER_UUID';
   ```

4. Di pengaturan Auth Supabase, gunakan konfirmasi email untuk akun jika diinginkan. Jika konfirmasi email aktif, buka tautan email sebelum masuk.
5. **Jalankan ulang `supabase/schema.sql`** agar tabel `service_ratings` (rating) dan perbaikan RLS tabel `complaints` ikut dibuat. Untuk perubahan SQL yang dijalankan sebelumnya, jalankan kembali `supabase/schema.sql`; perubahan kolom dan kebijakan baru memakai `IF NOT EXISTS` dan penyesuaian constraint yang dapat diulang. Perubahan data lama yang gagal memenuhi format nomor WhatsApp perlu diperbaiki terlebih dahulu.
6. Untuk broadcast manual melalui tautan `wa.me`, jalankan `supabase/migrations/002_broadcast_wa_me_links.sql` setelah `schema.sql`.
7. Jalankan migrasi `supabase/migrations/20261207121930_allow_admin_campaign_completion.sql` setelah migrasi 002 agar admin dapat menandai kampanye manual selesai.

## Menjalankan website

Jalankan server PHP dari folder project:

```sh
php -S localhost:8000 -t .
```

Buka `http://localhost:8000/` untuk beranda PHP atau `http://localhost:8000/index.html` untuk prototipe pre-order/broadcast. Browser perlu akses internet untuk mengunduh Supabase JS.

## WhatsApp

Pembaruan status pesanan dan broadcast promosi menggunakan tautan `wa.me`. Tautan dibuka oleh admin, lalu pesan dikirim manual melalui WhatsApp; aplikasi tidak mengirim pesan otomatis atau menerima konfirmasi terkirim. Broadcast hanya membuat tautan untuk pelanggan yang menyetujui promo. Setelah semua pesan dikirim manual, admin dapat menandai kampanye selesai.

Gunakan data simulasi untuk tugas, demo, dan tangkapan layar; jangan tampilkan nomor WhatsApp pelanggan nyata.

Menu awal, identitas, harga, dan persetujuan pada prototipe hanya data uji. Sesuaikan menu simulasi dengan menu SUNA sebelum demo.
