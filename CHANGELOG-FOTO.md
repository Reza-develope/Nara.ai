# Pembaruan: riwayat chat, baca foto lebih tahan banting, dan dokumen pintar

## Riwayat chat
- Chat tersimpan otomatis di perangkat (localStorage), tetap ada setelah aplikasi ditutup.
- Ikon garis tiga (kiri atas): daftar riwayat, pindah chat, hapus satu chat (ketuk dua kali), hapus semua. Ikon + : chat baru.
- Tiap chat membawa pesan, konteks topik terakhir ("yang kedua?"), dan hasil baca foto/dokumen, jadi bisa ditanya lagi setelah aplikasi dibuka ulang.
- Maksimal 60 chat dan 400 pesan per chat. Kalau penyimpanan penuh, chat paling lama dibuang otomatis dan Nara memberi tahu.

## Baca foto Sumber Daya (kenapa Emas bisa gagal, dan perbaikannya)
- Pada tes dengan screenshot yang sama, OCR dan parser lama membaca baris Emas dengan benar, jadi masalahnya kemungkinan salah baca OCR di HP (nama "Emas" terbaca aneh, atau menempel ke angka), bukan karena angka tanpa "K". Parser lama sangat bergantung pada nama baris.
- Sekarang: nama baris toleran salah baca (Ernas, Fmas, Emas51.000), huruf yang mirip angka dibetulkan (O→0, l→1, S→5), "13.8 M" terpisah spasi dan koma desimal didukung.
- Cadangan berdasarkan urutan baris (Food, Kayu, Stone, Emas) bila namanya gagal terbaca, hanya jika jumlah baris pas. Kalau tidak pas, ditulis "tidak terbaca" dan tidak ditebak.
- Beberapa percobaan OCR otomatis (invert, hitam-putih Otsu, mode lain, mode angka saja) hanya jika hasil belum lengkap dan valid ("dari item" tidak boleh lebih besar dari "total").
- Gambar kecil diperbesar sampai lebar ~3000 px; dalam uji, screenshot yang diperkecil separuh naik dari 3/4 ke 4/4 baris terbaca.
- Perintah koreksi manual: `koreksi foto 1 emas item 51000 total 700700`.
- Pertanyaan baru: "berapa food di foto 2", "foto mana yang emasnya terbanyak", "rata-rata kayu", "persentase rss", "selisih dari item", "bandingkan foto".

## Dokumen
- Format: CSV, TSV, Excel (.xlsx), Word (.docx), JSON, TXT, MD, juga di dalam ZIP. Foto yang bukan tabel sumber daya dibaca sebagai teks (OCR).
- Setelah dikirim, Nara menyusun laporan: tabel (baris, kolom, total, rata-rata, terendah, tertinggi, sel kosong, baris kembar, nilai ganjil) atau teks (jumlah kata, kata kunci, ringkasan, angka yang disebut).
- Bisa ditanya: total, rata-rata, median, tertinggi/terendah, "3 terbesar", per kelompok ("total jumlah per kota"), saringan ("rata-rata gaji divisi IT", "harga di atas 18000"), jumlah baris, daftar kolom, isi teks ("kapan rilis dijadwalkan?"), "ringkas dokumen".
- Dengan beberapa dokumen, Nara memilih dokumen dari nama file, nama kolom, dan isinya.

## Batas
- PDF, .xls/.doc lama, dan ZIP berpassword belum bisa dibaca.
- Pembaca foto masih perlu internet (Tesseract.js dari CDN) saat pertama dipakai.
- Hasil foto sudah dibulatkan oleh game, jadi jumlahnya perkiraan.
- Pertanyaan dijawab dengan aturan dan hitungan dari isi file, bukan model bahasa, jadi kalimat bebas yang sangat berbeda dari pola di atas bisa belum dipahami.

## Tes
`node tests/uji-nara.js` dan `node tests/uji-berkas.js` (contoh file ada di `tests/contoh/`).
