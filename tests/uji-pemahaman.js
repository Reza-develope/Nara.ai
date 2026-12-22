/* Uji pembacaan instruksi, konteks, dan bentuk kata.
 *
 * Jalankan: node uji-pemahaman.js [--filter=<pola>] [--bail] [--verbose]
 * Atau lewat: npm test
 *
 * Flag:
 *   --filter=<pola>  Hanya jalankan test yang namanya mengandung pola (case-insensitive).
 *   --bail           Berhenti setelah test gagal pertama — cocok saat debug.
 *   --verbose / -v   Tampilkan stack trace error untuk test yang gagal.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

/* ═══════════════════════════════════════════════════════════
 * 0. KONFIGURASI
 * ═══════════════════════════════════════════════════════════ */

const CONFIG = Object.freeze({
  root: path.resolve(__dirname, '..'),

  // Modul yang TIDAK boleh ikut di-load di test (butuh DOM / browser-only).
  excludeFromLoad: new Set([
    'js/app.js',
    'js/berkas.js',
    'js/dokumen.js',
    'js/zip.js'
  ]),

  // Modul & bank pengetahuan yang wajib ada — dicek sebelum test jalan.
  requiredScripts: [
    'js/pemahaman.js',
    'pengetahuan/00022-pemahaman-instruksi.js',
    'pengetahuan/00023-penalaran-lintas-topik.js',
    'pengetahuan/00024-pemahaman-lintas-bidang.js',
    'pengetahuan/00025-pemahaman-mendalam.js'
  ]
});

const CLI = {
  filter: (process.argv.find(a => a.startsWith('--filter=')) || '').slice(9),
  bail: process.argv.includes('--bail'),
  verbose: process.argv.includes('--verbose') || process.argv.includes('-v')
};

/* ═══════════════════════════════════════════════════════════
 * 1. LOAD SCRIPT LIST DARI index.html
 * ═══════════════════════════════════════════════════════════ */

/** Ambil semua path `<script src="...">` dari HTML (termasuk yang punya atribut lain). */
function ekstrakScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)) {
    out.push(m[1]);
  }
  return out;
}

const read = rel => fs.readFileSync(path.join(CONFIG.root, rel), 'utf8');

const html = read('index.html');
const semuaScripts = ekstrakScripts(html);
const scripts = semuaScripts.filter(s => !CONFIG.excludeFromLoad.has(s));

// Validasi: semua modul wajib harus ada di daftar script yang di-load.
for (const s of CONFIG.requiredScripts) {
  assert.ok(
    scripts.includes(s),
    'modul wajib tidak ditemukan di index.html: ' + s + '\n'
    + '  → pastikan ada <script src="' + s + '"></script> sebelum app.js dimuat'
  );
}

