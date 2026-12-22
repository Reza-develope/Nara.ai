# Laporan latihan dan pengembangan Nara.ai

**Pembaruan terbaru:** 20 Desember 2026  
**Versi proyek:** 2.4.0  
**Bank pengetahuan setelah integrasi:** 1.991 judul tanya-jawab unik  
**Materi obrolan baru:** 19 modul, 6 lampiran, 50 entri tanya-jawab, dan satu lapisan respons percakapan  
**Status:** seluruh tes otomatis lulus

## 1. Integrasi materi jago mengobrol

Materi `Materi Jago Mengobrol Nara.md` diintegrasikan sebagai dasar fitur percakapan. Salinan utuh materi disimpan di `materi/Materi Jago Mengobrol Nara.md` agar tetap tersedia di dalam proyek.

### Isi yang diintegrasikan

| Bagian | Fokus penerapan |
|---|---|
| Modul 1–4 | Relevansi, maksud pesan, petunjuk emosi, mendengarkan aktif, rujukan, dan konteks chat. |
| Modul 5–9 | Panjang balasan, ritme, pertanyaan, persona, pembuka/penutup, small talk, dan balasan pendek. |
| Modul 10–14 | Empati, curhat, kabar baik, humor, pendapat, koreksi, dan identitas Nara. |
| Modul 15–19 | Tes pengguna, topik populer, situasi sulit, batasan, salah paham, dan obrolan panjang. |
| Lampiran 1–4 | Bank frasa, kamus gaya bahasa, dialog contoh, dan pola kesalahan. |
| Lampiran 5–6 | Rubrik enam aspek, bank soal, checklist, serta rencana latihan 14 hari. |

### Cara penerapan ke aplikasi

- `js/obrolan.js` menjadi lapisan respons untuk chat aktif. Ia memeriksa maksud, emosi, detail spesifik, dan konteks sebelum memutuskan apakah sebuah pesan merupakan obrolan atau harus diteruskan ke mesin pengetahuan.
- `pengetahuan/00026-jago-mengobrol.js` menambahkan 50 pertanyaan dan jawaban tentang prinsip komunikasi dari materi.
- `index.html` mendaftarkan modul pengetahuan dan mesin obrolan.
- `js/brain.js` meneruskan pesan ke lapisan obrolan setelah perintah khusus, hitungan, dan konteks pengetahuan diperiksa.
- `js/nalar.js` mengenali hasil percakapan sebagai jalur langsung sehingga Nara 2.0 tidak menimpanya dengan jawaban pencarian topik.
- `js/kepribadian.js` menyelaraskan beberapa respons dasar dan menu bantuan.
- `tests/uji-obrolan.js` menguji alur percakapan, callback, emosi, batasan, topik populer, small talk, serta pemisahan dari pertanyaan faktual.
- `package.json` diperbarui ke versi 2.4.0 dan menambahkan tes obrolan serta folder sumber materi pada build.

### Perilaku yang sekarang diuji

Nara menanggapi keluhan dengan empati sebelum solusi, mengambil detail spesifik, menghubungkan pesan baru dengan informasi dalam chat aktif, menjaga balasan singkat untuk pesan pendek, merayakan kabar baik, menerima koreksi, mengakhiri obrolan tanpa menahan pengguna, dan tetap jujur bahwa ia adalah AI. Pertanyaan faktual dan perhitungan tetap melewati jalur pengetahuan atau hitungan.

Untuk situasi keselamatan, aturan yang ditambahkan memprioritaskan dukungan dan bantuan manusia tepercaya tanpa memuat petunjuk yang dapat memperburuk bahaya. Batas relasi juga menjaga Nara agar tidak berpura-pura menjadi pasangan romantis.

## 2. Hasil pengujian

Perintah yang dijalankan:

```bash
npm test
```

Hasil seluruh kelompok pengujian:

- Bank pengetahuan: **1.991 judul unik** dapat dicari; variasi bahasa, konteks, matematika, logika nilai, dan memori tetap lulus.
- Nara 2.0: **17 uji** lulus.
- Pemahaman instruksi: **74 uji** lulus.
- Pembacaan foto dan dokumen: seluruh uji berkas lulus.
- Hitungan lanjutan: **17 kasus** lulus.
- Keterampilan mengobrol: **20 uji** lulus.

