# Nara 2.4.0 (versi 2.4.0)

- Mengintegrasikan materi “Jago Mengobrol untuk Nara.ai” yang berisi 19 modul dan 6 lampiran. Materi asli ikut disimpan pada `materi/`.
- Menambahkan `js/obrolan.js` sebagai lapisan percakapan untuk membaca maksud, emosi, detail spesifik, balasan pendek, callback, humor, kabar baik, koreksi, dan penutupan obrolan.
- Menambahkan 50 entri konsep komunikasi pada `pengetahuan/00026-jago-mengobrol.js`; total bank yang diuji menjadi 1.991 judul unik.
- Menghubungkan lapisan obrolan ke Brain/Nalar tanpa menggantikan pertanyaan faktual, hitungan, instruksi, dan jalur dokumen.
- Menambahkan respons batas keselamatan dan batas relasi AI yang sesuai, serta memperbarui beberapa ungkapan persona.
- Menambah `tests/uji-obrolan.js` (20 uji) dan menyertakannya dalam `npm test`.
- Memperbarui `README-PEMAHAMAN.md`, laporan latihan, dan proses build agar folder `materi/` ikut disalin.
- Catatan kemampuan: ini adalah integrasi aturan dan materi untuk chatbot lokal, bukan fine-tuning bobot model neural/LLM. Variasi bahasa yang belum dikenali masih dapat memerlukan klarifikasi.

# Nara 2.3.1 (versi 2.3.1)

- Menambah `js/hitung.js`: persen (15% dari 200, 100 dikurangi 20% = 80), pangkat (2^10, 2 pangkat 8, 5 kuadrat), akar (akar 144, √81), angka ribuan Indonesia (15.000 + 5.000), dan `x` sebagai kali (3 x 4).
- Menyelesaikan persamaan linear satu variabel dengan langkah singkat (2x + 3 = 11 → x = 4), termasuk variabel di kedua sisi dan kurung.
- Kalimat yang bukan hitungan, pembagian dengan nol, dan nilai bernama tetap ditangani jalur lama.
- Memperbaiki hitungan dasar: angka yang dipisah spasi (2 3 + 1) tidak lagi digabung menjadi 24.
- Menambah `tests/uji-hitung.js` (ikut di `npm test`).

# Nara 2.3 (versi 2.3.0)

- Menggabungkan instruksi lanjutan dengan peta tugas sebelumnya, termasuk jawaban klarifikasi singkat, penambahan syarat, perubahan format/durasi/jumlah, dan penggantian topik.
- Mempertahankan konteks penting tanpa mencampurkan pertanyaan fakta baru dengan tugas lama; perintah `lupakan konteks` juga menghapus peta tugas aktif.
- Mendeteksi sejumlah konflik umum dalam batas jumlah, unsur yang wajib disertakan versus dilarang, penggunaan sumber eksternal, serta tuntutan ringkas versus mendalam. Nara meminta arahan pengganti sebelum meneruskan konflik yang dikenali.
- Memetakan relasi tujuan, sebab, kondisi, kontras, prioritas, dan urutan/waktu agar ketergantungan instruksi tidak hilang saat diringkas.
- Menambahkan bobot IDF sebagai pemecah seri pencarian untuk membedakan istilah khas dari kata umum tanpa mengubah ambang dasar kecocokan.
- Menambah uji regresi untuk revisi bertahap, penggantian durasi, pergantian topik, konflik, dan konteks lintas giliran.
- Catatan kemampuan tetap: Nara adalah mesin lokal berbasis aturan dan bank pengetahuan, bukan LLM; konflik yang tidak dikenali dan pengetahuan yang belum ada tetap membutuhkan klarifikasi atau penambahan materi.

# Nara 2.2 (versi 2.2.0)

