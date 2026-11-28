# Panduan Konfigurasi Meta Developer Dashboard (`docs/meta-setup.md`)

Panduan langkah demi langkah untuk menyiapkan **Meta App**, menghubungkan akun **Instagram Profesional**, mendapatkan **Access Token**, serta mengaktifkan **Webhooks** agar KirimLink dapat menerima komentar dan DM secara *real-time*.

---

## Daftar Isi

- [1. Persiapan Akun Instagram](#1-persiapan-akun-instagram)
- [2. Membuat Aplikasi di Meta Developers](#2-membuat-aplikasi-di-meta-developers)
- [3. Menambahkan Produk Instagram & Mengambil Kredensial](#3-menambahkan-produk-instagram--mengambil-kredensial)
- [4. Menambahkan Instagram Tester (Mode Development)](#4-menambahkan-instagram-tester-mode-development)
- [5. Mengonfigurasi Webhooks Meta](#5-mengonfigurasi-webhooks-meta)
- [6. Daftar Izin (Permissions) yang Dibutuhkan](#6-daftar-izin-permissions-yang-dibutuhkan)
- [7. Checklist Verifikasi Akhir](#7-checklist-verifikasi-akhir)

---

## 1. Persiapan Akun Instagram

Sebelum membuka Meta Dashboard, pastikan akun Instagram Anda memenuhi syarat berikut:

1. **Ubah ke Akun Profesional**:
   - Buka aplikasi Instagram di ponsel → **Profil** → **Menu (☰)** → **Pengaturan dan privasi**.
   - Pilih **Jenis akun dan fitur** → **Beralih ke akun profesional** (pilih **Bisnis** atau **Kreator**).
2. **Aktifkan Akses Pesan ke Alat Terhubung** *(Wajib)*:
   - Buka **Pengaturan dan privasi** → **Pesan dan balasan cerita** → **Kontrol pesan**.
   - Aktifkan toggle **Izinkan akses ke pesan** (*Allow access to messages*). Tanpa langkah ini, API tidak dapat membaca DM masuk maupun mengirim balasan DM.

---

## 2. Membuat Aplikasi di Meta Developers

1. Buka [developers.facebook.com](https://developers.facebook.com/) dan login menggunakan akun Facebook Anda.
2. Klik menu **Aplikasi Saya (My Apps)** → **Buat Aplikasi (Create App)**.
3. Pada tahap pemilihan kasus penggunaan (*Use cases*):
   - Pilih **Lainnya (Other)** atau **Kelola perpesanan & konten di Instagram** (*Manage messaging & content on Instagram*).
4. Pilih jenis aplikasi **Bisnis (Business)** jika diminta.
5. Isi **Nama Aplikasi** (misalnya `KirimLink Automation`) dan email kontak, lalu klik **Buat Aplikasi**.

---

## 3. Menambahkan Produk Instagram & Mengambil Kredensial

### A. Mengambil `INSTAGRAM_APP_SECRET`
1. Di bilah sisi kiri dashboard aplikasi Anda, buka **Pengaturan Aplikasi (App Settings)** → **Dasar (Basic)**.
2. Cari kolom **Rahasia Aplikasi (App Secret)** dan klik **Tampilkan (Show)**.
3. Salin **32 karakter** kode tersebut dan masukkan ke `.env.local`:
   ```env
   INSTAGRAM_APP_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

### B. Menambahkan Produk Instagram & Membuat Token
1. Buka menu **Tambahkan Produk (Add Product)** di dashboard aplikasi, lalu klik **Siapkan (Set up)** pada kartu **Instagram**.
2. Masuk ke menu **Instagram** → **API setup with Instagram business login** (atau **Generate Access Tokens**).
3. Klik **Tambahkan akun (Add account)** dan login ke akun Instagram Profesional Anda.
4. Setelah akun terhubung, klik **Generate Token** di samping nama akun Anda:
   - Centang seluruh izin yang diminta.
   - Salin token yang muncul (`IGAA...` atau `EAA...`) dalam satu baris utuh tanpa tanda kutip ke `.env.local`:
     ```env
     INSTAGRAM_ACCESS_TOKEN=IGAAxxxxxxxxxxxxxxxxxxxxxxxxxxxx
     ```
   - *(Opsional)* Anda juga dapat langsung menambahkan token ini melalui menu **Multi-Akun** di Dashboard KirimLink.

> **Catatan Masa Berlaku Token:** Token yang dibuat dari dashboard umumnya berupa *Long-Lived Token* yang berlaku selama **60 hari**. Perbarui token sebelum masa berlakunya habis.

---

## 4. Menambahkan Instagram Tester (Mode Development)

Selama status Meta App Anda masih **Dalam Pengembangan (Development Mode)**, webhook dan pengiriman DM hanya akan merespons akun yang terdaftar sebagai penguji:

1. Buka menu **Peran Aplikasi (App Roles)** → **Peran (Roles)**.
2. Gulir ke bagian **Penguji Instagram (Instagram Testers)** → klik **Tambahkan Orang (Add People)**.
3. Masukkan *username* akun Instagram kedua Anda (akun yang akan dipakai untuk berkomentar/mengirim DM uji coba), lalu klik **Kirim**.
4. Login ke akun Instagram penguji tersebut melalui browser web ([instagram.com](https://www.instagram.com/)):
   - Buka **Pengaturan** → **Aplikasi dan situs web** → tab **Undangan Penguji (Tester Invites)**.
   - Klik **Terima (Accept)**.

---

## 5. Mengonfigurasi Webhooks Meta

Pastikan server KirimLink sudah berjalan dan memiliki URL HTTPS publik (dari Cloudflare Tunnel, ngrok, atau Vercel).

1. Di Meta Developer Dashboard, buka menu **Instagram** → **API setup with Instagram business login** → bagian **Configure webhooks** (atau menu **Webhooks**).
2. Klik **Edit** / **Configure**, lalu isi dua kolom berikut:
   - **Callback URL**:
     ```text
     [https://domain-atau-tunnel-anda.com/api/webhook](https://domain-atau-tunnel-anda.com/api/webhook)
     ```
   - **Verify Token**:
     Isi sama persis dengan nilai `WEBHOOK_VERIFY_TOKEN` di file `.env.local` Anda.
3. Klik **Verifikasi dan Simpan (Verify and Save)**.
   - Jika berhasil, jendela konfigurasi akan tertutup tanpa pesan error merah.
4. Pada daftar *Webhook Fields* di bawahnya, aktifkan (*Subscribe*) minimal 3 *field* berikut:

| Webhook Field | Fungsi di KirimLink | Wajib |
| :--- | :--- | :---: |
| `comments` | Menangkap komentar baru pada postingan & Reels untuk **Comment-to-DM**, balasan komentar publik, dan *Auto-Hide*. | Ya |
| `messages` | Menangkap DM masuk, *Story Mention*, dan ekstraksi nomor **WhatsApp / Email** (*Lead Capture*). | Ya |
| `messaging_postbacks` | Menangkap klik tombol **CTA**, **Follow Gate ("Cek Follow Dulu")**, dan **Persistent Menu**. | Ya |

---

## 6. Daftar Izin (Permissions) yang Dibutuhkan

Saat mengajukan *App Review* untuk mengubah aplikasi dari **Development Mode** menjadi **Live Mode** (agar bisa membalas komentar & DM dari semua pengguna Instagram secara publik), ajukan izin berikut:

| Permission | Kegunaan |
| :--- | :--- |
| `instagram_business_basic` | Membaca profil dasar akun Instagram terhubung dan mengecek status *follower* pada fitur *Follow Gate*. |
| `instagram_business_manage_comments` | Membaca *event* komentar, membalas komentar publik, dan menyembunyikan komentar spam (*Auto-Hide*). |
| `instagram_business_manage_messages` | Mengirim *Private Reply DM* dari komentar, membalas DM masuk, *Quick Replies*, dan *Carousel*. |

*(Catatan: Jika aplikasi menggunakan skema Facebook Page Linked / token `EAA...`, padanan izinnya adalah `instagram_basic`, `instagram_manage_comments`, `instagram_manage_messages`, dan `pages_manage_metadata`).*

---

## 7. Checklist Verifikasi Akhir

Sebelum melakukan pengujian penuh, pastikan seluruh poin di bawah ini sudah terpenuhi:

- [ ] Akun Instagram sudah berstatus **Bisnis** atau **Kreator**.
- [ ] Opsi **Izinkan akses ke pesan** di aplikasi Instagram sudah aktif.
- [ ] `WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_APP_SECRET` (32 karakter), dan `INSTAGRAM_ACCESS_TOKEN` sudah terisi di `.env.local` tanpa tanda kutip.
- [ ] Endpoint `https://domain-anda.com/api/health` menampilkan status `"healthy"`.
- [ ] Callback URL `/api/webhook` sudah terverifikasi di Meta Dashboard.
- [ ] Field `comments`, `messages`, dan `messaging_postbacks` sudah berstatus **Subscribed**.
- [ ] Akun tester sudah menerima undangan di tab **Tester Invites** (jika masih dalam *Development Mode*).