// Cache isi script — hindari re-read dari disk per test.
const scriptCache = new Map();
function bacaScript(src) {
  if (!scriptCache.has(src)) scriptCache.set(src, read(src));
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. VM HARNESS — bikin konteks baru, load semua script, init
 * ═══════════════════════════════════════════════════════════ */

/**
 * Buat konteks VM baru: load semua script, jalankan `Pengetahuan.init()`.
 * Setiap panggilan `baru()` menghasilkan konteks terisolasi — state tidak
 * dibagi antar test, sesuai yang diinginkan.
 */
function buatKonteks(mem) {
  const ctx = {
    console, Date, Math, Set, Map, RegExp, JSON, TextDecoder,
    Number, String, Array, Object, parseFloat,
    // Shim localStorage — API sama dengan browser, state disimpan di Map.
    localStorage: {
      getItem: k => mem.has(k) ? mem.get(k) : null,
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: k => mem.delete(k)
    }
  };
  vm.createContext(ctx);

  for (const src of scripts) {
    vm.runInContext(bacaScript(src), ctx, { filename: src });
  }
  vm.runInContext('Pengetahuan.init()', ctx);

  return ctx;
}

/**
 * Buat "sesi" test baru.
 *
 * @param {Map} [mem] - penyimpanan localStorage. Default: Map baru (isolasi penuh).
 *                      Kalau ingin simulasi "reload", panggil `baru(mem)` dua kali
 *                      dengan `mem` yang sama — keduanya berbagi localStorage tapi
 *                      VM-nya tetap baru (simulasi reload).
 * @returns {{ctx, mem, ask, parse, tokens}}
 */
function baru(mem = new Map()) {
  const ctx = buatKonteks(mem);

  /** Evaluasi jawaban `Nalar.pikir` di level tertentu. */
  const ask = (q, level = 2) => {
    ctx.Q = q;
    ctx.L = level;
    return vm.runInContext('Nalar.pikir(Q, L)', ctx);
  };

  /** Evaluasi `Pemahaman.parse` → spec. */
  const parse = (q) => {
    ctx.Q = q;
    return vm.runInContext('Pemahaman.parse(Q)', ctx);
  };

  /** Tokenisasi via `Pengetahuan.tokens` → array string (outer-realm). */
  const tokens = (q) => {
    ctx.Q = q;
    const arr = vm.runInContext('Pengetahuan.tokens(Q)', ctx);
    return Array.from(arr);   // VM array → outer array (primitive strings)
  };

  return { ctx, mem, ask, parse, tokens };
}

/* ═══════════════════════════════════════════════════════════
 * 3. TEST RUNNER
 * ═══════════════════════════════════════════════════════════ */

const state = {
  lulus: 0,
  gagal: 0,
  daftarGagal: []
};

const cocokFilter = nama =>
  !CLI.filter || nama.toLowerCase().includes(CLI.filter.toLowerCase());

/**
 * Definisikan & jalankan satu test.
 * Kalau namanya tidak cocok dengan `--filter`, skip (tidak dihitung).
 */
function uji(nama, fn) {
  if (!cocokFilter(nama)) return;

  try {
    fn();
    state.lulus++;
    console.log('ok  ' + nama);
  } catch (e) {
    state.gagal++;
    state.daftarGagal.push(nama);
    console.error('GAGAL ' + nama);
    const msg = (e && e.message) ? e.message : String(e);
    console.error('  ' + msg.split('\n').join('\n  '));
    if (CLI.verbose && e && e.stack) {
      console.error(e.stack.split('\n').slice(1).join('\n'));
    }
    if (CLI.bail) {
      console.log('\nBail: berhenti setelah gagal pertama.');
      prosesSelesai();
      process.exit(1);
    }
  }
}

/** Cetak header bagian (hanya kalau tidak --filter). */
function bagian(judul) {
  if (CLI.filter) return;
  console.log('\n── ' + judul + ' ──');
}

/* ═══════════════════════════════════════════════════════════
 * 4. TEST CASES
 * ═══════════════════════════════════════════════════════════ */

bagian('Stemming & tokenisasi');

uji('Stemming tidak merusak kata leksikal dan mengenali bentuk kata umum', () => {
  const n = baru();
  assert.deepEqual(
    n.tokens('masalah jumlah terjemahkan membandingkan memahami'),
    ['masalah', 'jumlah', 'terjemah', 'banding', 'paham']
  );
  assert.equal(n.ask('Apa perbedaan masalah dan jumlah', 1).via, 'pengetahuan');
});

bagian('Instruksi — rencana, ringkasan, terjemahan');

uji('Rencana belajar dibaca sebagai instruksi dengan durasi dan prioritas', () => {
  const r = baru().ask(
    'Buatkan rencana belajar selama 30 hari, fokus kualitas bukan kecepatan, '
    + 'sertakan target harian dan evaluasi mingguan.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /durasi: 30 hari/);
  assert.match(r.jawab, /target harian/);
  assert.match(r.jawab, /evaluasi mingguan/);
  assert.match(r.jawab, /kualitas dan ketelitian lebih penting daripada kecepatan/);
  assert.match(r.jawab, /Bidang atau materi apa/);
});

uji('Ringkasan dokumen mengenali jumlah, audiens, bahasa, dan bahan yang hilang', () => {
  const r = baru().ask(
    'Tolong ringkas dokumen ini menjadi 5 poin untuk anak SMA, '
    + 'jangan hilangkan angka penting, bahasa sederhana.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /jumlah: 5 poin/);
  assert.match(r.jawab, /audiens: anak SMA/i);
  assert.match(r.jawab, /pertahankan angka, tanggal, nilai/);
  assert.match(r.jawab, /Lampirkan dokumen/);
});

uji('Permintaan terjemahan tidak mengarang teks sumber', () => {
  const r = baru().ask(
    'Terjemahkan ke bahasa Jepang kasual, pertahankan maksud, jangan terlalu formal.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /bahasa jepang/i);
  assert.match(r.jawab, /gaya bahasa: kasual/);
  assert.match(r.jawab, /hindari gaya yang terlalu formal/);
  assert.match(r.jawab, /Kirim teks atau kalimat/);
  assert.doesNotMatch(r.jawab, /gaya bahasa: formal\./);
});

bagian('Instruksi — analisis, pembandingan, pemilihan');

uji('Analisis kasus meminta isi kasus sebelum menarik kesimpulan', () => {
  const r = baru().ask(
    'Analisis masalah ini dari sisi ekonomi, psikologi, dan sosial. '
    + 'Bedakan fakta, asumsi, dan opini.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /perspektif: ekonomi, psikologi, sosial/);
  assert.match(r.jawab, /pisahkan fakta, asumsi, dan opini/);
  assert.match(r.jawab, /Ceritakan kasus atau masalah/);
});

uji('Pembandingan dua konsep tetap memakai materi dan tidak memilih pemenang sembarangan', () => {
  const r = baru().ask(
    'Bandingkan inflasi dan obligasi, jangan pilih pemenang tanpa kriteria.',
    2
  );
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /Inflasi:/);
  assert.match(r.jawab, /Obligasi:/);
  assert.doesNotMatch(r.jawab, /pemenang adalah/i);
});

uji('Permintaan memilih yang lebih baik tanpa kriteria meminta klarifikasi', () => {
  const r = baru().ask('Bandingkan A dan B, mana yang lebih baik?', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /kriteria yang digunakan/);
});

uji('Pertanyaan definisi dengan permintaan contoh tetap mencari topik inti', () => {
  const r = baru().ask(
    'Jelaskan secara mendalam apa itu korelasi dan berikan contoh sederhana.',
    2
  );
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /Korelasi menggambarkan/);
  assert.match(r.jawab, /kamu meminta contoh/);
  assert.ok(r.jejak.some(x => /Kedalaman yang diminta: mendalam/.test(x)));
});

uji('Permintaan memahami topik diarahkan ke pencarian pengetahuan, bukan diringkas sebagai instruksi', () => {
  const s = baru().parse('Bantu aku memahami topik ekonomi makro secara mendalam dengan contoh sederhana.');
  assert.equal(s.pertanyaan, true);
  assert.equal(s.tugas, false);
  assert.match(s.query, /ekonomi makro/i);
});

uji('Permintaan memilih produk meminta konteks penting sebelum rekomendasi', () => {
  const s = baru().parse('Bantu aku pilih laptop yang cocok.');
  assert.equal(s.aksi, 'pilih');
  assert.ok(s.missing.some(x => /kebutuhan penggunaan, anggaran/i.test(x)));
});

uji('Perbandingan menangkap aspek sebagai kriteria, bukan mengira itu sumber', () => {
  const s = baru().parse(
    'Bandingkan dua laptop berdasarkan harga, performa, daya tahan baterai, '
    + 'dan kemudahan servis. Jangan pilih pemenang jika datanya kurang.'
  );
  assert.ok(s.kriteria.some(x => /harga, performa, daya tahan baterai/i.test(x)));
  assert.equal(s.sumber.length, 0);
  assert.ok(s.missing.some(x => /model spesifik/i.test(x)));
});

uji('Kriteria perbandingan tidak tercampur dengan sumber dan topik kedua tetap utuh', () => {
  const s = baru().parse(
    'Bandingkan Jepang dan Jerman dari segi gaji, biaya hidup, pajak, '
    + 'dan peluang kerja. Gunakan sumber resmi.'
  );
  assert.match(s.topik, /Jepang dan Jerman/i);
  assert.ok(s.kriteria.some(x => /gaji, biaya hidup, pajak/i.test(x)));
  assert.ok(s.sumber.some(x => /sumber resmi/i.test(x)));
  assert.equal(s.batasan.some(x => /gaya bahasa: formal/i.test(x)), false);
});

bagian('Konjungsi — memisah atau menyatukan pertanyaan');

uji('Konjungsi yang menyambung konsep tidak otomatis memecah pertanyaan', () => {
  const r = baru().ask('Apa itu buah serta sayur?', 2);
  assert.ok(!r.jejak.some(x => /Memecah menjadi 2 pertanyaan/.test(x)));
});

uji('Konjungsi diikuti pertanyaan baru memecah tugas secara benar', () => {
  const r = baru().ask('Apa itu buah serta apa itu sayur?', 2);
  assert.ok(r.jejak.some(x => /Memecah menjadi 2 pertanyaan/.test(x)));
  assert.match(r.jawab, /buah/i);
  assert.match(r.jawab, /sayur/i);
});

uji('Pertanyaan perbandingan konsep yang memakai kata kerja tidak berubah menjadi tugas', () => {
  const n = baru();
  const q = 'Apa beda memeriksa identitas pengguna dan memberi hak akses?';
  const s = n.parse(q);
  assert.equal(s.pertanyaan, true);
  assert.equal(s.tugas, false);
  assert.equal(s.aksi, '');
  assert.equal(s.rangkaianAksi.length, 0);
  assert.match(n.ask(q, 2).jawab, /autentikasi|otorisasi/i);
});

bagian('Bank pengetahuan baru');

uji('Bank pengetahuan baru dapat ditemukan langsung', () => {
  const n = baru();
  assert.match(n.ask('Apa itu pemahaman instruksi', 1).jawab, /tujuan, tindakan yang diminta, objek tugas/);
  assert.match(n.ask('Apa itu kriteria penerimaan', 1).jawab, /kondisi yang harus dipenuhi/);
});

uji('Bank 00025 memperluas logika, statistik, ekonomi, bahasa, software, dan belajar', () => {
  const n = baru();
  assert.match(n.ask('Apa perbedaan syarat perlu dan syarat cukup', 1).jawab, /harus ada|menjamin hasil/i);
  assert.match(n.ask('Apa itu paradoks Simpson', 1).jawab, /kelompok/i);
  assert.match(n.ask('Apa perbedaan likuiditas dan solvabilitas', 1).jawab, /jangka pendek|jangka panjang/i);
  assert.match(n.ask('Apa perbedaan sintaksis, semantik, dan pragmatik', 1).jawab, /konteks/i);
  assert.match(n.ask('Apa itu API', 1).jawab, /antarmuka/i);
  assert.match(n.ask('Apa perbedaan analisis, evaluasi, dan audit', 1).jawab, /tujuan, kriteria/i);
});

uji('Materi lintas topik menjelaskan hubungan sistem dan batas kesimpulan', () => {
  const n = baru();
  assert.match(n.ask('Apa itu reinforcing feedback loop', 1).jawab, /memperkuat arah perubahan/);
  assert.match(n.ask('Apa perbedaan risiko dan ketidakpastian', 1).jawab, /peluang/);
  assert.match(n.ask('Apa perbedaan training dan inference pada AI', 1).jawab, /melatih ulang/);
  assert.match(n.ask('Apa itu rujukan anaforis dalam percakapan', 1).jawab, /itu/);
});

uji('Parafrasa alami menemukan materi mendalam lintas bidang', () => {
  const n = baru();
  assert.match(n.ask('Gimana cara menggunakan metakognisi saat belajar', 2).jawab, /siklus yang dapat diulang/i);
  assert.match(n.ask('Jelaskan data leakage dalam AI', 2).jawab, /informasi yang seharusnya tidak tersedia/i);
  assert.match(n.ask('Bantu aku memahami sebab akibat', 2).jawab, /Korelasi menunjukkan/i);
  assert.match(n.ask('Apa itu umpan balik negatif', 2).jawab, /menahan perubahan/i);
});

uji('Topik analisis, ekonomi, politik, dan teknologi baru dapat ditemukan', () => {
  const n = baru();
  assert.match(n.ask('Apa itu analisis hipotesis bersaing', 1).jawab, /beberapa penjelasan/i);
  assert.match(n.ask('Apa perbedaan hard power dan soft power', 1).jawab, /daya tarik/i);
  assert.match(n.ask('Bagaimana kebijakan fiskal berbeda dari kebijakan moneter', 1).jawab, /pajak, belanja/i);
  assert.match(n.ask('Apa perbedaan enkripsi dan hashing', 1).jawab, /satu arah/i);
});

uji('Parafrasa beberapa istilah sekaligus tetap menemukan konsep bahasa yang tepat', () => {
  const n = baru();
  assert.match(n.ask('Apa perbedaan susunan kalimat, arti, dan konteks ujaran?', 2).jawab, /sintaksis|pragmatik|semantik/i);
  assert.match(n.ask('Apa maksud variabel pembaur?', 2).jawab, /variabel pembaur atau perancu/i);
  assert.match(n.ask('Mengapa nilai ekstrem cenderung mendekati rata-rata?', 2).jawab, /regresi menuju rata-rata/i);
});

uji('Materi ekonomi makro menjelaskan kerangka dan contoh hubungan agregat', () => {
  const r = baru().ask(
    'Bantu aku memahami topik ekonomi makro secara mendalam dengan contoh sederhana.',
    2
  );
  assert.match(r.jawab, /perekonomian secara agregat/i);
  assert.match(r.jawab, /Contoh:/i);
  assert.doesNotMatch(r.jawab, /Catatan: kamu meminta contoh/i);
  const n = baru();
  assert.match(n.ask('Apa itu permintaan agregat?', 1).jawab, /konsumsi rumah tangga, investasi, belanja pemerintah/i);
  assert.match(n.ask('Apa itu pengganda fiskal?', 1).jawab, /tidak tetap/i);
});

uji('Pertanyaan definisi yang memakai "apa itu" tidak salah dianggap rujukan kabur', () => {
  const r = baru().ask('Apa itu bias seleksi?', 2);
  assert.notEqual(r.via, 'instruksi');
  assert.match(r.jawab, /bias|sampel|pemilihan/i);
});

uji('Pertanyaan dengan pengaruh bunga berbunga tidak tertukar dengan suku bunga umum', () => {
  const r = baru().ask('Apa pengaruh bunga berbunga?', 2);
  assert.match(r.jawab, /bunga majemuk|bunga berbunga/i);
  assert.match(r.jawab, /ikut menjadi dasar perhitungan bunga/i);
});

uji('Awalan sopan "bisa jelaskan" tetap dikenali sebagai pertanyaan konsep', () => {
  const r = baru().ask('Bisa jelaskan apa itu bias seleksi?', 2);
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /bias seleksi/i);
  assert.doesNotMatch(r.jawab, /rujukan yang dimaksud/i);
});

bagian('Preferensi & meta');

uji('Preferensi klarifikasi tersimpan secara lokal', () => {
  const n = baru();
  const r = n.ask('Jangan langsung jawab. Tanyakan dulu kalau ada bagian yang ambigu.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /minta klarifikasi/);
  assert.ok(n.mem.has('nara-pemahaman-v1'));
});

uji('Preferensi global dengan kata kerja tidak disalahartikan sebagai tugas tanpa objek', () => {
  const n = baru();
  const r = n.ask('Mulai sekarang, jelaskan secara mendalam dan jangan menebak.', 1);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /pembahasan mendalam/);
  assert.ok(n.mem.has('nara-pemahaman-v1'));
  const p = n.ask('preferensi kerja', 1);
  assert.match(p.jawab, /mendalam/);
  assert.match(p.jawab, /tidak mengarang/);
});

uji('Preferensi pembahasan mendalam memengaruhi pemecahan pertanyaan pada tingkat Sedang', () => {
  const n = baru();
  n.ask('Selalu bahas lebih mendalam.', 1);
  const r = n.ask('Apa itu inflasi? Apa itu suku bunga?', 1);
  assert.ok(r.jejak.some(x => /Memecah menjadi 2 pertanyaan/.test(x)));
});

uji('Preferensi gaya tanpa emoji dan bahasa formal disimpan tanpa dianggap tugas isi', () => {
  const n = baru();
  const r = n.ask('Tolong jangan menyertakan emoji, dan jawab dalam bahasa Indonesia yang formal.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /tidak menggunakan emoji/i);
  assert.match(r.jawab, /bahasa formal/i);
  assert.doesNotMatch(r.jawab, /🌸|🌷/);
  assert.ok(n.mem.has('nara-pemahaman-v1'));
});

uji('Instruksi terakhir menyimpan lebih dari sekadar kata kerja dan topik', () => {
  const n = baru();
  n.ask(
    'Audit alur kerja tim dengan fokus pada proses onboarding. '
    + 'Gunakan hanya sumber primer; pastikan setiap temuan dapat ditelusuri '
    + 'agar rekomendasi dapat diuji. Jangan menebak.',
    2
  );
  const r = n.ask('instruksi terakhir', 1);
  assert.match(r.jawab, /Tujuan:/);
  assert.match(r.jawab, /Sumber:/);
  assert.match(r.jawab, /Kriteria:/);
  assert.match(r.jawab, /Larangan:/);
});

/* ▶ LANJUT KE BAGIAN 2 ⬇ */

bagian('Rangkaian aksi & pemetaan tindakan');

uji('Kata kerja berimbuhan dan beberapa tindakan dipetakan sesuai urutan', () => {
  const s = baru().parse(
    'Menganalisis dua skenario, lalu membandingkan risiko dan membuat matriks keputusan.'
  );
  assert.equal(s.aksi, 'analisis');
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['analisis', 'banding', 'buat']
  );
  assert.equal(s.topik, 'dua skenario');
  assert.ok(s.tugas);
});

uji('Larangan yang menghubungkan beberapa tindakan tidak dianggap sebagai perintah positif', () => {
  const s = baru().parse('Jangan menganalisis atau membandingkan dulu.');
  assert.equal(s.aksi, '');
  assert.equal(s.tugas, true);
  assert.ok(s.larangan.some(x => /jangan menganalisis/i.test(x)));
});

uji('Instruksi membuat analisis tidak salah dihitung sebagai dua tindakan', () => {
  const s = baru().parse('Buatkan analisis SWOT dalam tabel, maksimal 700 kata, untuk pemula.');
  assert.deepEqual(Array.from(s.rangkaianAksi, x => x.id), ['buat']);
  assert.equal(s.format.includes('tabel'), true);
  assert.ok(s.batasan.some(x => /batas atas: 700 kata/i.test(x)));
});

uji('Rencana belajar menangkap alokasi harian, frekuensi mingguan, prioritas, dan evaluasi', () => {
  const s = baru().parse(
    'Buat rencana belajar bahasa Jepang selama 45 hari dengan 90 menit per hari, '
    + '6 hari seminggu. Prioritaskan dokkai dan kanji, evaluasi tiap minggu.'
  );
  assert.ok(s.batasan.some(x => /durasi: 45 hari/i.test(x)));
  assert.ok(s.batasan.some(x => /alokasi harian: 90 menit per hari/i.test(x)));
  assert.ok(s.batasan.some(x => /frekuensi: 6 hari per minggu/i.test(x)));
  assert.ok(s.cakupan.some(x => /prioritas topik: dokkai dan kanji/i.test(x)));
  assert.ok(s.batasan.some(x => /evaluasi mingguan/i.test(x)));
  assert.deepEqual(Array.from(s.rangkaianAksi, x => x.id), ['buat']);
});

uji('Rangkaian identifikasi, evaluasi, dan peringkasan dibaca sesuai urutan', () => {
  const s = baru().parse(
    'Jangan buat kesimpulan dulu, tapi identifikasi semua asumsi, '
    + 'evaluasi kualitas sumber, lalu rangkum temuan.'
  );
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['identifikasi', 'analisis', 'ringkas']
  );
  assert.ok(s.larangan.some(x => /jangan buat kesimpulan/i.test(x)));
});

uji('Tindakan lanjutan setelah klausa perbandingan tetap dikenali', () => {
  const s = baru().parse('Jelaskan perbedaan dua konsep ini, lalu rangkum dalam tabel.');
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['jelas', 'ringkas']
  );
  assert.equal(s.format.includes('tabel'), true);
});

