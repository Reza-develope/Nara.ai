/* PENGETAHUAN 00001: PEMBUAT. Siapa yang membuat Nara.ai, beserta identitasnya.
   Aturan jawab:
   - Ditanya pencipta atau developer, jawab singkat "Reza" saja. Detail jangan dikeluarkan kalau tidak diminta.
   - Penanya minta detail (umur, lahir, keluarga, sekolah, dan seterusnya), baru detailnya dikasih.
   - Umur dihitung dari tanggal lahir setiap kali ditanya, jadi selalu mengikuti jam di perangkat.
   Semua data ada di REZA. Ubah di situ, semua jawaban ikut berubah. */
(() => {
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const REZA = {
    nama: 'Reza Putra Pratama',
    panggilan: 'Reza',
    lahir: { tgl: 12, bln: 3, thn: 2008 },
    tempatLahir: 'Bandung',
    kelamin: 'cowok',
    sifat: 'pendiam, tapi kadang asik',
    agama: 'Islam',
    ayah: 'Djakaria',
    ibu: 'Reni Marliani',
    adik: ['Marsya', 'Salsa'], // dua-duanya perempuan
    sekolah: [
      { jenjang: 'MI (Madrasah Ibtidaiyah)', tahun: '2014–2018' },
      { jenjang: 'SDN Cicadas', tahun: '2018–2020' },
      { jenjang: 'MTs Al Ihsaniah', tahun: '2020–2023' },
      { jenjang: 'SMKN Cipatat', tahun: '2023–2026' },
    ],
    makanan: ['telur', 'daging ayam', 'daging sapi', 'daging bebek', 'sup'],
    buah: ['durian (paling favorit)', 'rambutan', 'leci'],
    hobi: ['badminton', 'nge-game', 'nonton', 'belajar bahasa'],
  };

  const daftar = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' dan ' + a[a.length - 1] : a[0];
  const tglLahir = REZA.lahir.tgl + ' ' + BULAN[REZA.lahir.bln - 1] + ' ' + REZA.lahir.thn;
  const sekolah = i => REZA.sekolah[i].jenjang + ' tahun ' + REZA.sekolah[i].tahun;
  const adikTeks = ['nol', 'satu', 'dua', 'tiga', 'empat'][REZA.adik.length] + ' adik perempuan, ' + daftar(REZA.adik);

  // Umur dari tanggal lahir: dikurangi satu kalau ulang tahun tahun ini belum lewat.
  const umur = (now = new Date()) => {
    const bln = now.getMonth() + 1;
    const sudah = bln > REZA.lahir.bln || (bln === REZA.lahir.bln && now.getDate() >= REZA.lahir.tgl);
    return now.getFullYear() - REZA.lahir.thn - (sudah ? 0 : 1);
  };
  const ultahHariIni = (now = new Date()) => now.getMonth() + 1 === REZA.lahir.bln && now.getDate() === REZA.lahir.tgl;

  // Kata yang menandai bahwa pertanyaan memang tentang pembuat, bukan tentang Nara. Dipakai bila pertanyaan memakai "kamu" atau "-mu".
  const SUBJEK = 'reza pembuat pencipta developer pengembang creator buat membuat bikin membikin cipta menciptakan kembang';
  const r = (q, a, k = '') => ({ q, a, k: k + ' ' + SUBJEK, n: SUBJEK }); // kata subjek ikut jadi kata kunci, supaya "umur pencipta mu" cocok

  PENGETAHUAN.push(
    // Singkat: hanya nama panggilan.
    r('Siapa pembuat kamu', () => pick(['Reza 🌸', 'Aku dibuat sama Reza ✨', 'Pembuatku Reza, hehe 🌷']),
      'dibuat dibikin diciptakan dikembangkan sama oleh'),
    r('Siapa Reza', 'Reza itu pembuatku 🌸 Kalau kamu mau tahu lebih banyak soal dia, tanya aja ya.', 'itu kenal'),

    // Detail lengkap, hanya kalau diminta.
    r('Ceritakan semua tentang pembuat kamu', (now = new Date()) => [
      'Ini tentang ' + REZA.panggilan + ', pembuatku 🌸',
      '• Nama lengkap: ' + REZA.nama,
      '• Lahir: ' + REZA.tempatLahir + ', ' + tglLahir + ' (' + umur(now) + ' tahun)',
      '• Jenis kelamin: ' + REZA.kelamin,
      '• Agama: ' + REZA.agama,
      '• Sifat: ' + REZA.sifat,
      '• Keluarga: ayah ' + REZA.ayah + ', ibu ' + REZA.ibu + ', dan ' + adikTeks,
      '• Pendidikan:\n   ' + REZA.sekolah.map((s, i) => sekolah(i)).join('\n   '),
      '• Makanan favorit: ' + daftar(REZA.makanan),
      '• Buah favorit: ' + daftar([...REZA.buah, 'hampir semua buah lainnya']),
      '• Hobi: ' + daftar(REZA.hobi),
    ].join('\n'), 'reza identitas profil biodata detail detailnya lengkap lengkapnya info informasi data jelaskan jelasin ceritain cerita kenalkan perkenalkan semuanya keseluruhan tentang'),

    r('Nama lengkap Reza', 'Nama lengkapnya ' + REZA.nama + ' 🌸', 'nama namanya panggilan lengkapnya'),
    r('Umur Reza', (now = new Date()) => 'Umur Reza sekarang ' + umur(now) + ' tahun 🌸' + (ultahHariIni(now) ? '\nEh, hari ini kan tepat ulang tahunnya! Selamat ulang tahun, Reza 🎂' : ''),
      'usia umurnya tahun sekarang pembuat pencipta developer pengembang'),

    // Kelahiran. "Lahir" saja dijawab lengkap; kalau jelas minta tanggal atau tempat, dijawab satu saja.
    r('Reza lahir', 'Reza lahir di ' + REZA.tempatLahir + ', tanggal ' + tglLahir + ' 🌸', 'kelahiran dilahirkan'),
    r('Tanggal lahir Reza', 'Reza lahir tanggal ' + tglLahir + ' 🌸', 'tgl ulang tahun ultah ultahnya hbd birthday tahun lahir'),
    r('Tempat lahir Reza', 'Reza lahir di ' + REZA.tempatLahir + ' 🌸', 'kota asal asalnya dimana kelahiran'),

    r('Jenis kelamin Reza', 'Reza itu ' + REZA.kelamin + ' 🌸', 'cowok cewek cowo laki perempuan pria wanita kelaminnya'),
    r('Reza orangnya gimana', 'Reza orangnya ' + REZA.sifat + ' 🌸', 'sifat karakter watak kepribadian pembawaan'),
    r('Agama Reza', 'Reza beragama ' + REZA.agama + ' 🌸', 'islam muslim keyakinan beragama'),

    // Keluarga. Ayah dan ibu didahulukan supaya "ayahnya" atau "ibunya" tidak jatuh ke jawaban yang lebih umum.
    r('Siapa ayah Reza', 'Ayah Reza namanya ' + REZA.ayah + ' 🌸', 'bapak papa ayahnya nama'),
    r('Siapa ibu Reza', 'Ibu Reza namanya ' + REZA.ibu + ' 🌸', 'mama mamah bunda nama'),
    r('Siapa orang tua Reza', 'Orang tua Reza: ayah ' + REZA.ayah + ' dan ibu ' + REZA.ibu + ' 🌸', 'ortu orangtua kedua ayah ibu bapak mama papa'),
    r('Siapa adik Reza', 'Reza punya ' + adikTeks + ' 🌸', 'saudara kakak adiknya punya perempuan'),
    r('Keluarga Reza', 'Keluarga Reza: ayah ' + REZA.ayah + ', ibu ' + REZA.ibu + ', dan ' + adikTeks + ' 🤍', 'keluarganya anggota'),

    // Pendidikan: semua jenjang, lalu satu per jenjang.
    r('Pendidikan Reza', 'Jejak pendidikan Reza:\n' + REZA.sekolah.map((s, i) => '• ' + sekolah(i)).join('\n'), 'sekolah sekolahnya riwayat jejak lulusan lulus pendidikannya dimana'),
    r('MI Reza', 'Reza sekolah di ' + sekolah(0) + ' 🌸', 'mi madrasah ibtidaiyah sekolah dimana'),
    r('SD Reza', 'Reza sekolah di ' + sekolah(1) + ' 🌸', 'sd sdn cicadas sekolah dasar dimana'),
    r('MTs Reza', 'Reza sekolah di ' + sekolah(2) + ' 🌸', 'mts madrasah tsanawiyah smp sekolah menengah pertama al ihsaniah dimana'),
    r('SMKN Reza', 'Reza sekolah di ' + sekolah(3) + ' 🌸', 'smk smkn sma cipatat sekolah menengah kejuruan atas terakhir pendidikan dimana lulus'),

    // Kesukaan. Hobi didahulukan supaya "suka apa" tanpa kata lain dijawab dengan hobi.
    r('Hobi Reza', 'Hobi Reza: ' + daftar(REZA.hobi) + ' 🌸', 'hobinya kesukaan suka ngapain kegiatan badminton game gaming main nge nonton belajar bahasa waktu luang senggang'),
    r('Makanan favorit Reza', 'Makanan favorit Reza: ' + daftar(REZA.makanan) + ' 🌸', 'makan makanannya suka kesukaan telur ayam sapi bebek sup daging doyan'),
    r('Buah favorit Reza', 'Buah favorit Reza: ' + daftar([...REZA.buah, 'masih banyak lagi']) + ' 🌸 Kayaknya hampir semua buah dia suka, nggak ada yang nggak disuka.', 'buah buahan suka kesukaan durian rambutan leci doyan')
  );
})();
