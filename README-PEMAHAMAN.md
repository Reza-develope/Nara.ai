# Pemahaman, pengetahuan, dan keterampilan mengobrol Nara

Nara berjalan sebagai chatbot lokal berbasis aturan dan bank pengetahuan. Paket ini bukan model neural network/LLM yang bobotnya dilatih ulang. Materi baru dimasukkan sebagai entri yang dapat dicari dan aturan pemrosesan yang dijalankan ketika pesan masuk.

## Lapisan pemahaman

Nara memetakan tujuan, tindakan, objek/topik, cakupan, sumber, rujukan percakapan, urutan, batasan, syarat, prioritas, format, serta bagian yang belum tersedia. Konteks tugas bertahan selama chat aktif sehingga pengguna dapat menambah syarat atau mengoreksi bagian tanpa mengulang instruksi dari awal.

## Keterampilan mengobrol

`js/obrolan.js` menerapkan materi 19 modul dan 6 lampiran yang tersimpan di `materi/Materi Jago Mengobrol Nara.md`.

Lapisan ini:

- membedakan percakapan ringan, curhat, berbagi kabar, permintaan pendapat, koreksi, dan pertanyaan faktual;
- membaca makna literal, maksud, petunjuk emosi, serta konteks chat aktif;
- menanggapi detail spesifik sebelum memberi saran;
- menjaga kesinambungan dan memakai callback terbatas dari riwayat chat yang sama;
- menyesuaikan panjang, nada, dan jumlah pertanyaan;
- merespons humor, kabar baik, balasan pendek, dan pamit secara proporsional;
- tetap jujur tentang identitas dan batas kemampuan Nara;
- mempertahankan respons keselamatan dan batas relasi yang sehat.

Pertanyaan faktual tetap diteruskan ke bank pengetahuan. Lapisan obrolan tidak dimaksudkan untuk menggantikan pencarian pengetahuan, hitungan, pemrosesan berkas, atau pembacaan instruksi.

## Pelaksana (2.5.0)

`js/pelaksana.js` berjalan sebelum dan sesudah alur dasar `Nalar`. Sebelum: tindak lanjut atas jawaban sebelumnya, operasi pada teks yang diberikan, frasa Jepang harian, dan obrolan ringan. Sesudah: instruksi yang tadinya hanya dipetakan kini dikerjakan dari bank pengetahuan (dengan batas kalimat, bentuk paragraf atau poin, jumlah butir, dan contoh yang jujur), serta pesan "belum tahu" dicoba ulang setelah bahasa gaul dan salah ketik dirapikan. Pekerjaan yang butuh bahan yang tidak ada (rencana, laporan, dokumen yang belum dikirim) tetap dipetakan dan diminta bahannya, tidak dikarang.

## Pencarian pengetahuan

Pencarian menggunakan kecocokan istilah dan kemiripan pertanyaan. Frekuensi istilah serta bobot IDF digunakan sebagai pemecah seri sehingga istilah khusus lebih informatif daripada kata umum. Jawaban faktual berasal dari entri yang tersedia; jika tidak ada kecocokan memadai, Nara seharusnya mengakui keterbatasan.

Bank yang diuji pada paket ini memuat **1.991 judul tanya-jawab unik**, termasuk 50 entri baru tentang keterampilan mengobrol. Materi mencakup logika, statistika, ekonomi, bahasa, perangkat lunak, AI, psikologi, keamanan digital, literasi keuangan, serta komunikasi percakapan.

## Batas kemampuan

- Mesin ini bukan LLM dan tidak memiliki pemahaman generatif universal.
- Lapisan obrolan menggunakan aturan dan petunjuk bahasa yang ditulis secara eksplisit. Ungkapan yang tidak dikenali masih dapat memerlukan klarifikasi.
- Pemetaan emosi adalah dugaan dari teks, bukan pembacaan pikiran. Pengguna tetap menjadi sumber terbaik untuk mengoreksi perasaan atau maksudnya.
- Konteks percakapan hanya berasal dari chat aktif di perangkat. Nara tidak boleh mengaku mengingat chat yang tidak tersedia.
- Memori berada di perangkat melalui `localStorage`, bukan server pusat.
- Nara tidak melakukan pencarian internet langsung. Informasi yang berubah tetap perlu diverifikasi dari sumber resmi terbaru.

## Pengujian dan build

Jalankan `npm test` untuk menguji bank pengetahuan, penalaran bertingkat, pembacaan instruksi, kesinambungan konteks, jalur dokumen/berkas, hitungan, dan keterampilan mengobrol.

Jalankan `npm run build` untuk menyalin aplikasi beserta bank pengetahuan dan materi sumber ke folder `www/` sebagai bahan sinkronisasi Capacitor.
