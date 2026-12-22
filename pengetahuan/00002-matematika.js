/* PENGETAHUAN 00002: MATEMATIKA. Penjelasan konsep dan tips belajar.
   Bentuknya sama seperti umum.js. Tambah entri baru di bawah ini.
   Hitungan angka (misalnya 15% dari 200 atau 2 pangkat 10) dikerjakan di js/brain.js. */
PENGETAHUAN.push(
  { q: 'Apa itu pecahan', a: 'Pecahan menyatakan bagian dari keseluruhan. Pada 3/4, angka 3 disebut pembilang dan 4 disebut penyebut. Artinya tiga dari empat bagian yang sama besar.', k: 'pembilang penyebut bagian keseluruhan' },
  { q: 'Cara menyederhanakan pecahan', a: 'Bagi pembilang dan penyebut dengan FPB-nya. Contohnya 8/12, FPB-nya 4, jadi hasilnya 2/3.', k: 'menyederhanakan sederhana bentuk paling sederhana' },
  { q: 'Cara mengubah pecahan jadi desimal', a: 'Bagi pembilang dengan penyebutnya. Contohnya 1/4 sama dengan 0,25.', k: 'desimal ubah pecahan koma' },
  { q: 'Cara menghitung persen', a: 'Persen berarti per seratus. Untuk mencari 15% dari 200, kalikan 15/100 dengan 200, hasilnya 30. Kamu bisa langsung ketik 15% dari 200.', k: 'persentase persen dari per seratus' },
  { q: 'Apa itu bilangan prima', a: 'Bilangan prima hanya punya dua faktor, yaitu 1 dan dirinya sendiri. Contohnya 2, 3, 5, 7, dan 11. Angka 1 bukan bilangan prima.', k: 'prima faktor' },
  { q: 'Apa itu FPB dan KPK', a: 'FPB adalah bilangan terbesar yang membagi dua angka tanpa sisa. KPK adalah kelipatan terkecil yang dimiliki dua angka. Untuk 12 dan 18, FPB-nya 6 dan KPK-nya 36.', k: 'fpb kpk faktor persekutuan terbesar kelipatan persekutuan terkecil' },
  { q: 'Urutan operasi hitung', a: 'Kerjakan kurung dulu, lalu pangkat, lalu kali dan bagi dari kiri ke kanan, terakhir tambah dan kurang. Contohnya 2 + 3 × 4 hasilnya 14, bukan 20.', k: 'operasi hitung urutan kurung kali bagi tambah kurang' },
  { q: 'Apa itu aljabar', a: 'Aljabar memakai huruf sebagai angka yang belum diketahui, disebut variabel. Pada 2x + 5 = 13, x adalah variabel yang nilainya perlu dicari.', k: 'variabel huruf angka belum diketahui' },
  { q: 'Cara menyelesaikan persamaan linear', a: 'Pindahkan angka tanpa huruf ke ruas lain dengan operasi kebalikannya, lalu bagi dengan angka di depan huruf. Contoh 2x + 5 = 13: 2x = 8, jadi x = 4.', k: 'persamaan linear selesaikan variabel x' },
  { q: 'Apa itu teorema Pythagoras', a: 'Pada segitiga siku-siku, kuadrat sisi miring sama dengan jumlah kuadrat dua sisi lainnya: c² = a² + b². Jika a = 3 dan b = 4, maka c = 5.', k: 'pythagoras siku-siku sisi miring hipotenusa' },
  { q: 'Rumus luas dan keliling lingkaran', a: 'Luas = π × r × r dan keliling = 2 × π × r, dengan π sekitar 3,14. Untuk jari-jari 7 cm, luasnya sekitar 153,86 cm² dan kelilingnya sekitar 43,96 cm.', k: 'lingkaran luas keliling jari-jari phi' },
  { q: 'Rumus luas segitiga dan persegi panjang', a: 'Luas segitiga = setengah × alas × tinggi. Luas persegi panjang = panjang × lebar. Luas persegi = sisi × sisi.', k: 'luas segitiga persegi alas tinggi panjang lebar' },
  { q: 'Rumus volume kubus dan balok', a: 'Volume kubus = sisi × sisi × sisi. Volume balok = panjang × lebar × tinggi.', k: 'volume kubus balok' },
  { q: 'Cara menghitung rata-rata', a: 'Jumlahkan semua nilai, lalu bagi dengan banyaknya nilai. Contoh nilai 80, 90, dan 70: (80 + 90 + 70) dibagi 3 hasilnya 80.', k: 'mean nilai jumlah banyak data statistika' },
  { q: 'Apa itu median dan modus', a: 'Median adalah nilai tengah setelah data diurutkan. Modus adalah nilai yang paling sering muncul.', k: 'statistika data nilai tengah sering muncul' },
  { q: 'Apa itu peluang', a: 'Peluang adalah banyak kejadian yang diharapkan dibagi banyak kemungkinan seluruhnya. Peluang muncul angka genap pada dadu adalah 3/6, sama dengan 1/2.', k: 'kemungkinan dadu probabilitas' },
  { q: 'Aturan tanda bilangan negatif', a: 'Minus kali minus hasilnya plus, dan minus kali plus hasilnya minus. Contoh (-3) × (-2) = 6 dan (-3) × 2 = -6.', k: 'negatif minus tanda kali' },
  { q: 'Apa itu faktorial', a: 'Faktorial n! adalah hasil kali semua bilangan bulat dari 1 sampai n. Contohnya 5! = 5 × 4 × 3 × 2 × 1 = 120.', k: 'faktorial kali bilangan bulat' },
  { q: 'Tips belajar matematika', a: 'Pahami konsepnya dulu, jangan cuma hafal rumus. Latihan sedikit tapi rutin lebih baik daripada belajar semalaman. Tulis langkahnya supaya kalau salah, kamu tahu letaknya.', k: 'tips cara belajar latihan' },
  { q: 'Tips hitung cepat', a: 'Bulatkan angka dulu untuk memperkirakan. Contohnya 49 × 21 kira-kira 50 × 20, sekitar 1000. Lalu cek hasil akhirnya dengan perkiraan itu.', k: 'hitung cepat trik mental perkiraan' },
  { q: 'Tips menghafal rumus', a: 'Pahami asal rumusnya, lalu tulis ulang setiap hari sampai lancar. Gambar atau contoh angka biasanya lebih mudah diingat daripada hafalan kata demi kata.', k: 'menghafal rumus ingat' },
  { q: 'Tips mengerjakan soal ujian', a: 'Baca soal sampai selesai dan tulis yang diketahui serta yang ditanya. Kerjakan soal yang mudah dulu, lalu periksa ulang jawabanmu.', k: 'ujian soal tips mengerjakan' },
  { q: 'Tips supaya tidak salah hitung', a: 'Periksa tanda minus, tanda koma, dan satuan di setiap langkah. Satu kesalahan kecil di awal bisa membuat seluruh jawaban salah.', k: 'salah hitung teliti tanda minus' }
);
