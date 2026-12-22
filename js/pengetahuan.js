/* PENGETAHUAN (Nara 2.1) — mesin pencari jawaban. Jawaban pengetahuan hanya diambil dari
 * entri di folder pengetahuan/.
 *
 * Dua bentuk entri:
 *   { q: 'pertanyaan', a: 'jawaban', k: 'kata lain (opsional)' }
 *   { d: 'teks panjang', s: 'nama sumber (opsional)' }   -> dipecah jadi potongan, lalu dicari
 *
 * Opsional untuk bentuk pertama:
 *   a bisa berupa fungsi, untuk jawaban yang dihitung saat ditanya (mis. umur dari tanggal lahir).
 *   n: 'kata subjek'  -> entri ini membahas orang atau hal lain, bukan Nara. Kalau pertanyaan
 *      memakai "kamu" atau "-mu", entri hanya dipakai bila salah satu kata subjek ikut disebut.
 *
 * API publik: init, cari, koreksi, peringkat, tokens, norm, frekuensiIstilah, jumlah, reset
 */
var PENGETAHUAN = [];

const Pengetahuan = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA
   * ═══════════════════════════════════════════════════════════ */

  /** Singkatan gaul / salah ketik umum → kata baku. */
  const SLANG = Object.freeze({
    gw: 'saya', gue: 'saya', gua: 'saya', aku: 'saya', aq: 'saya', sy: 'saya',
    kmu: 'kamu', lu: 'kamu', lo: 'kamu',
    gak: 'tidak', ga: 'tidak', gk: 'tidak', nggak: 'tidak', enggak: 'tidak', ndak: 'tidak',
    yg: 'yang', dgn: 'dengan', dg: 'dengan', utk: 'untuk',
    krn: 'karena', karna: 'karena',
    udh: 'sudah', udah: 'sudah', dh: 'sudah',
    blm: 'belum', blom: 'belum',
    kalo: 'kalau', klo: 'kalau', kl: 'kalau',
    tp: 'tapi', tpi: 'tapi',
    bgt: 'banget', bgtt: 'banget',
    jg: 'juga',
    skrg: 'sekarang', skr: 'sekarang',
    gmn: 'bagaimana', gimana: 'bagaimana', gmna: 'bagaimana',
    knp: 'kenapa', napa: 'kenapa',
    kpn: 'kapan',
    brp: 'berapa',
    dmn: 'di mana', dmna: 'di mana',
    sm: 'sama', ama: 'sama',
    tau: 'tahu', tw: 'tahu',
    emg: 'memang', emang: 'memang',
    krg: 'kurang',
    bkn: 'bukan',
    kyk: 'seperti', kek: 'seperti', keknya: 'sepertinya',
    gitu: 'begitu', gt: 'begitu', gini: 'begini',
    nih: 'ini',
    aja: 'saja', doang: 'saja',
    bikin: 'membuat', bikinin: 'membuat', buatin: 'membuat',
    ngasih: 'memberi',
    ngerti: 'paham', ngertiin: 'memahami',
    capek: 'lelah', cape: 'lelah',
    makasih: 'terima kasih', trims: 'terima kasih', tq: 'terima kasih',
    ibukota: 'ibu kota'
  });

  /** Kata fungsi / kata tanya yang tidak membedakan makna saat pencarian. */
  const STOP = new Set('yang dan atau di ke dari itu ini saya kamu dia kita ada adalah untuk dengan pada juga sih dong deh kah kok nih ya kan aja saja bisa tolong mau ingin akan apa siapa berapa mana kapan bagaimana kenapa arti maksud cara fungsi peran contoh beda perbedaan bedanya jelaskan jelasin sebutkan cek pengertian ngertian dimaksud dalam tentang hal penting perlu diketahui secara lebih mu ku nya saat ketika mengenai terhadap penting mengapa kenapa seberapa biasanya sering guna'.split(' '));

  /** Deteksi karakter Jepang/CJK. */
  const CJK = /[぀-ヿ一-鿿]/;

  /** Kata-kata yang terlihat seperti punya imbuhan tapi jangan di-stem (mencegah salah potong). */
  const LEXICAL_EXCEPTIONS = new Set('masalah jumlah adalah salah kalah olah bukan tekan makan akan berangkat terima perintah perasaan'.split(' '));

  /**
   * Pemetaan morfologi eksplisit: kata berimbuhan → bentuk dasar.
   * Hanya mencakup pola yang sering muncul di pertanyaan; imbuhan lain
   * dilepas konservatif oleh `stem` (hanya jika akar ditemukan di RAW_VOKAB).
   */
  const MORFO = Object.freeze({
    membuat: 'buat', dibuat: 'buat', pembuatan: 'buat', membuatkan: 'buat',
    membandingkan: 'banding', dibandingkan: 'banding', perbandingan: 'banding', membanding: 'banding',
    menganalisis: 'analisis', dianalisis: 'analisis', analisa: 'analisis',
    terjemahkan: 'terjemah', menerjemahkan: 'terjemah', diterjemahkan: 'terjemah', terjemahan: 'terjemah',
    memahami: 'paham', dipahami: 'paham', pemahaman: 'paham',
    menjelaskan: 'jelas', dijelaskan: 'jelas', penjelasan: 'jelas', menjelaskanlah: 'jelas',
    ringkasan: 'ringkas', merangkum: 'rangkum', rangkuman: 'rangkum', dirangkum: 'rangkum',
    menyederhanakan: 'sederhana', penyederhanaan: 'sederhana', disederhanakan: 'sederhana',
    menghitung: 'hitung', dihitung: 'hitung', perhitungan: 'hitung', penghitungan: 'hitung',
    menggunakan: 'guna', digunakan: 'guna', penggunaan: 'guna',
    menyimpan: 'simpan', disimpan: 'simpan', penyimpanan: 'simpan',
    mencari: 'cari', dicari: 'cari', pencarian: 'cari',
    menulis: 'tulis', ditulis: 'tulis', tulisan: 'tulis', penulisan: 'tulis',
    menyusun: 'susun', disusun: 'susun', penyusunan: 'susun',
    mengubah: 'ubah', diubah: 'ubah', perubahan: 'ubah',
    menambahkan: 'tambah', ditambahkan: 'tambah', penambahan: 'tambah',
    mengurangi: 'kurang', dikurangi: 'kurang', pengurangan: 'kurang',
    menghapus: 'hapus', dihapus: 'hapus', penghapusan: 'hapus',
    memeriksa: 'periksa', diperiksa: 'periksa', pemeriksaan: 'periksa',
    mengembangkan: 'kembang', dikembangkan: 'kembang', pengembangan: 'kembang',
    mengajarkan: 'ajar', diajarkan: 'ajar', pengajaran: 'ajar',
    belajar: 'belajar', pembelajaran: 'belajar', mempelajari: 'pelajari', dipelajari: 'pelajari',
    menyebabkan: 'sebab', disebabkan: 'sebab', penyebab: 'sebab',
    menghasilkan: 'hasil', dihasilkan: 'hasil', penghasilan: 'hasil',
    menilai: 'nilai', dinilai: 'nilai', penilaian: 'nilai',
    memilih: 'pilih', dipilih: 'pilih', pilihan: 'pilih',
    menerapkan: 'terap', diterapkan: 'terap', penerapan: 'terap',
    memperbaiki: 'perbaiki', diperbaiki: 'perbaiki', perbaikan: 'perbaiki',
    mengirim: 'kirim', dikirim: 'kirim', pengiriman: 'kirim',
    mengingat: 'ingat', diingat: 'ingat', mengingatkan: 'ingat',
    berpikir: 'pikir', pemikiran: 'pikir',
    berkomunikasi: 'komunikasi', komunikasi: 'komunikasi',
    mempertahankan: 'tahan', dipertahankan: 'tahan', pertahankan: 'tahan',
    mendefinisikan: 'definisi', didefinisikan: 'definisi', definisikan: 'definisi',
    mengidentifikasi: 'identifikasi', diidentifikasi: 'identifikasi', identifikasikan: 'identifikasi',
    menginterpretasikan: 'interpretasi', diinterpretasikan: 'interpretasi', interpretasi: 'interpretasi',
    menafsirkan: 'tafsir', ditafsirkan: 'tafsir', penafsiran: 'tafsir',
    menyimpulkan: 'simpul', disimpulkan: 'simpul', kesimpulan: 'simpul',
    memengaruhi: 'pengaruh', mempengaruhi: 'pengaruh', dipengaruhi: 'pengaruh', berpengaruh: 'pengaruh',
    menghubungkan: 'hubung', dihubungkan: 'hubung', hubungan: 'hubung',
    mengevaluasi: 'evaluasi', dievaluasi: 'evaluasi', evaluasi: 'evaluasi',
    mengobservasi: 'observasi', diobservasi: 'observasi',
    mengamati: 'amati', diamati: 'amati', pengamatan: 'amati',
    mengukur: 'ukur', diukur: 'ukur', pengukuran: 'ukur',
    mengestimasi: 'estimasi', diestimasi: 'estimasi', estimasi: 'estimasi',
    mengklasifikasikan: 'klasifikasi', diklasifikasikan: 'klasifikasi',
    menggeneralisasi: 'generalisasi', digeneralisasi: 'generalisasi',
    memprediksi: 'prediksi', diprediksi: 'prediksi', prediksi: 'prediksi',
    membuktikan: 'bukti', dibuktikan: 'bukti', pembuktian: 'bukti'
  });

  /* ═══════════════════════════════════════════════════════════
   * 1. STATE (diisi oleh init, bisa dikosongkan oleh reset)
   * ═══════════════════════════════════════════════════════════ */

  let ITEM = [];              // semua entri terindeks (tanya + dokumen)
  let VOKAB = new Set();      // semua token yang dikenal di pengetahuan
  let RAW_VOKAB = new Set();  // bentuk kata asli (sebelum stem) — dasar konservatif `stem`
  let FREKUENSI = new Map();  // token → jumlah entri yang memuatnya
  let IDF = new Map();        // token → bobot pembeda (log-inverse document frequency)
  let VOKAB_BY_LENGTH = new Map(); // panjang → array token, untuk koreksi cepat