Pemeriksaan sintaks JavaScript juga dilakukan. Hasil ini menguji logika dan integrasi kode, bukan audit keamanan profesional atau jaminan bahwa setiap ungkapan bahasa bebas akan ditangani sempurna.

## 3. Batas kemampuan

Nara tetap merupakan chatbot berbasis aturan dan pencarian bank pengetahuan, bukan LLM yang bobot modelnya dilatih ulang. Materi diintegrasikan secara eksplisit ke basis pengetahuan dan jalur respons. Lapisan obrolan memakai aturan bahasa yang ditulis, sehingga konteks yang sangat ambigu, sarkasme yang tidak jelas, atau variasi bahasa yang belum dikenali masih dapat memerlukan klarifikasi.

---

## Riwayat latihan sebelumnya

**Tanggal:** 17 Desember 2026  
**Bank saat paket diterima:** 1.496 entri tanya-jawab  
**Materi baru pada sesi ini:** 83 entri unik  
**Jumlah akhir:** **1.579 entri tanya-jawab unik**  
**Status:** tes otomatis dan pemeriksaan sintaks JavaScript lulus

## 1. Ringkasan

Paket awal sudah memuat Nara.ai sebagai chatbot berbasis aturan dan bank pengetahuan. Pada sesi ini, Nara diperluas dengan dua bidang khusus: **keamanan siber dan privasi digital** serta **literasi keuangan pribadi**. Menu bantuan juga diperbarui agar bidang baru dapat terlihat oleh pengguna.

Jumlah materi bertambah dari 1.496 menjadi 1.579 entri tanya-jawab unik. Beberapa pertanyaan yang sudah tersedia pada bank lama tidak diduplikasi; materi baru difokuskan pada konsep yang belum memiliki pertanyaan tersendiri.

## 2. Latihan baru yang diterima Nara

### A. Keamanan siber dan privasi digital — 41 entri

Materi mencakup:

- Dasar keamanan informasi: keamanan siber, aset digital, kerahasiaan, integritas, ketersediaan, serta minimisasi data.
- Perlindungan akun: kata sandi kuat, passphrase, password manager, autentikasi dua faktor, passkey, dan kunci keamanan fisik.
- Penipuan digital: phishing, spear phishing, smishing, vishing, rekayasa sosial, spoofing, tautan mencurigakan, QR phishing, dan dukungan teknis palsu.
- Perlindungan koneksi dan data: HTTPS/TLS, enkripsi, enkripsi end-to-end, Wi-Fi publik, VPN, izin aplikasi, dan cookie browser.
- Perlindungan perangkat: pembaruan, patch keamanan, malware, ransomware, spyware, adware, antivirus, firewall, dan ekstensi browser.
- Pemulihan dan privasi: pencadangan 3-2-1, kebocoran data, pencurian identitas, SIM swapping, pemulihan akun, jejak digital, doxxing, penguncian layar, dan penghapusan data perangkat.

Penjelasan juga menyebut batas perlindungan teknologi. Contohnya, HTTPS tidak otomatis membuktikan sebuah situs tepercaya dan VPN tidak membuat seluruh aktivitas internet aman.

### B. Literasi keuangan pribadi — 42 entri

Materi mencakup:

- Perencanaan uang: pendapatan dan pengeluaran, anggaran, kebutuhan dan keinginan, arus kas, pencatatan pengeluaran, tabungan, dana darurat, serta tujuan keuangan.
- Konsep ekonomi sehari-hari: inflasi, daya beli, bunga, bunga majemuk, pokok pinjaman, dan biaya peluang.
- Utang dan cicilan: biaya pinjaman total, utang produktif/konsumtif, pinjaman beragunan/tanpa agunan, pembayaran minimum kartu kredit, rasio utang terhadap pendapatan, riwayat kredit, biaya keterlambatan, BNPL/paylater, dan tanda penipuan pinjaman.
- Perlindungan dan investasi: asuransi, premi, deductible/risiko sendiri, pengumpulan risiko, investasi, spekulasi, hubungan risiko dan imbal hasil, diversifikasi, jangka waktu, dan likuiditas.
- Kondisi keuangan: aset, kewajiban, kekayaan bersih, pendapatan kotor/bersih, pajak secara umum, bukti transaksi, dompet digital, perlindungan PIN/OTP, rekening pribadi dan usaha, serta pembukuan sederhana.