uji('Larangan dan syarat bersyarat tidak menghapus urutan tindakan', () => {
  const s = baru().parse(
    'Jangan ubah bagian CSS. Periksa bug pada fungsi login, '
    + 'lalu perbaiki hanya jika akar masalahnya jelas. Sertakan pengujian regresi.'
  );
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['analisis', 'ubah', 'beri']
  );
  assert.ok(s.larangan.some(x => /jangan ubah bagian css/i.test(x)));
  assert.ok(s.kriteria.some(x => /syarat: akar masalahnya jelas/i.test(x)));
  assert.ok(s.kriteria.some(x => /pengujian regresi/i.test(x)));
});

uji('Instruksi pencarian majemuk menangkap tindakan, jumlah, kebaruan, dan format', () => {
  const s = baru().parse(
    'Cari 5 penelitian terbaru tentang dampak AI pada pendidikan, '
    + 'bandingkan metodologi dan keterbatasannya, lalu rangkum dalam tabel.'
  );
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['cari', 'banding', 'ringkas']
  );
  assert.ok(s.batasan.some(x => /jumlah: 5 penelitian/i.test(x)));
  assert.ok(s.batasan.some(x => /terbaru/i.test(x)));
  assert.ok(s.format.includes('tabel'));
});

uji('Membaca bahan terlampir lalu merangkum dipetakan sebagai dua tahap', () => {
  const s = baru().parse('Pelajari dokumen terlampir, lalu rangkum menjadi 5 poin.');
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['ajar', 'ringkas']
  );
  assert.ok(s.batasan.some(x => /jumlah: 5 poin/i.test(x)));
  assert.equal(s.missing.length, 0);
});