/* ═══════════════════════════════════════════════════════════
 * 2. HELPER TEKS DASAR
 * ═══════════════════════════════════════════════════════════ */

/**
 * Normalisasi: huruf kecil, tanda baca → spasi, kata slang → baku.
 * @param {string} s
 * @returns {string}
 */
const norm = s => String(s || '')
  .toLowerCase()
  .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
  .split(/\s+/)
  .filter(Boolean)
  .map(w => Object.prototype.hasOwnProperty.call(SLANG, w) ? SLANG[w] : w)
  .join(' ');

/**
 * Stemming konservatif.
 *  - Bentuk yang dikenal di MORFO → dipetakan langsung.
 *  - Selain itu: coba lepas sufiks (-nya, -kah, -pun, -lah, -kan) dan prefiks
 *    (meny-, meng-, men-, mem-, ber-, ter-, di-, ke-, me-, per-, pe-).
 *  - Hanya diterima kalau akar hasil lepasan ADA di RAW_VOKAB dan
 *    bukan LEXICAL_EXCEPTIONS. Mencegah "masalah" → "salah" dst.
 */
const stem = w => {
  if (Object.prototype.hasOwnProperty.call(MORFO, w)) return MORFO[w];
  if (w.length < 5 || LEXICAL_EXCEPTIONS.has(w)) return w;

  const calon = [];
  for (const suf of ['nya', 'kah', 'pun', 'lah', 'kan']) {
    if (w.endsWith(suf) && w.length - suf.length >= 4)
      calon.push(w.slice(0, -suf.length));
  }
  for (const pre of ['meny', 'meng', 'men', 'mem', 'ber', 'ter', 'di', 'ke', 'me', 'per', 'pe']) {
    if (w.startsWith(pre) && w.length - pre.length >= 4)
      calon.push(w.slice(pre.length));
  }
  for (const c of calon) {
    if (RAW_VOKAB.has(c) && !LEXICAL_EXCEPTIONS.has(c)) return c;
  }
  return w;
};

