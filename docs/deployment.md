# Panduan Deployment KirimLink (`docs/deployment.md`)

Panduan lengkap untuk men-deploy **KirimLink** ke lingkungan produksi maupun pengujian publik menggunakan **Vercel**, **Docker (VPS)**, atau **Cloudflare Tunnel**.

---

## Daftar Isi

- [1. Persiapan Penyimpanan Data (Upstash Redis vs Lokal)](#1-persiapan-penyimpanan-data-upstash-redis-vs-lokal)
- [2. Opsi A: Deploy ke Vercel (Rekomendasi Serverless)](#2-opsi-a-deploy-ke-vercel-rekomendasi-serverless)
- [3. Opsi B: Deploy dengan Docker (VPS / Self-Hosted)](#3-opsi-b-deploy-dengan-docker-vps--self-hosted)
- [4. Opsi C: Cloudflare Tunnel untuk Testing Lokal](#4-opsi-c-cloudflare-tunnel-untuk-testing-lokal)
- [5. Memperbarui Callback URL di Meta Dashboard](#5-memperbarui-callback-url-di-meta-dashboard)
- [6. Verifikasi Pasca-Deployment](#6-verifikasi-pasca-deployment)

---

## 1. Persiapan Penyimpanan Data (Upstash Redis vs Lokal)

KirimLink menggunakan adapter penyimpanan hybrid (`src/lib/storage/kv.ts`) untuk menyimpan aturan automasi, daftar multi-akun, data **Leads (WA & Email)**, statistik klik tautan, dan *Activity Logs*:

| Mode Lingkungan | Penyimpanan yang Disarankan | Keterangan |
| :--- | :--- | :--- |
| **Serverless (Vercel)** | **Upstash Redis** (`UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`) | **Wajib** agar data tidak hilang saat *function* Vercel *restart* atau *scale-out*. |
| **VPS / Docker / Lokal** | **JSON Lokal (`data/`)** atau **Upstash Redis** | Jika variabel Upstash dikosongkan, KirimLink otomatis menyimpan file JSON UTF-8 di folder `data/`. |

### Cara Membuat Database Upstash Redis Gratis
1. Daftar atau login di [console.upstash.com](https://console.upstash.com/).
2. Klik **Create Database**, pilih region terdekat (misalnya `ap-southeast-1` Singapura).
3. Salin nilai **`UPSTASH_REDIS_REST_URL`** dan **`UPSTASH_REDIS_REST_TOKEN`** dari bagian *REST API* untuk dimasukkan ke variabel lingkungan aplikasi Anda.

---

## 2. Opsi A: Deploy ke Vercel (Rekomendasi Serverless)

1. **Push ke GitHub**: Pastikan seluruh kode proyek sudah di-push ke repositori GitHub Anda (dan pastikan file `.env.local` serta folder `data/` tidak ikut ter-push karena sudah tercantum di `.gitignore`).
2. **Impor Proyek ke Vercel**:
   - Buka [vercel.com/new](https://vercel.com/new) dan pilih repositori `kirimlink`.
3. **Konfigurasi Environment Variables**:
   Masukkan variabel berikut di tab **Environment Variables** sebelum klik **Deploy**:
   - `WEBHOOK_VERIFY_TOKEN`: Token verifikasi webhook Anda.
   - `INSTAGRAM_APP_SECRET`: 32 karakter *App Secret* dari Meta Dashboard.
   - `INSTAGRAM_ACCESS_TOKEN`: Token akses akun Instagram Anda (`IGAA...` atau `EAA...`).
   - `META_GRAPH_VERSION`: `v27.0`
   - `NEXT_PUBLIC_APP_URL`: `https://nama-project-anda.vercel.app`
   - `UPSTASH_REDIS_REST_URL`: URL REST dari Upstash.
   - `UPSTASH_REDIS_REST_TOKEN`: Token REST dari Upstash.
   - *(Opsional)* `LEAD_CAPTURE_CONFIRM_TEXT` dan `EXTERNAL_WEBHOOK_URL`.
4. **Deploy**: Klik **Deploy** dan tunggu hingga proses build Next.js selesai.

---

## 3. Opsi B: Deploy dengan Docker (VPS / Self-Hosted)

Gunakan opsi ini jika Anda menjalankan KirimLink di VPS (Ubuntu/Debian/Cloud Server) dengan volume data persisten.

### Langkah 1: Siapkan File `.env.production`
Di server VPS Anda, masuk ke direktori proyek dan buat file `.env.production`:
```bash
cp .env.example .env.production
nano .env.production
```
Isi seluruh variabel wajib serta `NEXT_PUBLIC_APP_URL=https://domain-anda.com`.

### Langkah 2: Build & Jalankan Container Docker
```bash
# Buat folder data di host agar penyimpanan JSON tetap aman saat container diperbarui
mkdir -p data

# Build image produksi
docker build -t kirimlink:latest .

# Jalankan container dengan restart otomatis dan volume persisten
docker run -d \
  --name kirimlink \
  --restart unless-stopped \
  -p 3000:3000 \
  -v $(pwd)/data:/app/data \
  --env-file .env.production \
  kirimlink:latest
```

### Langkah 3: Pasang Reverse Proxy HTTPS (Caddy / Nginx)
Meta Webhook mewajibkan endpoint **HTTPS** dengan sertifikat SSL valid. Contoh konfigurasi ringkas menggunakan **Caddy** (`/etc/caddy/Caddyfile`):
```caddyfile
kirimlink.domainanda.com {
    reverse_proxy localhost:3000
}
```
Caddy akan otomatis menerbitkan sertifikat SSL Let's Encrypt.

---

## 4. Opsi C: Cloudflare Tunnel untuk Testing Lokal

Jika Anda ingin menjalankan KirimLink dari komputer lokal tanpa menyewa VPS atau domain:

1. Jalankan server KirimLink di terminal pertama:
   ```bash
   npm run dev
   ```
2. Jalankan Cloudflare Quick Tunnel di terminal kedua:
   ```bash
   npx cloudflared tunnel --url http://localhost:3000
   ```
3. Gunakan URL `https://*.trycloudflare.com` yang muncul sebagai domain webhook sementara. *(Catatan: URL Quick Tunnel akan berubah setiap kali perintah dijalankan ulang).*

---

## 5. Memperbarui Callback URL di Meta Dashboard

Setiap kali Anda berpindah lingkungan (dari lokal ke Vercel atau VPS):

1. Buka [developers.facebook.com](https://developers.facebook.com/) → pilih aplikasi Anda → **Instagram** → **API setup with Instagram business login** → **Configure webhooks**.
2. Klik **Edit** dan perbarui **Callback URL** menjadi:
   ```text
   [https://domain-produksi-anda.com/api/webhook](https://domain-produksi-anda.com/api/webhook)
   ```
3. Masukkan **Verify Token** yang sama dengan `WEBHOOK_VERIFY_TOKEN` di server produksi, lalu klik **Verify and Save**.
4. Pastikan *field* **`comments`**, **`messages`**, dan **`messaging_postbacks`** tetap berstatus **Subscribed**.

---

## 6. Verifikasi Pasca-Deployment

Jalankan pengecekan berikut untuk memastikan sistem siap menerima trafik:

1. **Cek Endpoint Kesehatan**:
   Buka `https://domain-produksi-anda.com/api/health` di browser. Pastikan respons menunjukkan:
   - `"status": "healthy"`
   - `"storage"` terbaca sesuai konfigurasi (`upstash` atau `file`)
   - Tidak ada peringatan pada bagian `warnings`.
2. **Cek Dashboard UI**:
   Buka `https://domain-produksi-anda.com`, pastikan daftar akun Instagram terhubung dan aturan automasi tampil normal.
3. **Uji End-to-End**:
   Kirim komentar uji coba dan DM berisi nomor WhatsApp atau email, lalu pastikan balasan DM terkirim dan data lead muncul di tab **Leads (Email/WA)**.