bagian('Larangan & kontras');

uji('Larangan awal tidak menelan tugas positif setelah kata kontras', () => {
  const s = baru().parse('Jangan mengarang, tapi analisis informasi ini dari berbagai sisi.');
  assert.equal(s.aksi, 'analisis');
  assert.ok(s.tugas);
  assert.equal(s.metaOnly, false);
  assert.ok(s.larangan.some(x => /jangan mengarang/i.test(x)));
});

uji('Larangan tanpa kata kerja positif tetap dipahami sebagai batasan instruksi', () => {
  const r = baru().ask('Jangan membuat kesimpulan sebelum data diperiksa.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /Batasan atau kondisi yang harus diikuti/);
  assert.match(r.jawab, /Jangan membuat kesimpulan/);
});

uji('Kata negatif pada format dan batasan tidak dianggap sebagai permintaan positif', () => {
  const s = baru().parse('Bukan minta ringkasan. Aku ingin kamu menjelaskan isi dokumen ini secara bertahap.');
  assert.equal(s.format.includes('ringkasan'), false);
  assert.ok(s.larangan.some(x => /bukan minta ringkasan/i.test(x)));
  assert.ok(s.missing.length > 0);
});

uji('Kata benda topik tidak salah dibaca sebagai tindakan lanjutan', () => {
  const s = baru().parse('Jelaskan perbedaan analisis dan evaluasi.');
  assert.equal(s.aksi, 'jelas');
  assert.equal(s.aksiTambahan.length, 0);
  assert.equal(s.tugas, false);
});

uji('Kata benda dalam daftar konsep tidak dibaca sebagai tindakan kerja', () => {
  const s = baru().parse(
    'Analisis, evaluasi, dan audit merupakan konsep berbeda. Jelaskan perbedaan ketiganya.'
  );
  assert.deepEqual(Array.from(s.rangkaianAksi, x => x.id), ['jelas']);
  assert.equal(s.pertanyaan, true);
  assert.equal(s.tugas, false);
});

uji('Jangan lupa adalah pengingat positif, bukan larangan tindakan', () => {
  const s = baru().parse('Jangan lupa untuk menambahkan sumber dan menguji hasilnya.');
  assert.deepEqual(
    Array.from(s.rangkaianAksi, x => x.id),
    ['beri', 'analisis']
  );
  assert.ok(!s.larangan.some(x => /jangan lupa/i.test(x)));
  assert.equal(s.tugas, true);
});

bagian('Ruang lingkup, kriteria, dan batasan');

uji('Instruksi memetakan ruang lingkup, sumber, tujuan, kriteria, dan larangan', () => {
  const s = baru().parse(
    'Audit alur kerja tim dengan fokus pada proses onboarding. '
    + 'Gunakan hanya sumber primer; pastikan setiap temuan dapat ditelusuri '
    + 'agar rekomendasi dapat diuji. Jangan menebak.'
  );
  assert.equal(s.aksi, 'analisis');
  assert.match(s.topik, /alur kerja tim/i);
  assert.ok(s.cakupan.some(x => /proses onboarding/i.test(x)));
  assert.ok(s.sumber.some(x => /primer/i.test(x)));
  assert.ok(s.kriteria.some(x => /setiap temuan dapat ditelusuri/i.test(x)));
  assert.match(s.tujuan, /rekomendasi dapat diuji/i);
  assert.ok(s.larangan.some(x => /jangan menebak/i.test(x)));
});

uji('Kriteria materi mempertahankan semua unsur yang diminta', () => {
  const s = baru().parse(
    'Kembangkan materi ekonomi dasar untuk siswa SMA, minimal 12 topik. '
    + 'Setiap topik harus punya definisi, contoh, dan satu miskonsepsi umum.'
  );
  assert.ok(s.batasan.some(x => /batas bawah: 12 topik/i.test(x)));
  assert.ok(s.batasan.some(x => /audiens: siswa sma/i.test(x)));
  assert.ok(s.kriteria.some(x => /definisi, contoh, dan satu miskonsepsi umum/i.test(x)));
});

uji('Fokus pada keamanan tidak terpotong menjadi kata yang salah', () => {
  const s = baru().parse('Audit sistem ini. Fokus pada keamanan dan stabilitas. Jangan mengubah file.');
  assert.ok(s.cakupan.some(x => /keamanan dan stabilitas/i.test(x)));
  assert.ok(s.larangan.some(x => /jangan mengubah file/i.test(x)));
});

uji('Sumber file yang diunggah dikenali sebagai dasar yang diminta', () => {
  const s = baru().parse(
    'Buat analisis berdasarkan data dari file yang kuunggah. '
    + 'Jangan menebak bagian yang tidak tersedia.'
  );
  assert.ok(s.sumber.some(x => /file yang kuunggah/i.test(x)));
  assert.equal(s.missing.length, 0);
  assert.ok(s.larangan.some(x => /jangan menebak/i.test(x)));
});

uji('Hubungan tujuan, kondisi, urutan, dan kontras dicatat sebagai relasi berbeda', () => {
  const s = baru().parse(
    'Audit proses sebelum rilis agar hasil stabil, '
    + 'tetapi jangan ubah file jika belum diuji.'
  );
  assert.ok(s.relasi.some(x => /tujuan atau hasil yang diharapkan: hasil stabil/i.test(x)));
  assert.ok(s.relasi.some(x => /kondisi atau pengecualian/i.test(x)));
  assert.ok(s.relasi.some(x => /hubungan urutan atau waktu/i.test(x)));
  assert.ok(s.relasi.some(x => /kontras atau pembatasan/i.test(x)));
  assert.match(s.topik, /proses sebelum rilis agar hasil stabil$/i);
});

bagian('Rujukan & klarifikasi');

uji('Rujukan kata tunjuk yang belum memiliki konteks memicu klarifikasi', () => {
  const r = baru().ask(
    'Jelaskan teori ini dari perspektif sejarah, ekonomi, dan psikologi, '
    + 'kemudian simpulkan apa yang didukung bukti dan apa yang masih spekulatif.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rujukan yang dimaksud/i);
});

uji('Kata tunjuk tanpa konteks meminta klarifikasi, termasuk pada pertanyaan singkat', () => {
  const n = baru();
  const r = n.ask('Jelaskan ini.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rujukan yang dimaksud/i);
  const s = n.parse('Pelajari topik ini, kemudian buatkan latihan.');
  assert.ok(s.missing.some(x => /rujukan yang dimaksud/i.test(x)));
});

uji('Rujukan ketiganya diselesaikan dari daftar konsep pada kalimat sebelumnya', () => {
  const n = baru();
  const q = 'Analisis, evaluasi, dan audit merupakan konsep berbeda. Jelaskan perbedaan ketiganya.';
  const s = n.parse(q);
  assert.match(s.query, /perbedaan analisis, evaluasi, dan audit/i);
  assert.equal(n.ask(q, 2).via, 'pengetahuan');
});

uji('Sumber terjemahan setelah titik dua dikenali sebagai bahan yang tersedia', () => {
  const s = baru().parse('Terjemahkan kalimat ini ke bahasa Jepang: Aku sedang belajar.');
  assert.equal(s.aksi, 'terjemah');
  assert.equal(s.topik, 'Aku sedang belajar.');
  assert.equal(s.missing.length, 0);
});

uji('Permintaan contoh tidak berubah menjadi tindakan kerja terpisah', () => {
  const s = baru().parse('Jelaskan metakognisi dan sebutkan contoh sederhana.');
  assert.deepEqual(Array.from(s.rangkaianAksi, x => x.id), ['jelas']);
  assert.equal(s.tugas, false);
  assert.ok(s.tambahan.includes('contoh'));
});

uji('Ringkasan dari dokumen yang belum disertakan meminta bahan sumber', () => {
  const r = baru().ask(
    'Buatkan ringkasan 5 poin dari dokumen berikut, jangan hilangkan angka penting.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /dokumen atau teks sumber/i);
});

uji('Analisis yang hanya menyebut jumlah skenario meminta isi kedua skenario', () => {
  const r = baru().ask('Menganalisis dua skenario, lalu membandingkan risikonya.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rincian skenario/);
});

bagian('Konteks & tindak lanjut');

uji('Konteks tugas bertahan saat pengguna menambahkan kebutuhan pada giliran berikutnya', () => {
  const n = baru();
  n.ask(
    'Buat rencana belajar bahasa Jepang selama 30 hari, 90 menit per hari, dalam bentuk daftar.',
    2
  );
  const r = n.ask('Tambahkan target harian dan evaluasi mingguan.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rencana belajar bahasa Jepang/i);
  assert.match(r.jawab, /durasi: 30 hari/i);
  assert.match(r.jawab, /target harian/i);
  assert.match(r.jawab, /evaluasi mingguan/i);
  assert.match(r.jawab, /digabungkan dengan instruksi tugas sebelumnya/i);
});

uji('Perubahan pada batas yang sama menggantikan nilai lama, bukan menggandakannya', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  n.ask('Ubah durasi menjadi 45 hari.', 2);
  const p = n.ask('instruksi terakhir', 1);
  assert.match(p.jawab, /durasi: 45 hari/i);
  assert.doesNotMatch(p.jawab, /durasi: 30 hari/i);
});

uji('Jawaban singkat untuk pertanyaan klarifikasi melengkapi konteks tugas', () => {
  const n = baru();
  n.ask('Buat rencana belajar selama 30 hari.', 2);
  const r = n.ask('Bahasa Jepang', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rencana belajar — Bahasa Jepang/i);
  assert.doesNotMatch(r.jawab, /bidang atau materi apa/i);
});

uji('Pertanyaan baru tidak mewarisi topik tugas sebelumnya secara keliru', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const r = n.ask('Apa itu API?', 2);
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /antarmuka/i);
  assert.doesNotMatch(r.jawab, /rencana belajar bahasa Jepang/i);
});

uji('Perintah lupakan konteks juga menghapus konteks instruksi tugas aktif', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  n.ask('lupakan konteks', 1);
  const r = n.ask('instruksi terakhir', 1);
  assert.match(r.jawab, /belum ada instruksi kerja yang tersimpan/i);
});

uji('Rangkaian revisi bertahap mempertahankan konteks dan mengganti batas yang diperbarui', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  n.ask('untuk pemula', 2);
  n.ask('ubah format menjadi tabel', 2);
  const r = n.ask('ubah durasi menjadi 45 hari', 2);
  assert.match(r.jawab, /rencana belajar bahasa Jepang/i);
  assert.match(r.jawab, /bentuk keluaran: tabel/i);
  assert.match(r.jawab, /durasi: 45 hari/i);
  assert.match(r.jawab, /audiens: pemula/i);
  assert.doesNotMatch(r.jawab, /durasi: 30 hari|masih dibutuhkan/i);
  const p = n.ask('instruksi terakhir', 1);
  assert.match(p.jawab, /durasi: 45 hari/i);
  assert.match(p.jawab, /format: tabel/i);
});

uji('Permintaan elaborasi singkat mewarisi topik tugas yang sedang dibahas', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const r = n.ask('Jelaskan lebih detail.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rencana belajar bahasa Jepang/i);
  assert.match(r.jawab, /tindakan lanjutan.*menjelaskan/i);
  assert.match(r.jawab, /kedalaman: mendalam/i);
  assert.match(r.jawab, /digabungkan dengan instruksi tugas sebelumnya/i);
});

uji('Pertanyaan aspek lanjutan memakai konteks topik sebelumnya', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const r = n.ask('Bagaimana dengan risikonya?', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /rencana belajar bahasa Jepang/i);
  assert.match(r.jawab, /menelaah aspek lanjutan/i);
});