/**
 * Lepas klitik penempel (-mu, -ku, -nya) — hanya kalau dasar yang di-stem
 * DITEMUKAN di VOKAB. Contoh: "rumahmu" → { dasar: 'rumah', klitik: 'mu' }.
 * "bertemu" tidak dilepas karena "berte" bukan token yang dikenal.
 * @param {string} w
 * @returns {{dasar: string, klitik: string}|null}
 */
const lepas = w => {
  const m = w.match(/^(.{3,}?)(mu|ku|nya)$/);
  if (!m) return null;
  const dasarStem = stem(m[1]);
  if (!VOKAB.has(dasarStem)) return null;
  return { dasar: dasarStem, klitik: m[2] };
};

/**
 * Tokenisasi kalimat → array kata kunci siap-pakai.
 *  - Kata STOP dibuang.
 *  - Kata CJK panjang → dipecah jadi pasangan 2 karakter (bigram).
 *  - Kata non-CJK → lepas klitik dulu (kalau bisa), lalu stem.
 */
const tokens = s => {
  const out = [];
  for (const w of norm(s).split(' ')) {
    if (!w || STOP.has(w)) continue;
    if (w.length > 1 && CJK.test(w)) {
      for (let i = 0; i < w.length - 1; i++) out.push(w.slice(i, i + 2));
    } else {
      const lp = lepas(w);
      out.push(lp ? lp.dasar : stem(w));
    }
  }
  return out;
};

