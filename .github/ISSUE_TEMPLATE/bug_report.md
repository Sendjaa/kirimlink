---
name: Laporan Bug (Bug Report)
about: Laporkan kendala, error, atau perilaku tidak sesuai pada KirimLink
title: "[BUG] "
labels: bug
assignees: ''
---

## Deskripsi Masalah
Jelaskan secara singkat dan jelas apa yang terjadi serta bagian mana yang bermasalah (misalnya: *Comment-to-DM*, *Lead Capture WA/Email*, *Dashboard UI*, *Webhook Signature*, atau *Multi-Akun*).

---

## Langkah Reproduksi (Steps to Reproduce)
Tuliskan langkah-langkah untuk memicu bug ini:
1. Buka halaman / jalankan endpoint `...`
2. Kirim komentar / DM dengan teks `...`
3. Lihat tab / log `...`
4. Error atau perilaku tidak sesuai muncul

---

## Perilaku yang Diharapkan (Expected Behavior)
Jelaskan apa yang seharusnya terjadi (misalnya: *DM terkirim otomatis dalam 2 detik dan data WhatsApp tercatat di tab Leads*).

---

## Perilaku yang Terjadi (Actual Behavior)
Jelaskan apa yang benar-benar terjadi (misalnya: *Webhook membalas 200 OK tetapi DM tidak terkirim dan muncul kode error `OAuthException (190)` di Activity Logs*).

---

## Informasi Lingkungan (Environment)
Lengkapi informasi berikut untuk mempermudah penelusuran:
- **Versi Node.js:** (cek dengan `node -v`, contoh: `v20.11.0`)
- **Sistem Operasi:** (contoh: Windows 11 / Ubuntu 22.04 / macOS)
- **Mode Deployment:** (Local + Cloudflare Tunnel / Local + ngrok / Vercel / Docker)
- **Penyimpanan Data:** (JSON Lokal folder `data/` / Upstash Redis)
- **Tipe Token Meta:** (`IGAA...` Instagram Login / `EAA...` Facebook Unified Login — *jangan tempelkan isi token lengkap*)

---

## Output Diagnostik (`/api/health`) & Log Error
Tempelkan hasil dari `http://localhost:3000/api/health` atau pesan error di terminal / tab **Activity Logs** *(pastikan semua token rahasia sudah disensor)*:

```json
// Tempelkan output /api/health atau log error di sini
```

---

## Tangkapan Layar (Opsional)
Jika masalah terjadi pada tampilan Dashboard UI atau pesan DM di Instagram, lampirkan tangkapan layar (*screenshot*) di sini.

---

## Checklist Awal Sebelum Melapor
- [ ] Saya sudah memeriksa `/api/health` dan memastikan variabel wajib (`WEBHOOK_VERIFY_TOKEN`, `INSTAGRAM_APP_SECRET`, `INSTAGRAM_ACCESS_TOKEN`) tidak kosong.
- [ ] Tidak ada token rahasia (`IGAA...` / `EAA...`) atau `INSTAGRAM_APP_SECRET` yang tertulis di laporan ini.
- [ ] Saya sudah menguji menggunakan komentar atau DM baru (bukan komentar lama yang sudah pernah diproses).