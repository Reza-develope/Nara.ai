# Pembaruan 1.2.0: puluhan foto, ZIP besar, lebih cepat

- ZIP dibuka lewat irisan (tanpa memuat seluruh file ke memori); foto yang disimpan tanpa kompresi tidak disalin; file sampah (._*, .DS_Store, Thumbs.db, __MACOSX) dibuang; urutan nama alami (foto2 sebelum foto10); ZIP rusak atau ZIP64 memberi pesan jelas, file lain tetap dibaca.
- Foto landscape dibaca dari baris tabel saja (sekitar 45% lebih cepat), lalu potongan lebar, lalu seluruh layar bila perlu.
- Resep percobaan yang berhasil diingat per ukuran layar (juga setelah aplikasi ditutup): foto berikutnya langsung ke percobaan yang tepat.
- Sampai 4 mesin OCR paralel, dibuat bertahap; dekode foto berikutnya berjalan selagi mesin membaca foto sebelumnya; keluaran OCR hanya teks.
- Cache hasil foto naik dari 40 ke 400 foto. Sidik jari foto dihitung paralel.
- Kemajuan menampilkan perkiraan sisa waktu. ZIP ringkas satu baris. Banyak foto bermasalah dirangkum.
- Laporan lebih dari 8 foto: jumlah, analisa (rata-rata, terbanyak, tersedikit, jumlah terbaca valid), lalu satu baris per foto. Angka kembar persis ditandai.
- Tanya jawab baru: "berapa foto", "5 foto emas terbanyak", "foto yang emasnya di atas 50K", "ada duplikat", "ada foto bermasalah", "hapus foto 3, 5". Kata dengan akhiran -nya (emasnya, foodnya) kini dikenali.
- Tes: `npm test` (termasuk 60 foto dalam satu ZIP).