/**
 * Pecah teks panjang jadi potongan ≤ `max` karakter, patah di batas kalimat.
 * Mengenali tanda baca Latin (. ! ?) dan CJK (。！？).
 */
function potong(t, max = 400) {
  const out = [];
  let cur = '';
  const kalimatRe = /[^.!?。！？]+[.!?。！？]*\s*/g;
  for (const s of String(t || '').replace(/\s+/g, ' ').match(kalimatRe) || []) {
    if (cur && cur.length + s.length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(c => c.length > 15);
}

/* ═══════════════════════════════════════════════════════════
 * 3. INIT — bangun index dari PENGETAHUAN
 * ═══════════════════════════════════════════════════════════ */

/**
 * Bangun ulang seluruh index dari global `PENGETAHUAN`.
 * Aman dipanggil berkali-kali (idempotent). Kalau `PENGETAHUAN`
 * bukan array, index dibiarkan kosong (search → kosong, tanpa crash).
 */
function init() {
  const bank = Array.isArray(PENGETAHUAN) ? PENGETAHUAN : [];

  ITEM = [];
  VOKAB = new Set();
  RAW_VOKAB = new Set();
  FREKUENSI = new Map();
  IDF = new Map();
  VOKAB_BY_LENGTH = new Map();

  // Pass 1: kumpulkan semua kata ASLI dari semua field string, untuk `RAW_VOKAB`.
  // Pass ini harus selesai sebelum stemming dimulai, agar `stem` tahu akar mana yang benar ada.
  for (const e of bank) {
    if (!e || typeof e !== 'object') continue;
    for (const value of [e.q, e.k, typeof e.a === 'string' ? e.a : '', e.d, e.n]) {
      if (typeof value !== 'string') continue;
      for (const w of value.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) RAW_VOKAB.add(w);
    }
  }

  // Pass 2: bangun ITEM (entri terindeks).
  for (const e of bank) {
    if (!e || typeof e !== 'object') continue;

    if (typeof e.q === 'string' && (typeof e.a === 'string' || typeof e.a === 'function')) {
      const qt = new Set(tokens(e.q));
      const kt = new Set([...qt, ...tokens(e.k || '')]);
      const n = e.n ? new Set(tokens(e.n)) : null;
      if (qt.size) ITEM.push({ jenis: 'tanya', q: e.q, a: e.a, qt, kt, n });
    } else if (typeof e.d === 'string') {
      for (const c of potong(e.d)) {
        const kt = new Set(tokens(c));
        if (kt.size) ITEM.push({ jenis: 'dokumen', a: c, s: e.s || '', qt: kt, kt });
      }
    }
  }

  // Pass 3: kumpulkan VOKAB + FREKUENSI per token.
  for (const it of ITEM) {
    for (const t of it.kt) {
      VOKAB.add(t);
      FREKUENSI.set(t, (FREKUENSI.get(t) || 0) + 1);
    }
  }

  // Pass 4: IDF = log-inverse document frequency.
  // Dipakai sebagai pemecah seri: istilah langka lebih informatif.
  for (const [t, frek] of FREKUENSI) {
    IDF.set(t, 1 + Math.log((ITEM.length + 1) / (frek + 1)));
  }

  // Pass 5: bucket VOKAB per panjang — mempercepat `koreksi`.
  for (const t of VOKAB) {
    const L = t.length;
    if (!VOKAB_BY_LENGTH.has(L)) VOKAB_BY_LENGTH.set(L, []);
    VOKAB_BY_LENGTH.get(L).push(t);
  }
}

/** Kosongkan index tanpa menghapus `PENGETAHUAN` (untuk tes / reset sesi). */
function reset() {
  ITEM = [];
  VOKAB = new Set();
  RAW_VOKAB = new Set();
  FREKUENSI = new Map();
  IDF = new Map();
  VOKAB_BY_LENGTH = new Map();
}

/* ═══════════════════════════════════════════════════════════
 * 4. SCORING — bobot cakupan & deteksi "kamu"
 * ═══════════════════════════════════════════════════════════ */

/**
 * Skor cakupan berbobot: berapa bobot token query yang cocok dengan entri.
 * Rentang 0..1. Token langka (IDF tinggi) berbobot lebih besar.
 */
function bobotCakupan(qt, it) {
  let total = 0, cocok = 0;
  for (const t of qt) {
    const w = IDF.get(t) || (1 + Math.log(ITEM.length + 1));
    total += w;
    if (it.kt.has(t)) cocok += w;
  }
  return total ? cocok / total : 0;
}

/**
 * Deteksi apakah query ditujukan ke Nara ("kamu", "anda", "kau", atau klitik -mu).
 * Dipakai untuk menyaring entri dengan `n` (subjek orang lain) — kalau user
 * bertanya "umur kamu" dan entri punya n='orang lain', entri itu dilewati.
 */
function _isKeduaPerson(teks) {
  const ws = norm(teks).split(' ');
  return ws.some(w =>
    w === 'kamu' || w === 'anda' || w === 'kau' || w === 'mu'
    || (lepas(w) || {}).klitik === 'mu'
  );
}

/* ═══════════════════════════════════════════════════════════
 * 5. CARI — pencarian utama
 * ═══════════════════════════════════════════════════════════ */

/**
 * Cari jawaban paling cocok untuk `teks`.
 *
 * Skor:
 *  - Entri tanya-jawab (`jenis='tanya'`): ambil max(mirip, 0.85 × semua) —
 *    `mirip` = Dice coefficient query vs pertanyaan entri; `semua` = proporsi
 *    token query yang ada di entri.
 *  - Potongan dokumen (`jenis='dokumen'`): skor = proporsi token yang cocok.
 *
 * Threshold hit: skor ≥ 0.6 dan (≥2 token cocok atau query 1 kata).
 *
 * @param {string} teks
 * @returns {{hit: object|null, dekat: Array, jumlah: number}}
 */
function cari(teks) {
  const qt = new Set(tokens(teks));
  const hasil = { hit: null, dekat: [], jumlah: ITEM.length };
  if (!qt.size) return hasil;

  const kedua = _isKeduaPerson(teks);
  const dekat = [];
  let skor = 0, mirip = 0, bobotTerbaik = 0;

  for (const it of ITEM) {
    // Entri yang membahas subjek lain ("n") dilewati kalau query pakai "kamu"/-mu
    // dan subjek entri tidak disebut sama sekali di query.
    if (kedua && it.n && ![...qt].some(t => it.n.has(t))) continue;

    let semua = 0, pertanyaan = 0;
    for (const t of qt) if (it.kt.has(t)) semua++;
    if (!semua) continue;

    const bobot = bobotCakupan(qt, it);
    let s = semua / qt.size;
    let d = s;

    if (it.jenis === 'tanya') {
      for (const t of qt) if (it.qt.has(t)) pertanyaan++;
      d = (2 * pertanyaan) / (qt.size + it.qt.size);
      s = Math.max(d, 0.85 * s);
      if (s >= 0.25) dekat.push({ q: it.q, s, bobot });
    }

    // Tie-break: skor > mirip > bobot.
    if (s >= 0.6 && (semua >= 2 || qt.size === 1) && (
      s > skor + 1e-9
      || (Math.abs(s - skor) < 1e-9 && (d > mirip + 1e-9
        || (Math.abs(d - mirip) < 1e-9 && bobot > bobotTerbaik)))
    )) {
      skor = s; mirip = d; bobotTerbaik = bobot;
      hasil.hit = { ...it, skor: s, weighted: bobot };
    }
  }

  hasil.dekat = dekat
    .sort((x, y) => y.s - x.s || y.bobot - x.bobot)
    .slice(0, 2);
  return hasil;
}

/* ═══════════════════════════════════════════════════════════
 * 6. JARAK EDIT — Levenshtein dengan cutoff
 * ═══════════════════════════════════════════════════════════ */

/**
 * Jarak edit antar dua string. Berhenti lebih awal kalau melewati `batas`
 * (mengembalikan `batas + 1` sebagai sinyal "terlalu jauh").
 */
function jarak(a, b, batas) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > batas) return batas + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let min = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      cur[j] = v;
      if (v < min) min = v;
    }
    if (min > batas) return batas + 1;
    prev = cur;
  }
  return prev[b.length];
}