uji('Elaborasi dengan topik baru yang eksplisit tidak mewarisi tugas lama', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const r = n.ask('Jelaskan lebih detail tentang fotosintesis.', 2);
  assert.notEqual(r.via, 'instruksi');
  assert.doesNotMatch(r.jawab, /rencana belajar bahasa Jepang/i);
});

uji('Permintaan lanjutkan dan contoh tambahan dikenali sebagai tindak lanjut', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  assert.match(n.ask('Lanjutkan ke bagian berikutnya.', 2).jawab, /melanjutkan bagian berikutnya/i);
  assert.match(n.ask('Berikan contoh lagi.', 2).jawab, /memberikan contoh tambahan/i);
  assert.match(n.ask('instruksi terakhir', 1).jawab, /rencana belajar bahasa Jepang/i);
});

uji('Konteks tugas bertahan setelah aplikasi dimuat ulang', () => {
  const mem = new Map();
  const sesiPertama = baru(mem);
  sesiPertama.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const sesiBaru = baru(mem);
  const r = sesiBaru.ask('ubah format menjadi tabel', 2);
  assert.match(r.jawab, /rencana belajar bahasa Jepang/i);
  assert.match(r.jawab, /durasi: 30 hari/i);
  assert.match(r.jawab, /bentuk keluaran: tabel/i);
  assert.match(r.jawab, /digabungkan dengan instruksi tugas sebelumnya/i);
});

