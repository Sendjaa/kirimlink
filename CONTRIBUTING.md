# Panduan Berkontribusi (`CONTRIBUTING.md`)

Terima kasih sudah tertarik berkontribusi pada pengembangan **KirimLink**! Dokumen ini berisi panduan singkat agar proses kontribusi berjalan rapi, aman, dan mudah ditinjau (*review*).

---

## Cara Berkontribusi

### 1. Laporkan Bug atau Usulkan Fitur
Sebelum membuat *Pull Request* besar, silakan buka *Issue* terlebih dahulu menggunakan template yang tersedia:
- **Laporan Bug**: Gunakan template [bug-report.md](./.github/ISSUE_TEMPLATE/bug-report.md)
- **Usulan Fitur**: Gunakan template [featured-request.md](./.github/ISSUE_TEMPLATE/featured-request.md)

### 2. Siapkan Lingkungan Pengembangan Lokal
1. *Fork* repositori ini ke akun GitHub Anda, lalu *clone*:
   ```bash
   git clone https://github.com/Sendjaa/kirimlink.git
   cd kirimlink
   ```
2. Instal dependensi dan siapkan variabel lingkungan lokal:
   ```bash
   npm install
   cp .env.example .env.local
   ```
3. Buat *branch* baru dari `main` dengan nama yang deskriptif:
   ```bash
   git checkout -b feat/nama-fitur-anda
   # atau untuk perbaikan bug:
   git checkout -b fix/deskripsi-bug
   ```

---

## Standar Kode & Pengujian

Sebelum melakukan *commit* dan membuat *Pull Request*, pastikan perubahan Anda memenuhi standar berikut:

1. **TypeScript & Linting**:
   Jalankan pengecekan tipe dan ESLint untuk memastikan tidak ada error kompilasi:
   ```bash
   npx tsc --noEmit
   npm run lint
   npm run build
   ```
2. **Encoding UTF-8 Tanpa BOM**:
   Pastikan seluruh file sumber (`.ts`, `.tsx`, `.json`, `.md`) disimpan menggunakan encoding **UTF-8 tanpa BOM** agar tidak mengganggu parser JSON maupun alur CI.
3. **Keamanan & Rahasia (Secrets)**:
   - Jangan pernah melakukan *commit* file `.env.local`, folder `data/`, token akses Meta (`IGAA...` / `EAA...`), atau `INSTAGRAM_APP_SECRET`.
   - Jika menambahkan variabel lingkungan baru, daftarkan contohnya di `.env.example` dan dokumentasikan di `README.md`.
4. **Konvensi Pesan Commit**:
   Gunakan format pesan commit yang jelas dan ringkas:
   - `feat:` untuk penambahan fitur baru (contoh: `feat: tambah filter tanggal pada export CSV leads`)
   - `fix:` untuk perbaikan bug (contoh: `fix: tangani payload story mention tanpa media url`)
   - `docs:` untuk pembaruan dokumentasi (contoh: `docs: perbarui panduan setup webhook meta`)
   - `refactor:` untuk perapian struktur kode tanpa mengubah perilaku

---

## Mengajukan Pull Request (PR)

1. *Push* branch Anda ke repositori fork:
   ```bash
   git push origin feat/nama-fitur-anda
   ```
2. Buka **Pull Request** menuju branch `main` repositori utama.
3. Jelaskan secara ringkas:
   - Apa perubahan yang dilakukan dan alasannya.
   - Langkah pengujian yang sudah dilakukan (sertakan tangkapan layar jika mengubah tampilan Dashboard UI).
4. Pastikan seluruh pemeriksaan otomatis pada **GitHub Actions CI** (`Typecheck, Lint & Build`) berstatus hijau sebelum PR digabungkan (*merge*).