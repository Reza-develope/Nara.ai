# Pembaruan 2.5.0: lebih pintar mengobrol dan mengerjakan instruksi

- Modul baru `js/pelaksana.js`: instruksi yang bisa dikerjakan kini benar-benar dikerjakan (jelaskan, daftar N butir, batas kalimat, satu paragraf atau poin, ringkas/urutkan/hitung/rapikan teks yang diberikan), bukan hanya diringkas maknanya.
- Tindak lanjut bekerja pada jawaban sebelumnya: "singkat aja", "jadikan poin-poin", "lanjutkan", "contoh lainnya", "ulangi", "kok gitu?".
- Obrolan: apa kabar, lagi ngapain, tawa, lelucon, fakta menarik, pilihan A atau B, pujian, pertanyaan kemampuan, pertanyaan reflektif, pernyataan biasa.
- Bahasa gaul dan salah ketik dirapikan sebelum menyerah; "belum tahu" tidak lagi dipakai untuk pesan yang bukan pertanyaan.
- Frasa harian bahasa Jepang (terjemah dan arti); memori nama menerima "namaku ...".
- Tetap jujur: tanpa materi atau bahan, Nara mengakui dan menawarkan bantuan lain, tidak menebak.
- Tes baru: `node tests/uji-pelaksana.js` (15 uji). Seluruh tes lama tetap lulus.

# Pembaruan 1.1.0: baca foto dan ZIP lebih cepat

- Mesin OCR dibuat sekali, dipakai ulang, dan dipanaskan saat tombol + diketuk.
- Beberapa foto dibaca paralel (maks 3 mesin).
- Foto landscape dipotong ke area tabel dulu; layar penuh hanya jadi cadangan.
- Gambar didekode sekali untuk semua percobaan; prapengolahan lewat tabel piksel (tanpa filter kanvas).
- Foto yang sama langsung diambil dari cache (maks 40 foto, hanya angka).
- ZIP: isi diurai paralel, file tak terpakai tidak diurai.
- Dokumen dan foto dibaca bersamaan; laporan menampilkan lama proses.
- Tes baru: `node tests/uji-berkas.js` bagian 7.