/* ═══════════════════════════════════════════════════════════
 * 7. KOREKSI — perbaiki salah ketik ke kata terdekat
 * ═══════════════════════════════════════════════════════════ */

/**
 * Perbaiki salah ketik: kata yang TIDAK dikenal di VOKAB diganti kata
 * dikenal yang paling mirip (batas edit 1 huruf, atau 2 untuk kata ≥ 9 huruf).
 *
 * Kalau ada dua atau lebih kandidat dengan jarak yang sama, jangan ditebak
 * (biar `ubah` kosong untuk kata itu).
 *
 * Optimasi: iterasi VOKAB_BY_LENGTH (bucket per panjang) — bukan VOKAB penuh.
 *
 * @param {string} teks
 * @returns {{teks: string, ubah: Array<[string,string]>}}
 *          `ubah` = daftar [kata asli, kata pengganti].
 */
function koreksi(teks) {
  const ubah = [];
  const hasil = norm(teks).split(/\s+/).filter(Boolean).map(w => {
    // Skip: terlalu pendek, mengandung angka, CJK, atau stop word.
    if (w.length < 4 || /\d/.test(w) || CJK.test(w) || STOP.has(w)) return w;

    const dasar = (lepas(w) || {}).dasar || stem(w);
    if (VOKAB.has(dasar) || VOKAB.has(w)) return w;

    const batas = dasar.length >= 9 ? 2 : 1;
    let terbaik = null, bd = batas + 1, seri = false;

    // Iterasi hanya bucket panjang yang relevan.
    const Lmin = Math.max(1, dasar.length - batas);
    const Lmax = dasar.length + batas;
    for (let L = Lmin; L <= Lmax; L++) {
      const bucket = VOKAB_BY_LENGTH.get(L);
      if (!bucket) continue;
      for (const v of bucket) {
        if (CJK.test(v)) continue;
        const d = jarak(dasar, v, batas);
        if (d < bd) { bd = d; terbaik = v; seri = false; }
        else if (d === bd && v !== terbaik) seri = true;
      }
    }

    if (terbaik && !seri && bd <= batas) {
      ubah.push([w, terbaik]);
      return terbaik;
    }
    return w;
  });
  return { teks: hasil.join(' '), ubah };
}

  /* ═══════════════════════════════════════════════════════════
   * 8. PERINGKAT — daftar calon jawaban berperingkat
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Beberapa calon jawaban terbaik (tanpa ambang ketat) — untuk penalaran
   * lanjutan: pembanding, verifikasi, atau jawaban perkiraan.
   *
   * Bedanya dengan `cari`: tidak memakai threshold hit, dan mengembalikan
   * top-N sehingga pemanggil bisa memilih berdasarkan konteks.
   *
   * @param {string} teks
   * @param {number} maks - jumlah calon yang diambil (default 5)
   * @param {number} min - skor minimum (default 0.3)
   * @returns {Array<{jenis, q, a, s, skor, mirip, weighted, cocok, total, tidakCakup}>}
   */
  function peringkat(teks, maks = 5, min = 0.3) {
    const qt = new Set(tokens(teks));
    if (!qt.size) return [];

    const kedua = _isKeduaPerson(teks);
    const out = [];

    for (const it of ITEM) {
      if (kedua && it.n && ![...qt].some(t => it.n.has(t))) continue;

      let cocok = 0;
      for (const t of qt) if (it.kt.has(t)) cocok++;
      if (!cocok) continue;

      const weighted = bobotCakupan(qt, it);
      let s = cocok / qt.size;
      let d = s;

      if (it.jenis === 'tanya') {
        let p = 0;
        for (const t of qt) if (it.qt.has(t)) p++;
        d = (2 * p) / (qt.size + it.qt.size);
        s = Math.max(d, 0.85 * s);
      }

      if (s < min) continue;
      out.push({
        jenis: it.jenis,
        q: it.q,
        a: it.a,
        s: it.s,        // alias lama, untuk kompatibilitas
        skor: s,
        mirip: d,
        weighted,
        cocok,
        total: qt.size,
        tidakCakup: [...qt].filter(t => !it.kt.has(t))
      });
    }

    out.sort((x, y) => y.skor - x.skor || y.mirip - x.mirip || y.weighted - x.weighted);

    // Deduplikasi berdasarkan jenis+konten (entri sama bisa muncul berkali-kali
    // dari different dokumen chunk mis.).
    const lihat = new Set();
    const unik = [];
    for (const c of out) {
      const k = c.jenis + '|' + (c.q || c.a);
      if (lihat.has(k)) continue;
      lihat.add(k);
      unik.push(c);
      if (unik.length >= maks) break;
    }
    return unik;
  }

  /* ═══════════════════════════════════════════════════════════
   * 9. API KECIL
   * ═══════════════════════════════════════════════════════════ */

  /** Jumlah entri terindeks saat ini (tanya + dokumen). */
  const jumlah = () => ITEM.length;

  /**
   * Frekuensi token dalam seluruh bank (setelah di-norm + di-stem).
   * Berguna untuk mendeteksi istilah langka vs umum.
   * @param {string} t - satu kata atau frasa
   * @returns {number}
   */
  const frekuensiIstilah = t => FREKUENSI.get(stem(norm(t))) || 0;

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return {
    init,
    cari,
    norm,
    tokens,
    jumlah,
    koreksi,
    peringkat,
    frekuensiIstilah,
    reset
  };
})();
