# Sistem Gudang & Pesanan

Aplikasi gudang + pesanan Shopee/TikTok (satu file `public/index.html`), memakai Firebase (login Google + Firestore) dan di-host di Vercel.

## Isi
- `public/index.html` — program (sama dengan versi di Claude).
- `public/config.js` — konfigurasi Firebase proyek Anda (bukan rahasia).
- `public/fb.js` — penghubung ke Firebase, dibuat dari `src/fb-shim.js` dengan `npm run build`.
- `public/vendor/` — pembaca PDF (pdf.js 6.2.108).
- `firestore.rules` — siapa yang boleh membaca/mengubah data.

## Menambah staf
Login sebagai pemilik, lalu buka **Pengaturan & Alias → Akses Akun**. Daftarnya disimpan di Firestore `config/users`: `emails` (boleh menyimpan) dan `stok` (bagian dari `emails` yang dibatasi ke halaman stok).