uji('Perintah ganti topik mengganti objek lama tanpa menghapus struktur tugas', () => {
  const n = baru();
  n.ask('Buat rencana belajar bahasa Jepang selama 30 hari.', 2);
  const r = n.ask('ganti topik menjadi matematika', 2);
  assert.match(r.jawab, /Objek\/topik yang kutangkap: matematika/i);
  assert.doesNotMatch(r.jawab, /bahasa Jepang/i);
  assert.match(r.jawab, /durasi: 30 hari/i);
});

bagian('Konflik & resolusi');

uji('Kontradiksi jumlah dan kewajiban menyertakan unsur ditandai sebelum tugas diteruskan', () => {
  const r = baru().ask(
    'Buat laporan tepat 5 paragraf dan maksimal 3 paragraf. '
    + 'Sertakan contoh, tetapi jangan sertakan contoh.',
    2
  );
  assert.equal(r.via, 'instruksi');
  assert.match(
    r.jawab,
    /jumlah yang diminta tidak konsisten|Jumlah tepat 5 paragraf melampaui batas maksimum 3 paragraf/i
  );
  assert.match(r.jawab, /bertentangan dengan larangan/i);
  assert.match(r.jawab, /Tulis arahan penggantinya/i);
});

uji('Jawaban atas konflik memperbarui arahan dan menghapus larangan yang dipilih untuk dibatalkan', () => {
  const n = baru();
  n.ask(
    'Buat laporan tepat 5 paragraf dan maksimal 3 paragraf. '
    + 'Sertakan contoh, tetapi jangan sertakan contoh.',
    2
  );
  const r = n.ask('3 paragraf, tetap sertakan contoh.', 2);
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /jumlah: 3 paragraf/i);
  assert.match(r.jawab, /wajib disertakan: contoh/i);
  assert.doesNotMatch(r.jawab, /Larangan\/pengecualian:.*contoh/i);
  assert.doesNotMatch(r.jawab, /Arahan yang perlu diselaraskan/i);
});