- Memperluas bank pengetahuan menjadi 1.941 pertanyaan unik, termasuk logika argumen, metode penelitian, statistika, ekonomi mikro dan makro, politik, bahasa, perangkat lunak, AI, dan transfer belajar.
- Menambahkan penjelasan yang membedakan konsep berdekatan, contoh penerapan, batas kesimpulan, dan kondisi ketika suatu konsep tidak berlaku.
- Memperbaiki pembacaan tindakan majemuk, bentuk negatif, pengingat positif, urutan langkah, jumlah, kriteria perbandingan, sumber, serta format yang ditolak.
- Mengurangi salah baca kata benda sebagai kata kerja, mengenali teks sumber setelah titik dua, dan meminta konteks penting sebelum memilih produk atau opsi.
- Menambah uji regresi pada variasi instruksi dan parafrasa topik, termasuk perbandingan konsep yang memakai verba, penggabungan beberapa padanan kata, rujukan yang belum jelas, bahan sumber yang belum disertakan, dan preferensi gaya jawaban.
- Catatan kemampuan tetap: Nara menggunakan mesin lokal berbasis aturan dan bank pengetahuan; ini bukan LLM dan tidak menghasilkan pengetahuan universal di luar bahan yang tersedia.

# Nara 2.1 (versi 2.1.0)

- Menambahkan pembaca instruksi (`js/pemahaman.js`) untuk mengenali tujuan, objek, beberapa tindakan berurutan, cakupan, sumber, kriteria, format, audiens, durasi, frekuensi, dan larangan.
- Memisahkan instruksi kerja dari pertanyaan fakta, meminta rincian saat objek penting belum tersedia, serta menyimpan instruksi terakhir dan preferensi kerja lokal.
- Memperbaiki pencarian bentuk kata dan variasi pertanyaan agar frasa bantuan atau kata kerja umum tidak mengganggu pencarian konsep.
- Memperluas materi penalaran lintas topik dan penerapan lintas bidang; bank pengetahuan memiliki 1.822 entri tanya-jawab yang diuji langsung.
- Menambahkan rangkaian uji instruksi kompleks, pembacaan batasan, sumber, kriteria, dan parafrasa topik.
- Catatan kemampuan: Nara tetap merupakan sistem lokal berbasis aturan dan bank pengetahuan, bukan model generatif umum. Jawaban di luar materi tersimpan perlu ditambahkan sebagai materi atau ditangani oleh integrasi model terpisah.

# Nara 2.0 (versi 2.0.0)

- Dua pilihan di kiri atas: Nara 1.0 (tetap seperti sebelumnya) dan Nara 2.0. Pilihan diingat.
- Nara 2.0 punya tiga tingkat berpikir (js/nalar.js):
  - Tanpa usaha: langsung jawab, tanpa jeda dan tanpa jejak.
  - Sedang: memahami jenis pertanyaan, memperbaiki salah ketik, mencoba kata searti, membandingkan dua hal, memeriksa kata kunci yang belum terjawab.
  - Mendalam: semua langkah Sedang, ditambah memecah pertanyaan majemuk (termasuk beda baris), "apa bedanya dengan..." yang merujuk ke subjek sebelumnya, pengujian ulang dengan pencarian kedua, dan penilaian keyakinan.
- Jawaban Nara 2.0 menampilkan tingkat dan keyakinan. Proses berpikir muncul langkah demi langkah dan bisa dilewati.
- Nara tetap tidak mengarang: bagian yang tidak ada materinya diakui dan dicatat.
- Kolom ketik kini banyak baris dan tumbuh otomatis. Enter di HP = baris baru (kirim lewat tombol panah); di komputer Enter = kirim, Shift+Enter = baris baru; Ctrl+Enter selalu kirim. Bisa ditukar lewat tulisan kecil di bawah kolom ketik. Aman untuk papan ketik Jepang (IME).
- Tampilan lebih lapang dan nyaman: header dengan menu versi, kotak ketik membulat, contoh pertanyaan di layar awal, mode gelap diperbaiki.
- Tes baru: `node tests/uji-nalar.js` (ikut di `npm test`).
