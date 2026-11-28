<p align="center">
  <img src="./docs/banner.jpg" alt="KirimLink Poster" width="100%">
</p>

# KirimLink

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-black.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg)
![Meta Graph API](https://img.shields.io/badge/Meta_Graph_API-v27.0-0668E1.svg)

**KirimLink** adalah platform automasi **Instagram DM & Comment Growth** berbasis Next.js (App Router) dan Meta Graph API resmi. Aplikasi ini membantu kreator maupun bisnis membalas komentar secara otomatis, mengirim tautan lewat DM, menangkap nomor WhatsApp & email prospek, serta memverifikasi status *follow*—semuanya dikelola lewat **Dashboard Web Interaktif** tanpa perlu menginstal database rumit.

---

## Daftar Isi

- [Fitur Utama](#fitur-utama)
- [Cara Kerja Sistem](#cara-kerja-sistem)
- [Struktur Proyek](#struktur-proyek)
- [Panduan Instalasi Pemula (Local Development)](#panduan-instalasi-pemula-local-development)
- [Pengaturan Variabel Lingkungan (.env.local)](#pengaturan-variabel-lingkungan-envlocal)
- [Cara Uji Coba Pertama Kali](#cara-uji-coba-pertama-kali)
- [Deployment ke Server Publik](#deployment-ke-server-publik)
- [Referensi Endpoint API](#referensi-endpoint-api)
- [Troubleshooting Umum](#troubleshooting-umum)
- [Kontribusi & Lisensi](#kontribusi--lisensi)

---

## Fitur Utama

### 1. Mesin Automasi Multi-Trigger
- **Comment-to-DM & Auto-Reply Komentar**: Membalas komentar publik secara acak sekaligus mengirim *Private Reply DM* secara otomatis berdasarkan kata kunci (*keyword* / *regex*) atau postingan/Reels tertentu (`mediaId`).
- **Incoming DM & Story Mention Auto-Reply**: Merespons pesan masuk dan *Story Mention* secara *real-time*, lengkap dengan dukungan **Spintax** (`{Halo|Hai|Hi}`) dan variabel dinamis (`@{username}`, `{comment}`).
- **Rich DM Formats**: Mendukung pesan teks biasa, **Tombol CTA** dengan *Click Tracking*, **Carousel (Generic Template)** multi-kartu, dan **Quick Replies** interaktif.
- **Follow Gate ("Cek Follow Dulu")**: Mengunci tautan eksklusif di balik tombol verifikasi status *follower* sebelum link utama dibuka.
- **Ice Breakers & Persistent Menu**: Mengatur pertanyaan pembuka DM dan menu tetap langsung dari dashboard.

### 2. Lead Capture & CRM Mini (WhatsApp & Email)
- **Ekstraksi Kontak Otomatis**: Mendeteksi nomor WhatsApp (dinormalisasi otomatis ke format internasional `628...`) dan alamat email dari DM masuk.
- **Deduplikasi & Riwayat Prospek**: Menggabungkan data prospek berulang berdasarkan `senderId`, email, atau nomor WhatsApp agar tidak ada data ganda.
- **Dashboard Leads & Export CSV**: Dilengkapi pencarian cepat, tombol **Chat WA** langsung (`wa.me`), konfirmasi otomatis ke pengirim, webhook eksternal (`EXTERNAL_WEBHOOK_URL`), dan unduh laporan **CSV**.

### 3. Keamanan, Keandalan & Multi-Akun
- **Multi-Akun Instagram & Webhook ID Resolver**: Mendukung koneksi banyak akun Instagram sekaligus dengan pemetaan otomatis antara ID OAuth dashboard dan *Instagram Scoped Business ID* dari Meta Webhook.
- **Instant Webhook Response (`after()`)**: Langsung membalas status `200 OK` ke Meta dalam hitungan milidetik sementara pengiriman pesan diproses di latar belakang agar bebas *timeout*.
- **Verifikasi Kriptografi HMAC SHA-256**: Memvalidasi setiap *payload* menggunakan header `X-Hub-Signature-256` (`crypto.timingSafeEqual`).
- **Auto-Detect Graph Endpoint**: Mendeteksi otomatis jenis token *Facebook/Unified Login* (`EAA...` via `graph.facebook.com`) maupun *Instagram Business Login* (`IGAA...` via `graph.instagram.com`).
- **Rate Limiter, Pacing & Moderasi**: Anti-spam dengan jeda pengiriman alami, *cooldown* 24 jam untuk *Default Reply*, dan *Auto-Hide* komentar berisi kata terlarang.

---

## Cara Kerja Sistem

```text
Event Instagram (Komentar / DM / Story Mention / Postback)
       │
       ▼
Meta Webhook ──► POST /api/webhook (Verifikasi HMAC + 200 OK)
                       │
                       ▼ (Diproses di latar belakang via Next.js after())
         Resolve Account ID & Dedupe Event
                       │
      ┌────────────────┼────────────────┬────────────────┐
      ▼                ▼                ▼                ▼
 Lead Capture    Follow Gate &     Comment/DM       Auto-Hide &
 (WA & Email)    Quick Replies     Automation      Default Reply
      │                │                │                │
      └────────────────┴────────────────┴────────────────┘
                               │
                               ▼
              Meta Graph API & Activity Logs / KV Store
```

---

## Struktur Proyek

```text
kirimlink/
├── config/
│   └── automations.ts              # Aturan bawaan (fallback) jika store kosong
├── data/                           # Penyimpanan JSON lokal otomatis (aktif jika Upstash tidak diisi)
├── docs/
│   ├── banner.jpg                  # Gambar header dokumentasi
│   ├── meta-setup.md               # Panduan konfigurasi Meta Developer Dashboard
│   └── deployment.md               # Panduan deploy Vercel, Docker, & Cloudflare Tunnel
├── src/
│   ├── app/
│   │   ├── page.tsx                # Dashboard UI utama (Rules, Leads, Logs, Profile, Accounts)
│   │   ├── r/[code]/route.ts       # Redirect & penghitung klik tautan pendek (Link Tracker)
│   │   └── api/
│   │       ├── webhook/route.ts    # Endpoint webhook Meta (GET verifikasi & POST event)
│   │       ├── leads/route.ts      # Manajemen & export CSV data Leads (Email/WA)
│   │       ├── rules/route.ts      # CRUD aturan automasi dari dashboard
│   │       ├── accounts/route.ts   # Manajemen multi-akun Instagram
│   │       ├── logs/route.ts       # Riwayat aktivitas pengiriman & moderasi
│   │       └── health/route.ts     # Diagnostik status server & validasi environment
│   └── lib/
│       ├── env.ts                  # Sanitasi & validasi environment variables
│       ├── storage/kv.ts           # Adapter hybrid Upstash Redis & JSON lokal (UTF-8)
│       ├── engine/
│       │   ├── leads-store.ts      # Ekstraksi, normalisasi WA/Email, & export CSV
│       │   ├── accounts-store.ts   # Penyimpanan multi-akun & resolusi token
│       │   ├── matcher.ts          # Pencocokan keyword/regex, mediaId, & template
│       │   ├── spintax.ts          # Parser variasi teks acak {a|b|c}
│       │   ├── dedupe.ts           # Cache anti-duplikasi event Meta
│       │   ├── rate-limiter.ts     # Pembatas laju & pacing pengiriman per akun
│       │   └── link-tracker.ts     # Pelacakan klik tautan & webhook eksternal
│       └── meta/
│           ├── client.ts           # Klien HTTP Meta Graph API (DM, Reply, Profile, Menu)
│           ├── signature.ts        # Verifikasi HMAC SHA-256
│           └── types.ts            # Definisi tipe TypeScript webhook Meta
├── .env.example                    # Template variabel lingkungan
├── Dockerfile                      # Konfigurasi container produksi
└── LICENSE                         # Lisensi MIT
```

---

## Panduan Instalasi Pemula (Local Development)

Ikuti 5 langkah berikut secara berurutan untuk menjalankan KirimLink di komputer Anda:

### Langkah 1: Siapkan Prasyarat
1. **Node.js versi 20 atau lebih baru** — Unduh dari [nodejs.org](https://nodejs.org/). Cek di terminal dengan `node -v`.
2. **Akun Instagram Profesional** — Ubah akun IG Anda menjadi akun **Bisnis** atau **Kreator** melalui pengaturan aplikasi Instagram, lalu aktifkan opsi **Izinkan akses ke pesan** (*Privasi → Pesan dan balasan cerita → Kontrol pesan → Alat terhubung*).
3. **Meta Developer App** — Buat aplikasi di [developers.facebook.com](https://developers.facebook.com/) dan tambahkan produk **Instagram** (panduan rinci tersedia di [docs/meta-setup.md](./docs/meta-setup.md)).

### Langkah 2: Unduh & Instal Dependensi
Buka terminal (Command Prompt / PowerShell / Terminal), lalu jalankan:

```bash
git clone [https://github.com/Sendjaa/kirimlink.git](https://github.com/Sendjaa/kirimlink.git)
cd kirimlink
npm install
```

### Langkah 3: Buat File Konfigurasi `.env.local`
Salin file contoh `.env.example` menjadi `.env.local`:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env.local
  ```
- **macOS / Linux / Git Bash:**
  ```bash
  cp .env.example .env.local
  ```

Buka file `.env.local` menggunakan editor teks (misalnya VS Code atau Notepad), lalu isi minimal 3 variabel wajib (`WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_APP_SECRET`, dan `INSTAGRAM_ACCESS_TOKEN`).

### Langkah 4: Jalankan Server Lokal
```bash
npm run dev
```

Setelah server aktif:
- Buka `http://localhost:3000` di browser untuk melihat **Dashboard KirimLink**.
- Buka `http://localhost:3000/api/health` untuk memeriksa status server. Pastikan muncul `"status": "healthy"`.

### Langkah 5: Hubungkan ke Internet dengan Tunnel HTTPS
Meta Webhook membutuhkan alamat `https://` publik agar bisa mengirim notifikasi komentar dan DM ke komputer lokal Anda. Buka terminal baru (biarkan `npm run dev` tetap berjalan), lalu jalankan salah satu tunnel gratis berikut:

- **Opsi A — Cloudflare Tunnel (tanpa akun):**
  ```bash
  npx cloudflared tunnel --url http://localhost:3000
  ```
- **Opsi B — ngrok:**
  ```bash
  ngrok http 3000
  ```

Salin URL HTTPS yang muncul (contoh: `https://nama-acak.trycloudflare.com`), lalu tempelkan ke menu **Webhooks** di Meta Developer Dashboard dengan tambahan `/api/webhook` di belakangnya:
```text
Callback URL : [https://nama-acak.trycloudflare.com/api/webhook](https://nama-acak.trycloudflare.com/api/webhook)
Verify Token : (isi sesuai WEBHOOK_VERIFY_TOKEN di .env.local)
```
Pastikan Anda mencentang (*Subscribe*) field **`comments`**, **`messages`**, dan **`messaging_postbacks`**.

---

## Pengaturan Variabel Lingkungan (`.env.local`)

| Variabel | Wajib | Default | Keterangan |
| :--- | :---: | :---: | :--- |
| `WEBHOOK_VERIFY_TOKEN` | Ya | - | Kata sandi acak buatan Anda sendiri untuk verifikasi *endpoint* webhook di Meta. |
| `INSTAGRAM_APP_SECRET` | Ya | - | **32 karakter** *App Secret* dari menu **Pengaturan Aplikasi → Dasar** di Meta Dashboard. |
| `INSTAGRAM_ACCESS_TOKEN` | Ya* | - | Token akses dengan izin `instagram_manage_comments` dan `instagram_manage_messages` (*opsional jika token sudah ditambahkan lewat dashboard Multi-Akun). |
| `META_GRAPH_VERSION` | Tidak | `v27.0` | Versi Meta Graph API yang digunakan. |
| `NEXT_PUBLIC_APP_URL` | Tidak | Auto | URL publik aplikasi (misalnya `https://kirimlink.domain.com`) untuk tautan *Link Tracker*. |
| `UPSTASH_REDIS_REST_URL` | Tidak | - | URL REST Upstash Redis untuk penyimpanan *serverless* persisten (jika kosong, otomatis memakai folder `data/`). |
| `UPSTASH_REDIS_REST_TOKEN` | Tidak | - | Token autentikasi Upstash Redis. |
| `LEAD_CAPTURE_CONFIRM_TEXT` | Tidak | Bawaan | Template balasan otomatis saat prospek mengirim nomor WA atau email di DM. |
| `EXTERNAL_WEBHOOK_URL` | Tidak | - | URL webhook eksternal (n8n, Zapier, Make, CRM) untuk menerima event `lead_captured` & aktivitas automasi secara *real-time*. |

> **Tips Pemula:** Jangan membungkus nilai token dengan tanda kutip (`"..."`) dan jangan menambahkan kata `Bearer ` di depan token di dalam `.env.local`.

---

## Cara Uji Coba Pertama Kali

1. **Buat Aturan Pertama**: Buka `http://localhost:3000`, klik **Tambah Aturan**, masukkan kata kunci misalnya `link`, lalu isi pesan DM balasan.
2. **Uji Comment-to-DM**: Gunakan akun Instagram lain (yang sudah didaftarkan sebagai *Instagram Tester* jika aplikasi masih dalam *Development Mode*), lalu tulis komentar berisi kata `link` pada salah satu postingan Anda.
3. **Uji Lead Capture (WA / Email)**: Kirim DM ke akun bisnis Anda berisi nomor HP atau email (contoh: `Halo min, ini WA saya 081234567890`). Buka tab **Leads (Email/WA)** di dashboard untuk melihat kontak yang otomatis terekam.

---

## Deployment ke Server Publik

Jika sudah siap dipakai secara permanen tanpa menyalakan laptop terus-menerus:

- **Vercel (Gratis & Paling Praktis)**:
  1. *Push* kode Anda ke repositori GitHub.
  2. Impor proyek ke [Vercel](https://vercel.com/).
  3. Masukkan seluruh variabel `.env.local` ke menu **Settings → Environment Variables**. Disarankan menambahkan **Upstash Redis** agar data dashboard dan leads tetap tersimpan permanen di lingkungan *serverless*.
  4. Ganti **Callback URL** di Meta Webhook menjadi `https://nama-project.vercel.app/api/webhook`.

- **Docker (VPS / Self-Hosted)**:
  ```bash
  docker build -t kirimlink .
  docker run -d --name kirimlink -p 3000:3000 -v $(pwd)/data:/app/data --env-file .env.local kirimlink
  ```

Panduan deployment lebih rinci dapat dibaca di [docs/deployment.md](./docs/deployment.md).

---

## Referensi Endpoint API

| Method | Endpoint | Fungsi |
| :--- | :--- | :--- |
| `GET` | `/api/webhook` | Menangani tantangan verifikasi `hub.challenge` dari Meta Dashboard. |
| `POST` | `/api/webhook` | Menerima *event* komentar, DM, *story mention*, dan *postback* dari Meta. |
| `GET` / `DELETE` | `/api/leads` | Mengambil daftar prospek (`?accountId=...&q=...`), menghapus lead, atau mengunduh CSV (`?format=csv`). |
| `GET` / `POST` | `/api/rules` | Mengambil dan menyimpan aturan automasi dari dashboard. |
| `GET` / `POST` | `/api/accounts` | Mengelola akun Instagram terhubung dan akun aktif. |
| `GET` | `/api/logs` | Mengambil riwayat pengiriman DM, balasan komentar, dan moderasi. |
| `GET` | `/api/health` | Memeriksa status konfigurasi *environment*, tipe token (`EAA`/`IGAA`), dan status penyimpanan. |

---

## Troubleshooting Umum

| Gejala / Error | Penyebab Umum | Solusi |
| :--- | :--- | :--- |
| `401 Invalid signature` | `INSTAGRAM_APP_SECRET` salah atau bukan 32 karakter (misalnya terisi password akun). | Salin ulang **32 karakter** *App Secret* dari menu **Pengaturan Aplikasi → Dasar** di Meta Dashboard. |
| `OAuthException (190)` | Token kedaluwarsa, terbungkus tanda kutip, atau diawali kata `Bearer `. | Tempel token mentah (`EAA...` / `IGAA...`) dalam satu baris tanpa tanda kutip dan perbarui ke *Long-Lived Token* (60 hari). |
| Komentar/DM masuk tapi belum muncul di Dashboard | ID webhook Meta (`entry.id`) berbeda dengan ID akun aktif di dashboard atau file JSON tersimpan dengan BOM. | Pastikan akun sudah dipilih di switcher dashboard; mesin otomatis memetakan `entry.id` ke akun aktif dan menyimpan JSON dalam UTF-8 tanpa BOM. |
| Komentar masuk tapi DM tidak terkirim | Aplikasi masih dalam *Development Mode* atau fitur akses pesan di IG belum aktif. | Daftarkan akun penguji sebagai **Instagram Tester**, terima undangan di pengaturan IG, dan aktifkan **Izinkan akses ke pesan**. |
| Komentar lama tidak memicu DM ulang | Kebijakan Meta Private Reply hanya mengizinkan **1 kali DM** per ID komentar. | Uji menggunakan komentar baru pada postingan. |

---

## Kontribusi & Lisensi

Kontribusi sangat terbuka—silakan baca [CONTRIBUTING.md](./CONTRIBUTING.md) sebelum membuat *Pull Request*. Dirilis di bawah lisensi [MIT](./LICENSE).