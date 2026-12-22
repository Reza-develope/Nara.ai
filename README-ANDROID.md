# Nara.ai — Build APK melalui GitHub Actions

Proyek ini membungkus aplikasi web Nara.ai menjadi aplikasi Android menggunakan Capacitor. APK dibuat otomatis oleh GitHub Actions; proses build membutuhkan Android SDK yang disediakan runner GitHub.

## Cara build

1. Ekstrak ZIP ini.
2. Buat repository baru di GitHub.
3. Upload **isi folder `nara-ai`** (bukan folder luarnya) ke repository.
4. Pastikan branch utama bernama `main` atau `master`.
5. Buka tab **Actions** di repository GitHub.
6. Pilih workflow **Build APK Android**, lalu tekan **Run workflow**. Workflow juga berjalan otomatis setiap ada push.
7. Setelah selesai, buka hasil run workflow dan unduh artifact **Nara-ai-debug-apk**.
8. Ekstrak artifact ZIP; file `app-debug.apk` adalah APK untuk dipasang di Android.

## Catatan

- Ini menghasilkan **debug APK** untuk pengujian/pemasangan langsung, bukan APK rilis bertanda tangan untuk Play Store.
- Untuk rilis Play Store diperlukan signing keystore dan konfigurasi secret GitHub.
- Fitur pembaca foto yang menggunakan Tesseract.js dari CDN tetap memerlukan koneksi internet.
- Proyek Android dibuat saat workflow berjalan, sehingga folder `android/` tidak perlu di-commit.
