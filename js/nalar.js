/* NALAR: mesin berpikir Nara 2.0. Tiga tingkat, dipilih per pesan:
     0 Tanpa usaha : langsung jawab lewat otak Nara 1.0. Tidak ada jejak, tidak ada jeda.
     1 Sedang      : pahami jenis pertanyaan, perbaiki salah ketik, coba sinonim, periksa kelengkapan.
     2 Mendalam    : semua langkah Sedang, ditambah memecah pertanyaan majemuk, membandingkan dua hal,
                     menguji ulang, memeriksa kata kunci yang belum terjawab, dan menilai keyakinan.
   Semua isi jawaban berasal dari bank pengetahuan di folder pengetahuan/. Kalau belum ada, bilang belum tahu.
   Hasil: { jawab, via, jejak: [teks langkah], level, yakin: 0..1 atau null, ms }. */
const Nalar = (() => {
  // ---- Konfigurasi terpusat ----
  const CFG = {
    MAKS_VARIAN: 48,       // total variasi yang ditelusuri
    MAKS_VARIAN_COBA: 32,  // variasi yang benar-benar dicoba ke Pengetahuan.cari
    SKOR_MIN_PERKIRAAN: 0.4,
    SKOR_MIN_BANDING_PAS: 0.7,
    SELISIH_KLARIFIKASI: 0.05,
    SELISIH_BAIK: 0.2,
    MAKS_KATA_KHAS: 5,
    MAKS_KATA_SAMA: 4,
    AMBANG_YAKIN: { tinggi: 0.8, sedang: 0.6 },
    YAKIN_MIN: 0.05,
    YAKIN_MAKS: 0.99,
  };

  const TINGKAT = [
    { id: 0, nama: 'Tanpa usaha', ringkas: 'Langsung jawab' },
    { id: 1, nama: 'Sedang', ringkas: 'Pahami dan periksa' },
    { id: 2, nama: 'Mendalam', ringkas: 'Pecah, bandingkan, uji ulang' }
  ];

  // ---- Helper keselamatan modul opsional ----
  const ada = (mod, fn) => typeof mod !== 'undefined' && mod && typeof mod[fn] === 'function';
  const panggil = (mod, fn, ...args) => {
    try { if (ada(mod, fn)) return mod[fn](...args); } catch (e) { /* modul belum siap: abaikan */ }
    return undefined;
  };
  const ucap = (k, d) => panggil(Kepribadian, 'ucap', k, d) || d || '';
  const fokusDialog = () => panggil(Dialog, 'getFokus') || null;
  const setFokus = (q, a, v) => panggil(Dialog, 'setFokus', q, a, v);
  const catatBelum = q => panggil(Brain, 'catatBelum', q);
  const otak = (s, opsi) => {
    try {
      const r = Brain.berpikir(s, opsi);
      return r && typeof r === 'object' ? r : { jawab: ucap('belumTahu', 'Aku belum tahu 🌷'), via: 'belum tahu', jejak: [] };
    } catch (e) {
      return { jawab: ucap('belumTahu', 'Aku belum tahu 🌷'), via: 'belum tahu', jejak: ['Brain gagal: ' + (e && e.message ? e.message : String(e))] };
    }
  };

  // Pasangan kata yang boleh saling menggantikan saat pencarian pertama gagal.
  const SINONIM = [
    ['pembuat', 'pencipta'], ['penemu', 'pencipta'], ['pembuat', 'pengembang'], ['harga', 'biaya'], ['murah', 'hemat'],
    ['hp', 'ponsel'], ['ponsel', 'telepon'], ['kecerdasan buatan', 'ai'], ['ai', 'artificial intelligence'], ['aman', 'keamanan'],
    ['belajar', 'pembelajaran'], ['sandi', 'password'], ['kata sandi', 'password'], ['uang', 'keuangan'], ['menabung', 'tabungan'],
    ['proklamasi', 'kemerdekaan'], ['presiden', 'kepala negara'], ['pengertian', 'definisi'], ['definisi', 'arti'],
    ['manfaat', 'kegunaan'], ['kegunaan', 'fungsi'], ['kelebihan', 'keunggulan'], ['kekurangan', 'kelemahan'],
    ['masalah', 'persoalan'], ['ide', 'gagasan'], ['tujuan', 'sasaran'], ['website', 'situs web'], ['situs', 'website'],
    ['web', 'website'], ['coding', 'pemrograman'], ['ngoding', 'pemrograman'], ['program', 'pemrograman'],
    ['statistik', 'statistika'], ['kerja', 'pekerjaan'], ['bisnis', 'usaha'], ['stres', 'tekanan'], ['emosi', 'perasaan'],
    ['peretas', 'hacker'], ['penipuan', 'scam'], ['phishing', 'penipuan'], ['privasi', 'kerahasiaan'], ['rumus', 'persamaan'],
    ['sejarah', 'riwayat'], ['negara', 'bangsa'], ['hewan', 'binatang'], ['binatang', 'hewan'], ['tumbuhan', 'tanaman'],
    ['investasi', 'penanaman modal'], ['inflasi', 'kenaikan harga'], ['kuis', 'ujian'], ['ujian', 'tes'],
    ['berpikir sistem', 'systems thinking'], ['umpan balik', 'feedback loop'], ['efek jaringan', 'network effect'],
    ['biaya peluang', 'opportunity cost'], ['latihan mengingat', 'retrieval practice'], ['pengulangan berjarak', 'spaced repetition'],
    ['kesadaran belajar', 'metakognisi'], ['sebab akibat', 'kausalitas'], ['hubungan sebab akibat', 'kausalitas'],
    ['umpan balik negatif', 'balancing feedback loop'], ['negative feedback', 'balancing feedback loop'],
    ['umpan balik positif', 'reinforcing feedback loop'], ['positive feedback', 'reinforcing feedback loop'],
    ['kebocoran data', 'data leakage'], ['dugaan', 'hipotesis'],
    ['keabsahan', 'validitas'], ['konsistensi pengukuran', 'reliabilitas'], ['bias penyintas', 'survivorship bias'],
    ['daya uji', 'statistical power'], ['kekuatan statistik', 'statistical power'], ['nilai p', 'p value'], ['p-value', 'p value'],
    ['faktor pembaur', 'variabel perancu'], ['sebab perancu', 'variabel perancu'], ['variabel pembaur', 'variabel perancu'],
    ['regresi ke rata-rata', 'regresi menuju rata-rata'], ['nilai ekstrem', 'hasil ekstrem'],
    ['bunga berbunga', 'bunga majemuk'], ['bunga majemuk', 'compound interest'], ['nilai waktu uang', 'time value of money'],
    ['arus kas', 'cash flow'], ['laba bersih', 'profit'], ['imbalan hasil', 'yield obligasi'], ['imbal hasil', 'yield obligasi'],
    ['akses pengguna', 'otorisasi'], ['hak akses', 'authorization'], ['pemeriksaan identitas', 'authentication'],
    ['hubungan makna', 'semantik'], ['maksud tersirat', 'implikatur percakapan'], ['makna tersurat', 'makna tersurat dan tersirat'],
    ['pola pengulangan belajar', 'spaced repetition'], ['pengingatan aktif', 'retrieval practice'], ['latihan mengingat aktif', 'retrieval practice'],
    ['susunan kalimat', 'sintaksis'], ['konteks ujaran', 'pragmatik'], ['arti kata', 'semantik'], ['arti dan konteks ujaran', 'semantik dan pragmatik']
  ];

  // Pre-kompilasi regex sinonim supaya tidak dibuat ulang tiap panggilan.
  const SINONIM_POLA = (() => {
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return SINONIM.flatMap(([a, b]) => [
      { re: new RegExp('(^|\\s)' + esc(a) + '(?=\\s|$)', 'i'), ganti: b },
      { re: new RegExp('(^|\\s)' + esc(b) + '(?=\\s|$)', 'i'), ganti: a }
    ]);
  })();

  // Pesan yang urusannya perintah, ingatan, atau hitungan: dilayani otak Nara 1.0 apa adanya di semua tingkat.
  const LANGSUNG = new Set(['perintah', 'memori', 'hitung', 'logika', 'kosong', 'konteks percakapan', 'konteks + pengetahuan', 'berkas', 'foto', 'error', 'obrolan']);
  const KATA_TANYA = '(?:apa|bagaimana|gimana|mengapa|kenapa|siapa|kapan|di mana|dimana|berapa|jelaskan|sebutkan|bisakah|apakah)';
  const RE_AWAL_TANYA = new RegExp('^' + KATA_TANYA + '\\b', 'i');
  const RE_PECAH_SERTA = new RegExp('\\s+(?:serta|sekaligus|dan juga)\\s+(?=' + KATA_TANYA + '\\b)', 'i');
  const RE_PECAH_DAN = new RegExp('\\s+dan\\s+(?=' + KATA_TANYA + '\\b)', 'i');
  const RE_PECAH_TITIK = new RegExp('(?:\\.|,)\\s+(?=' + KATA_TANYA + '\\b)', 'i');
  const RE_BEDA = /\b(beda|bedanya|perbedaan|bandingkan|membandingkan|dibandingkan|dibanding|versus|vs|lebih baik mana)\b/;
  const RE_ALASAN = /\b(kenapa|mengapa|alasan|sebab)\b/;
  const RE_CARA = /\b(bagaimana|cara|langkah|tahap|tahapan)\b/;
  const RE_JELAS_AWAL = /^(?:jelaskan|jelasin|terangkan|uraikan|paparkan)\b/;
  const RE_DEFINISI = /\b(apa itu|pengertian|definisi|arti|maksud)\b/;
  const RE_DAFTAR = /\b(sebutkan|daftar|contoh|macam|jenis|apa saja)\b/;
  const RE_SIAPA = /\b(siapa)\b/;
  const RE_KAPAN = /\b(kapan|tahun berapa)\b/;
  const RE_DIMANA = /\b(di mana)\b/;
  const RE_BERAPA = /\b(berapa)\b/;
  const RE_APA = /\b(apa|arti|pengertian|definisi|maksud)\b/;

  const rapi = t => String(t || '').trim().replace(/\s+/g, ' ');
  const huruf1 = t => t.charAt(0).toUpperCase() + t.slice(1);
  const persen = x => Math.round(x * 100) + '%';
  const sebutJawab = c => {
    try {
      if (c.jenis === 'tanya') return typeof c.a === 'function' ? c.a() : c.a;
      return c.a + (c.s ? '\n\nSumber: ' + c.s : '');
    } catch (e) {
      return 'Maaf, aku belum bisa menampilkan jawaban ini sekarang 🌷';
    }
  };
  const buang = j => (Array.isArray(j) ? j : []).filter(t => !/^(Pesan|Kata kunci): /.test(t) && !/^Dicari di \d+ entri/.test(t));

  function niat(n) {
    if (RE_BEDA.test(n)) return { id: 'banding', nama: 'membandingkan dua hal' };
    if (RE_ALASAN.test(n)) return { id: 'alasan', nama: 'mencari alasan' };
    if (RE_CARA.test(n)) return { id: 'cara', nama: 'menanyakan cara atau proses' };
    if (RE_JELAS_AWAL.test(n) || RE_DEFINISI.test(n)) return { id: 'definisi', nama: 'meminta penjelasan atau pengertian' };
    if (RE_DAFTAR.test(n)) return { id: 'daftar', nama: 'meminta daftar atau contoh' };
    if (RE_SIAPA.test(n)) return { id: 'tokoh', nama: 'menanyakan orang' };
    if (RE_KAPAN.test(n)) return { id: 'waktu', nama: 'menanyakan waktu' };
    if (RE_DIMANA.test(n)) return { id: 'tempat', nama: 'menanyakan tempat' };
    if (RE_BERAPA.test(n)) return { id: 'angka', nama: 'menanyakan jumlah' };
    if (RE_APA.test(n)) return { id: 'definisi', nama: 'menanyakan pengertian' };
    return { id: 'umum', nama: 'pertanyaan umum' };
  }

  // Variasi kalimat: gabungkan beberapa padanan sekaligus. Dibatasi supaya tidak meledak kombinatorial.
  function varian(s) {
    const awal = Pengetahuan.norm(s);
    const terlihat = new Set([awal]);
    const antre = [awal];
    while (antre.length && terlihat.size < CFG.MAKS_VARIAN) {
      const kini = antre.shift();
      for (const { re, ganti } of SINONIM_POLA) {
        if (!re.test(kini)) continue;
        const hasil = kini.replace(re, (_, awalan) => awalan + ganti);
        if (!terlihat.has(hasil)) {
          terlihat.add(hasil);
          antre.push(hasil);
          if (terlihat.size >= CFG.MAKS_VARIAN) break;
        }
      }
    }
    return [...terlihat].slice(1, CFG.MAKS_VARIAN_COBA + 1);
  }

  // Pecah pertanyaan majemuk: "Apa itu X dan apa bedanya dengan Y?" menjadi dua.
  function pecah(s) {
    const gabung = [];
    for (const b of String(s).split(/\n+/).map(rapi).filter(Boolean)) {
      if (gabung.length && !(RE_AWAL_TANYA.test(b) || /\?\s*$/.test(b))) gabung[gabung.length - 1] += ' ' + b;
      else gabung.push(b);
    }
    const mentah = gabung
      .flatMap(g => g.split(/\s*(?:[?;]+)\s*/))
      .flatMap(p => p.split(RE_PECAH_SERTA))
      .flatMap(p => p.split(RE_PECAH_DAN))
      .flatMap(p => p.split(RE_PECAH_TITIK))
      .map(rapi);
    // Dedup + buang yang terlalu pendek
    const keluar = [], terlihat = new Set();
    for (const p of mentah) {
      if (!p || !Pengetahuan.tokens(p).length) continue;
      if (terlihat.has(p)) continue;
      terlihat.add(p);
      keluar.push(p);
    }
    return keluar;
  }

  // "apa bedanya dengan Y" berdiri sendiri merujuk ke subjek pertanyaan sebelumnya.
  function sambung(sebelum, kini) {
    const m = rapi(kini).replace(/[?!.]+$/, '').match(/^(?:apa\s+)?(?:bedanya|perbedaannya|bedanya apa|perbedaannya apa)\s+(?:dengan|dari|sama|dibanding(?:kan)?(?: dengan)?)\s+(.+)$/i);
    if (!m || !sebelum) return kini;
    const subjek = rapi(sebelum).replace(/[?!.]+$/, '').match(/^(?:apa itu|apa yang dimaksud(?: dengan)?|apa arti|apa|siapa|jelaskan|sebutkan|bagaimana|apakah)\s+(.+)$/i);
    return subjek ? 'perbedaan ' + subjek[1] + ' dan ' + m[1] : kini;
  }

  // Cari dua hal yang dibandingkan dari kalimat.
  function duaHal(s) {
    const t = rapi(s).replace(/[?!.]+$/, '').replace(/[,;]\s*(?:jangan|tanpa|gunakan|pakai|utamakan|prioritaskan)[\s\S]*$/i, '').trim();
    const pola = [
      /^(?:tolong\s+)?(?:bandingkan|membandingkan|komparasikan)\s+(.+?)\s+(?:dan|dengan|serta|vs\.?|versus)\s+(.+)$/i,
      /(?:beda|bedanya|perbedaan|persamaan)\s+(?:antara\s+)?(.+?)\s+(?:dan|dengan|sama|dari|ke|dibanding(?:kan)?(?: dengan)?)\s+(.+)$/i,
      /^(.+?)\s+(?:vs\.?|versus|dibanding(?:kan)?(?: dengan)?)\s+(.+)$/i,
      /(?:lebih baik|mana yang lebih\s+\w+)\s+(.+?)\s+atau\s+(.+)$/i,
      /^(.+?)\s+atau\s+(.+?)\s+(?:lebih|mana).*$/i
    ];
    for (const p of pola) {
      const m = t.match(p);
      if (m) {
        const buat = x => rapi(x.replace(/^(apa itu|apa|itu|yang)\s+/i, '').replace(/\s+(ya|dong|sih|deh)$/i, ''));
        const a = buat(m[1]), b = buat(m[2]);
        if (a && b && a.toLowerCase() !== b.toLowerCase()) return [a, b];
      }
    }
    return null;
  }

  // Seberapa yakin: skor kecocokan - kata penting tak tercakup + bonus/pinalti dari uji ulang.
  function yakinDari(c, setuju, selisih) {
    let y = c.skor;
    if (c.cocok >= 3) y += 0.05;
    if (selisih >= CFG.SELISIH_BAIK) y += 0.05;
    if (setuju === true) y += 0.08;
    if (setuju === false) y -= 0.12;
    const penting = (c.tidakCakup || []).filter(t => t.length >= 4);
    y -= Math.min(0.3, penting.length * 0.12);
    return Math.max(CFG.YAKIN_MIN, Math.min(CFG.YAKIN_MAKS, y));
  }
  const label = y => y >= CFG.AMBANG_YAKIN.tinggi ? 'yakin' : y >= CFG.AMBANG_YAKIN.sedang ? 'cukup yakin' : 'kurang yakin';

    // Cari satu jawaban untuk satu potong pertanyaan.
  // Kembalikan { jawab, via, c, yakin, langkah, cakup } atau { kosong: true, langkah }.
  function selesaikan(potong, dalam) {
    const langkah = [];
    const kebijakan = panggil(Pemahaman, 'semuaPreferensi') || {};
    let teks = panggil(Pemahaman, 'queryInti', potong) || potong;
    const dasar = otak(teks, { tanpaCatatan: true });
    if (LANGSUNG.has(dasar.via) || dasar.via === 'aturan') {
      return { jawab: dasar.jawab, via: dasar.via, yakin: null, langkah: buang(dasar.jejak), langsung: true };
    }
    let strict = (Pengetahuan.cari(teks) || {}).hit;
    let c = null, cara = '';
    if (strict) cara = 'cocok langsung';

    // Salah ketik
    if (!strict && ada(Pengetahuan, 'koreksi')) {
      const k = Pengetahuan.koreksi(teks);
      if (k && k.ubah && k.ubah.length) {
        const h = (Pengetahuan.cari(k.teks) || {}).hit;
        if (h) {
          teks = k.teks; strict = h; cara = 'setelah memperbaiki ketikan';
          langkah.push('Memperbaiki ketikan: ' + k.ubah.map(([a, b]) => '"' + a + '" menjadi "' + b + '"').join(', ') + '.');
        }
      }
    }
    // Sinonim
    if (!strict) {
      for (const v of varian(teks)) {
        const h = (Pengetahuan.cari(v) || {}).hit;
        if (h) { teks = v; strict = h; cara = 'lewat kata yang searti'; langkah.push('Mencoba kata yang searti: "' + v + '".'); break; }
      }
    }
    const calon = Pengetahuan.peringkat(teks, 4, 0.3);
    if (strict) {
      c = calon.find(x => x.jenis === strict.jenis && (x.q || x.a) === (strict.q || strict.a)) || { ...strict, cocok: strict.skor * 3, total: 3, tidakCakup: [], mirip: strict.skor };
      c.skor = Math.max(c.skor, strict.skor);
    } else {
      const perkiraan = calon.find(x => x.skor >= CFG.SKOR_MIN_PERKIRAAN && (x.cocok >= 2 || x.total === 1));
      if (perkiraan && kebijakan.tanpa_tebakan) {
        langkah.push('Preferensi tersimpan melarang tebakan; kecocokan yang ada belum cukup untuk dijadikan jawaban.');
      } else if (perkiraan) {
        c = perkiraan; cara = 'perkiraan terdekat';
        langkah.push('Belum ada yang cocok penuh. Entri terdekat: "' + (c.q || 'potongan dokumen') + '" (skor ' + c.skor.toFixed(2) + ').');
      }
    }
    if (!c) return { kosong: true, langkah, teks };

    const lain = calon.filter(x => (x.q || x.a) !== (c.q || c.a));
    const selisih = lain.length ? c.skor - lain[0].skor : 1;
    if (!strict && kebijakan.klarifikasi && lain.length && selisih <= CFG.SELISIH_KLARIFIKASI && c.skor >= CFG.SKOR_MIN_PERKIRAAN && lain[0].skor >= CFG.SKOR_MIN_PERKIRAAN) {
      langkah.push('Dua kemungkinan memiliki kecocokan hampir sama; preferensi klarifikasi aktif, jadi aku tidak memilih secara acak.');
      return { kosong: true, langkah, klarifikasi: [c.q || 'materi pertama', lain[0].q || 'materi kedua'] };
    }
    let setuju = null;
    if (dalam || kebijakan.verifikasi || kebijakan.kualitas) {
      const inti = Pengetahuan.tokens(teks).join(' ');
      const kedua = Pengetahuan.peringkat(inti, 1, 0.3)[0];
      if (kedua) {
        setuju = (kedua.q || kedua.a) === (c.q || c.a);
        langkah.push(setuju
          ? 'Menguji ulang dengan kata kunci inti: hasilnya sama, jadi konsisten.'
          : 'Menguji ulang dengan kata kunci inti: hasilnya berbeda ("' + (kedua.q || 'potongan dokumen') + '"), jadi aku pilih yang skornya lebih tinggi.');
        if (!setuju && kedua.skor > c.skor + CFG.SELISIH_KLARIFIKASI && kedua.cocok >= c.cocok) {
          langkah.push('Pencarian kedua lebih kuat, jadi jawabannya diganti.');
          c = kedua; setuju = null;
        }
      }
    }
    const yakin = yakinDari(c, setuju, selisih);
    const tak = (c.tidakCakup || []).filter(t => t.length >= 4);
    if (tak.length) langkah.push('Kata kunci yang belum tercakup di materi: ' + tak.join(', ') + '.');
    else langkah.push('Semua kata kunci tercakup oleh jawaban ini.');
    langkah.push('Keyakinan ' + persen(yakin) + ' (' + label(yakin) + ').');
    if (strict) setFokus(c.jenis === 'tanya' ? c.q : teks, sebutJawab(c), c.jenis === 'tanya' ? 'pengetahuan' : 'dokumen');
    return { jawab: sebutJawab(c), via: c.jenis === 'tanya' ? 'pengetahuan' : 'dokumen', c, yakin, langkah, cara, tak, lain };
  }

  // Perbandingan dua hal.
  function bandingkan(s, jejak, dalam) {
    const pasangan = duaHal(s);
    if (!pasangan) return null;
    const [a, b] = pasangan;
    jejak.push('Dua hal yang dibandingkan: "' + a + '" dan "' + b + '".');
    const langsung = (Pengetahuan.cari(s) || {}).hit;
    if (langsung && langsung.jenis === 'tanya' && langsung.skor >= CFG.SKOR_MIN_BANDING_PAS) {
      jejak.push('Ada entri perbandingan yang pas: "' + langsung.q + '" (skor ' + langsung.skor.toFixed(2) + ').');
      const ja = sebutJawab(langsung);
      setFokus(langsung.q, ja, 'pengetahuan');
      return { jawab: ja, via: 'pengetahuan', yakin: Math.min(0.97, langsung.skor + 0.1) };
    }
    jejak.push('Tidak ada entri perbandingan yang pas, jadi aku cari definisi masing-masing.');
    const ca = Pengetahuan.peringkat(a, 1, 0.5)[0], cb = Pengetahuan.peringkat(b, 1, 0.5)[0];
    if (!ca || !cb) {
      jejak.push('Definisi ' + (!ca && !cb ? 'keduanya' : !ca ? '"' + a + '"' : '"' + b + '"') + ' belum ada di materiku.');
      return null;
    }
    if ((ca.q || ca.a) === (cb.q || cb.a)) { jejak.push('Keduanya menunjuk entri yang sama, jadi tidak bisa dibedakan dari materi.'); return null; }
    const ta = sebutJawab(ca).split('\n\nSumber:')[0], tb = sebutJawab(cb).split('\n\nSumber:')[0];
    jejak.push('Definisi "' + a + '": ' + (ca.q || 'potongan dokumen') + ' (skor ' + ca.skor.toFixed(2) + ').');
    jejak.push('Definisi "' + b + '": ' + (cb.q || 'potongan dokumen') + ' (skor ' + cb.skor.toFixed(2) + ').');
    const kA = new Set(Pengetahuan.tokens(ta)), kB = new Set(Pengetahuan.tokens(tb));
    const khasA = [...kA].filter(t => !kB.has(t) && t.length >= 5).slice(0, CFG.MAKS_KATA_KHAS);
    const khasB = [...kB].filter(t => !kA.has(t) && t.length >= 5).slice(0, CFG.MAKS_KATA_KHAS);
    const sama = [...kA].filter(t => kB.has(t) && t.length >= 5).slice(0, CFG.MAKS_KATA_SAMA);
    if (dalam) jejak.push('Mencari kata khas: ' + (khasA.length || khasB.length ? 'masing-masing punya istilah sendiri.' : 'definisinya sangat mirip.'));
    let jawab = 'Aku bandingkan dari materi yang tersimpan ya 🌸\n\n• ' + huruf1(a) + ': ' + ta + '\n\n• ' + huruf1(b) + ': ' + tb;
    if (dalam && (khasA.length || khasB.length || sama.length)) {
      jawab += '\n\nCatatan perbandingan (dari kata yang muncul di tiap definisi):';
      if (sama.length) jawab += '\n- Sama-sama membahas: ' + sama.join(', ') + '.';
      if (khasA.length) jawab += '\n- Khas ' + a + ': ' + khasA.join(', ') + '.';
      if (khasB.length) jawab += '\n- Khas ' + b + ': ' + khasB.join(', ') + '.';
    }
    jawab += '\n\nIni gabungan dua definisi yang sudah ada, bukan analisis di luar materi.';
    setFokus('Perbandingan ' + a + ' dan ' + b, jawab, 'pengetahuan');
    return { jawab, via: 'pengetahuan', yakin: Math.min(ca.skor, cb.skor) * 0.9 + 0.05 };
  }

  let tanpaCatat = false;

  function pikirDasar(teks, tingkat = 1) {
    const mulai = Date.now();
    const level = Math.max(0, Math.min(2, tingkat | 0));
    const s = String(teks || '').slice(0, 2000).trim().replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n');
    const akhir = (r, yakin) => ({
      jawab: r && r.jawab != null ? r.jawab : ucap('belumTahu', 'Aku belum tahu 🌷'),
      via: r && r.via ? r.via : 'belum tahu',
      jejak: Array.isArray(r && r.jejak) ? r.jejak : [],
      level,
      yakin: yakin == null ? null : yakin,
      ms: Date.now() - mulai
    });

    try {
      // ---- Tanpa usaha: otak Nara 1.0, tanpa jejak ----
      if (level === 0) {
        const r = otak(teks);
        return akhir({ jawab: r.jawab, via: r.via, jejak: [] }, null);
      }

      const jejak = [];
      if (!s) { const r = otak(teks); return akhir({ jawab: r.jawab, via: r.via, jejak: ['Pesan kosong.'] }, null); }
      const n = Pengetahuan.norm(s), tujuan = niat(n), kunci = Pengetahuan.tokens(s);
      jejak.push('Memahami: ' + tujuan.nama + (kunci.length ? '. Kata kunci: ' + kunci.slice(0, 8).join(', ') : '') + '.');

      // Baca struktur instruksi sebelum mencari jawaban agar batasan tidak dianggap sebagai topik.
      const spec = ada(Pemahaman, 'parse') ? Pemahaman.parse(s, fokusDialog()) : null;
      if (spec && spec.preferensi && spec.preferensi.length) panggil(Pemahaman, 'simpanPreferensi', spec.preferensi);
      const preferensiUmum = panggil(Pemahaman, 'semuaPreferensi') || {};
      if (spec && spec.tingkat) jejak.push('Kedalaman yang diminta: ' + spec.tingkat + '.');
      if (spec && spec.batasan && spec.batasan.length && !spec.tugas) spec.batasan.forEach(x => jejak.push('Batasan permintaan: ' + x + '.'));
      if (spec && spec.tambahan && spec.tambahan.length && !spec.tugas) spec.tambahan.forEach(x => jejak.push('Permintaan tambahan: ' + x + '.'));
      if (spec && spec.metaOnly) {
        jejak.push('Mengenali pesan sebagai preferensi kerja, bukan pertanyaan fakta.');
        (spec.preferensi || []).forEach(p => jejak.push('Mencatat preferensi: ' + p.label + '.'));
        return akhir({ jawab: panggil(Pemahaman, 'responsMeta', spec) || '', via: 'instruksi', jejak }, null);
      }
      if (spec && !spec.tugas && spec.pertanyaan && spec.missing && spec.missing.length) {
        jejak.push('Pertanyaan memakai rujukan yang belum jelas dan tidak ditemukan konteks yang cukup.');
        spec.missing.forEach(x => jejak.push('Informasi yang perlu diklarifikasi: ' + x + '.'));
        return akhir({ jawab: panggil(Pemahaman, 'responsInstruksi', spec) || '', via: 'instruksi', jejak }, null);
      }

      // Perintah, ingatan, hitungan, rujukan singkat: dilayani apa adanya.
      const awal = otak(s, { tanpaCatatan: true });
      if (LANGSUNG.has(awal.via)) {
        jejak.push('Ini ' + (awal.via.indexOf('konteks') === 0 ? 'lanjutan dari topik sebelumnya' : 'perintah atau hitungan') + ', jadi langsung dikerjakan.');
        buang(awal.jejak).forEach(t => jejak.push(t));
        return akhir({ jawab: awal.jawab, via: awal.via, jejak }, null);
      }

      // Instruksi kerja dipetakan terpisah. Perbandingan dua konsep tetap ke mesin banding.
      const perbandinganSiap = spec && spec.aksi === 'banding' && duaHal(s) && !(spec.missing || []).length;
      if (spec && spec.tugas && !perbandinganSiap) {
        jejak.push('Mengurai instruksi: ' + (spec.aksiLabel || 'mencatat batasan dan kondisi') + '.');
        if (spec.topik) jejak.push('Objek/topik yang dikenali: ' + spec.topik + '.');
        (spec.batasan || []).forEach(x => jejak.push('Batasan: ' + x + '.'));
        (spec.format || []).forEach(x => jejak.push('Format keluaran: ' + x + '.'));
        (spec.cakupan || []).forEach(x => jejak.push('Cakupan: ' + x + '.'));
        (spec.kriteria || []).forEach(x => jejak.push('Kriteria: ' + x + '.'));
        (spec.sumber || []).forEach(x => jejak.push('Ketentuan sumber: ' + x + '.'));
        (spec.larangan || []).forEach(x => jejak.push('Larangan: ' + x + '.'));
        (spec.urutan || []).forEach(x => jejak.push('Struktur proses: ' + x + '.'));
        if (spec.tujuan) jejak.push('Tujuan yang disebutkan: ' + spec.tujuan + '.');
        (spec.missing || []).forEach(x => jejak.push('Informasi yang belum tersedia: ' + x + '.'));
        jejak.push('Memeriksa: instruksi dipetakan tanpa menganggap informasi yang belum diberikan sebagai fakta.');
        return akhir({ jawab: panggil(Pemahaman, 'responsInstruksi', spec) || '', via: 'instruksi', jejak }, null);
      }

      // ---- Mendalam: pecah pertanyaan majemuk ----
      const dalam = level === 2 || !!preferensiUmum.rinci;
      let bagian = [s];
      if (dalam) {
        const p = pecah(s);
        if (p.length > 1) { bagian = p; jejak.push('Memecah menjadi ' + p.length + ' pertanyaan: ' + p.map(x => '"' + x + '"').join(' | ') + '.'); }
        else jejak.push('Pertanyaan ini tunggal, tidak perlu dipecah.');
      }

      const majemuk = level === 1 && !dalam && pecah(s).length > 1;
      if (majemuk) jejak.push('Pertanyaan ini terdiri dari beberapa bagian. Tingkat Sedang menjawab sebagai satu kesatuan; tingkat Mendalam menjawab satu per satu.');

      // ---- Jawab tiap bagian ----
      const hasil = [];
      for (const [i, asal] of bagian.entries()) {
        const awalan = bagian.length > 1 ? '[' + (i + 1) + '] ' : '';
        const p = i > 0 ? sambung(bagian[i - 1], asal) : asal;
        if (bagian.length > 1) jejak.push(awalan + 'Mengerjakan "' + p + '".');
        let r = null;
        if (niat(Pengetahuan.norm(p)).id === 'banding') {
          const lokal = [], b = bandingkan(p, lokal, dalam);
          lokal.forEach(t => jejak.push(awalan + t));
          if (b) r = { jawab: b.jawab, via: b.via, yakin: b.yakin, langkah: ['Keyakinan ' + persen(b.yakin) + ' (' + label(b.yakin) + ').'], cara: 'cocok langsung' };
        }
        if (!r) r = selesaikan(p, dalam);
        if (r.kosong) {
          (r.langkah || []).forEach(t => jejak.push(awalan + t));
          jejak.push(awalan + 'Tidak ada entri yang cukup cocok, jadi tidak aku jawab dengan menebak.');
          hasil.push({ p, kosong: true, klarifikasi: r.klarifikasi || null });
          continue;
        }
        (r.langkah || []).forEach(t => jejak.push(awalan + t));
        hasil.push({ p, ...r });
      }

      const adaHasil = hasil.filter(h => !h.kosong);
      const kosong = hasil.filter(h => h.kosong);

      // Tidak ada satu pun yang terjawab
      if (!adaHasil.length) {
        const ambigu = kosong.find(h => h.klarifikasi && h.klarifikasi.length);
        if (ambigu) {
          jejak.push('Menyimpulkan: perlu klarifikasi karena dua sumber makna sama-sama mungkin.');
          return akhir({ jawab: 'Aku menemukan dua kemungkinan maksud:\n1. ' + ambigu.klarifikasi[0] + '\n2. ' + ambigu.klarifikasi[1] + '\n\nYang kamu maksud yang mana?', via: 'klarifikasi', jejak }, null);
        }
        const dekat = Pengetahuan.peringkat(s, 2, 0.25).filter(c => c.jenis === 'tanya');
        if (!tanpaCatat) catatBelum(s.slice(0, 300));
        jejak.push('Menyimpulkan: belum ada materinya. Pertanyaan dicatat untuk nanti.');
        const saran = dekat.length ? '\n\nMungkin maksudmu: ' + dekat.map(d => '"' + d.q + '"').join(' atau ') + '?' : '';
        const usul = majemuk ? '\n\nPertanyaanmu terdiri dari beberapa bagian. Coba pilih tingkat Mendalam supaya aku jawab satu per satu 🌸' : '';
        return akhir({ jawab: ucap('belumTahu', 'Aku belum tahu 🌷') + saran + usul, via: 'belum tahu', jejak }, 0);
      }

      // Satu jawaban
      let jawab, via = adaHasil[0].via, y;
      if (hasil.length === 1) {
        const h = adaHasil[0];
        jawab = h.jawab;
        if (h.langsung) { y = null; }
        else {
          y = h.yakin;
          if (spec && spec.tambahan && spec.tambahan.includes('contoh') && !/\bcontoh\b/i.test(jawab)) jawab += '\n\nCatatan: kamu meminta contoh, tetapi entri yang ditemukan belum memuat contoh khusus. Aku tidak akan membuat contoh seolah-olah berasal dari materi tersimpan.';
          if (spec && spec.tambahan && spec.tambahan.includes('analogi') && !/\banalogi\b/i.test(jawab)) jawab += '\n\nCatatan: analogi belum tersedia pada entri materi yang ditemukan.';
          if (h.cara === 'perkiraan terdekat') jawab = 'Aku belum menemukan jawaban yang pas, tapi ini yang paling mendekati di materiku:\n\n' + jawab;
          if (h.tak && h.tak.length && y < CFG.AMBANG_YAKIN.tinggi) jawab += '\n\nCatatan: bagian "' + h.tak.join(', ') + '" belum ada di materiku, jadi jawaban ini mungkin belum menjawab semuanya.';
          if (dalam && h.c && h.lain && h.lain.length && h.lain[0].jenis === 'tanya' && h.lain[0].skor >= 0.5 && h.c.skor - h.lain[0].skor < 0.35) jawab += '\n\nTopik yang berkaitan: "' + h.lain[0].q + '". Tanya saja kalau mau.';
          if (y < CFG.AMBANG_YAKIN.sedang) jawab += '\n\nAku kurang yakin soal ini, jadi anggap sebagai petunjuk awal ya 🌷';
          if (majemuk) jawab += '\n\nPertanyaanmu terdiri dari beberapa bagian, dan jawaban di atas mungkin baru menjawab sebagiannya. Pilih tingkat Mendalam supaya tiap bagian dijawab satu per satu 🌸';
        }
      } else {
        const potong = adaHasil.map(h => h.yakin).filter(v => v != null);
        y = potong.length ? potong.reduce((a, b) => a + b, 0) / potong.length * (adaHasil.length / hasil.length) : null;
        jawab = 'Pertanyaanmu aku pecah jadi ' + hasil.length + ' bagian ya 🌸\n';
        hasil.forEach((h, i) => {
          jawab += '\n' + (i + 1) + '. ' + huruf1(h.p.replace(/[?!.]+$/, '')) + '?\n';
          if (h.kosong) { jawab += 'Bagian ini belum ada di materiku, jadi tidak aku jawab dengan menebak.\n'; if (!tanpaCatat) catatBelum(h.p.slice(0, 300)); }
          else {
            const tambah = h.cara === 'perkiraan terdekat' ? '(Perkiraan, kurang yakin) ' : '';
            jawab += tambah + h.jawab + '\n';
          }
        });
        jawab = jawab.trim();
        if (kosong.length) jawab += '\n\nBagian yang belum terjawab sudah aku catat untuk dipelajari nanti.';
      }

      jejak.push('Memeriksa: ' + adaHasil.length + ' dari ' + hasil.length + ' bagian terjawab' + (kosong.length ? ', ' + kosong.length + ' belum ada materinya' : '') + '.');
      jejak.push('Menyimpulkan' + (y == null ? '.' : ': keyakinan keseluruhan ' + persen(y) + ' (' + label(y) + ').'));
      return akhir({ jawab, via, jejak }, y);
    } catch (e) {
      // Keselamatan terakhir: jangan biarkan galat apa pun lolos ke UI.
      const pesan = e && e.message ? e.message : String(e);
      return akhir({
        jawab: 'Maaf, ada kendala saat aku memikirkan itu 🌷 Coba ulangi dengan kalimat lain ya.',
        via: 'galat',
        jejak: ['Kesalahan internal di nalar: ' + pesan]
      }, null);
    }
  }

  // Nara 2.5: Pelaksana mengerjakan instruksi yang bisa dieksekusi, tindak lanjut, obrolan ringan.
  function pikir(teks, tingkat = 1) {
    const level = Math.max(0, Math.min(2, tingkat | 0));
    const s = String(teks || '').slice(0, 2000).trim();
    if (level === 0 || !s || typeof Pelaksana === 'undefined') return pikirDasar(teks, tingkat);

    const mulai = Date.now();
    let env;
    try {
      env = {
        cari: q => selesaikan(q, true),
        peringkat: (q, n, m) => Pengetahuan.peringkat(q, n, m),
        fokus: fokusDialog(),
        pesan: panggil(Riwayat, 'pesan') || []
      };
    } catch (e) { return pikirDasar(teks, tingkat); }

    const bungkus = x => {
      if (x.fokus && x.fokus.q && x.fokus.a) setFokus(x.fokus.q, x.fokus.a, 'pengetahuan');
      return { jawab: x.jawab, via: x.via, jejak: x.jejak || [], level, yakin: null, ms: Date.now() - mulai };
    };

    try {
      const a = Pelaksana.awal(s, env);
      if (a) return bungkus(a);
      const r = pikirDasar(teks, tingkat);
      const b = Pelaksana.sesudah(s, r, env, ulang => {
        tanpaCatat = true;
        try { return pikirDasar(ulang, tingkat); }
        finally { tanpaCatat = false; }
      });
      return b ? bungkus(b) : r;
    } catch (e) {
      // Fallback sekali; pikirDasar sendiri sudah aman, jadi kalau ini terpanggil berarti Pelaksana yang bermasalah.
      return pikirDasar(teks, tingkat);
    }
  }

  return { pikir, TINGKAT, niat, pecah, sambung, duaHal, varian, CFG };
})();