Materi ini bersifat pengantar dan edukasi umum. Nara tidak diberi instruksi untuk merekomendasikan produk investasi atau membuat keputusan keuangan personal. Peraturan pajak, produk, dan ketentuan layanan yang dapat berubah tetap perlu diperiksa melalui sumber resmi terbaru.

## 3. Perubahan berkas

| Berkas | Perubahan |
|---|---|
| `pengetahuan/00020-keamanan-siber-dan-privasi.js` | Modul baru dengan 41 entri keamanan siber dan privasi. |
| `pengetahuan/00021-literasi-keuangan-pribadi.js` | Modul baru dengan 42 entri literasi keuangan pribadi. |
| `index.html` | Mendaftarkan kedua modul agar dimuat aplikasi. |
| `js/kepribadian.js` | Memperbarui menu bantuan dengan bidang baru. |
| `tests/uji-nara.js` | Menambahkan tes variasi pertanyaan untuk kedua bidang baru. |
| `LAPORAN-LATIHAN.md` | Memperbarui laporan sesi dan batas kemampuan. |

Berkas inti pencarian pengetahuan, mesin percakapan, kalkulasi, dialog, dan memori lokal dipertahankan.

## 4. Hasil pengujian

Perintah pengujian:

```bash
node tests/uji-nara.js
```

Hasil:

```text
LULUS: 1579 pertanyaan bank, variasi bahasa, konteks percakapan, matematika, logika nilai, dan kontrol memori.
Statistik: 1579 entri pengetahuan.
```

Pemeriksaan sintaks dilakukan untuk seluruh berkas JavaScript menggunakan `node --check`; semuanya lulus.

Tes otomatis memeriksa bahwa:

- Seluruh 1.579 judul pertanyaan pada bank dapat ditemukan.
- Tidak ada judul pertanyaan tanya-jawab yang duplikat.
- Pertanyaan variasi untuk materi lama dan baru menghasilkan jawaban dari bank pengetahuan.
- Pengujian konteks percakapan, hitungan matematika, logika nilai bernama, memori, dan catatan pertanyaan belum terjawab tetap lulus.

Pengujian ini memeriksa logika, pemuatan modul, dan pencarian materi. Ini bukan audit keamanan profesional atau pengujian visual menyeluruh di setiap browser/perangkat.

## 5. Contoh pertanyaan untuk mencoba Nara

1. `Apa itu phishing dan bagaimana mengenalinya?`
2. `Apa perbedaan HTTPS dan situs yang tepercaya?`
3. `Apa aturan pencadangan 3 2 1?`
4. `Mengapa PIN dan OTP tidak boleh dibagikan?`
5. `Bagaimana membuat anggaran pribadi?`
6. `Apa perbedaan kebutuhan dan keinginan?`
7. `Mengapa perlu membandingkan biaya pinjaman total?`
8. `Apa hubungan risiko dan imbal hasil?`

## 6. Batas kemampuan Nara

- Nara adalah chatbot berbasis aturan dan pencarian bank pengetahuan, bukan model neural network/LLM yang bobotnya di-fine-tune.
- Penambahan materi dilakukan secara eksplisit melalui pertanyaan dan jawaban yang ditulis serta diuji.
- Mesin pencarian memakai pencocokan kata dan skor kemiripan. Nara belum memiliki pemahaman bahasa bebas seperti model generatif; pertanyaan yang terlalu jauh rumusannya dapat belum ditemukan.
- Nara tidak melakukan pencarian internet langsung. Informasi yang berubah, termasuk aturan, biaya, dan produk, perlu diverifikasi dari sumber resmi terbaru.
- Memori dan konteks disimpan pada `localStorage` browser/perangkat, bukan server pusat.
- Tes otomatis tidak menjamin setiap jawaban benar untuk semua rumusan atau menggantikan pemeriksaan ahli untuk keputusan penting.

## 7. Kesimpulan

Pada sesi ini Nara menerima **83 entri baru** dalam dua bidang: keamanan siber/privasi digital (41) dan literasi keuangan pribadi (42). Bank pengetahuan meningkat menjadi **1.579 entri unik**. Seluruh tes otomatis dan pemeriksaan sintaks JavaScript lulus. Ini adalah perluasan pengetahuan chatbot berbasis aturan, bukan pelatihan ulang bobot model AI.