uji('Pengingat positif jangan lupa tidak dianggap bertentangan dengan kewajiban menyertakan', () => {
  const s = baru().parse('Jangan lupa untuk menambahkan contoh dan mencantumkan sumber.');
  assert.equal(s.konflik.length, 0);
  assert.ok(s.tugas);
});

bagian('Bobot istilah & pencarian');

uji('Bobot istilah lebih membedakan konsep khusus daripada kata umum', () => {
  const n = baru();
  n.ctx.W1 = 'perancu';
  n.ctx.W2 = 'digital';
  const khusus = vm.runInContext('Pengetahuan.frekuensiIstilah(W1)', n.ctx);
  const umum = vm.runInContext('Pengetahuan.frekuensiIstilah(W2)', n.ctx);
  assert.ok(khusus > 0);
  assert.ok(khusus < umum);
  const peringkat = vm.runInContext(
    "Pengetahuan.peringkat('apa itu variabel pembaur perancu', 5, 0.2)",
    n.ctx
  );
  assert.ok(peringkat.length > 0);
  assert.ok(peringkat.some(x => /perancu|pembaur/i.test(x.q || x.a || '')));
});

/* ═══════════════════════════════════════════════════════════
 * 5. SUMMARY
 * ═══════════════════════════════════════════════════════════ */

function prosesSelesai() {
  const total = state.lulus + state.gagal;
  const mode = CLI.filter ? ' (filter: "' + CLI.filter + '", ' + total + ' match)' : '';
  console.log('\n' + state.lulus + ' uji lulus' + (state.gagal ? ', ' + state.gagal + ' gagal' : '') + mode);

  if (state.gagal) {
    console.log('\nTest yang gagal:');
    for (const n of state.daftarGagal) console.log('  • ' + n);
    process.exitCode = 1;
  }
}

// Kalau --filter dipakai tapi tidak ada yang match, beri warning.
if (CLI.filter && state.lulus + state.gagal === 0) {
  console.log('Tidak ada test yang cocok dengan filter: "' + CLI.filter + '"');
  process.exitCode = 1;
} else {
  prosesSelesai();
}