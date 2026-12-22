/* Uji otomatis Nara.ai — verifikasi bank pengetahuan, konteks percakapan, memori,
 * matematika, logika nilai, dan parsing OCR.
 *
 * Jalankan: node uji-nara.js [--filter=<pola>] [--bail] [--verbose]
 * Atau lewat: npm test
 *
 * Flag:
 *   --filter=<pola>  Hanya jalankan section yang namanya mengandung pola (case-insensitive).
 *   --bail           Berhenti setelah section gagal pertama.
 *   --verbose / -v   Tampilkan stack trace error saat section gagal.
 *
 * ⚠️ Beberapa section bersifat stateful: butuh hasil section sebelumnya.
 *   (Memori, Logika, Statistik/Catatan saling bergantung; Konteks butuh
 *   pertanyaan topik dulu; Logika nilai butuh `apel = 12` sebelum
 *   `3 apel + 2 apel`.) Kalau pakai --filter, jalankan berurutan atau
 *   pilih section yang memang mandiri.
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
  excludeFromLoad: new Set(['js/app.js'])
});

const CLI = Object.freeze({
  filter: (process.argv.find(a => a.startsWith('--filter=')) || '').slice(9),
  bail: process.argv.includes('--bail'),
  verbose: process.argv.includes('--verbose') || process.argv.includes('-v')
});

/* ═══════════════════════════════════════════════════════════
 * 1. LOAD SCRIPT LIST DARI index.html
 * ═══════════════════════════════════════════════════════════ */

/** Ambil semua path `<script src="...">` — termasuk yang punya atribut lain. */
function ekstrakScripts(html) {
  const out = [];
  for (const m of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g)) {
    out.push(m[1]);
  }
  return out;
}

const read = rel => fs.readFileSync(path.join(CONFIG.root, rel), 'utf8');
const html = read('index.html');
const scripts = ekstrakScripts(html).filter(s => !CONFIG.excludeFromLoad.has(s));

// Cache isi script — hindari baca ulang per load.
const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) scriptCache.set(src, read(src));
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. CONTEXT VM — satu context, dipakai semua section
 * ═══════════════════════════════════════════════════════════ */

const storage = new Map();
const context = {
  console, Date, Math, Set, Map, RegExp, JSON, TextDecoder,
  Number, String, Array, Object, parseFloat,
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key)
  }
};
vm.createContext(context);

for (const src of scripts) {
  const full = path.join(CONFIG.root, src);
  assert.ok(fs.existsSync(full), `Script tidak ditemukan: ${src}`);
  vm.runInContext(loadScript(src), context, { filename: src });
}
vm.runInContext('Pengetahuan.init()', context);

/* ═══════════════════════════════════════════════════════════
 * 3. HELPER — panggil Brain.berpikir & verifikasi
 * ═══════════════════════════════════════════════════════════ */

/** Panggil Brain.berpikir(teks) → objek jawaban. */
function ask(question) {
  context.TEST_QUESTION = question;
  return JSON.parse(
    vm.runInContext('JSON.stringify(Brain.berpikir(TEST_QUESTION))', context)
  );
}

/**
 * Verifikasi: `question` harus dijawab via `'pengetahuan'`.
 * Kalau `keyword` diberikan, jawaban harus memuat keyword (case-insensitive).
 */
function expectKnowledge(question, keyword) {
  const result = ask(question);
  assert.equal(
    result.via, 'pengetahuan',
    `${question} tidak terjawab dari pengetahuan: ${result.jawab}`
  );
  if (keyword) {
    const found = result.jawab.toLowerCase().includes(keyword.toLowerCase());
    assert.ok(
      found,
      `Jawaban untuk "${question}" tidak memuat "${keyword}"`
      + ` (jawaban: "${String(result.jawab).slice(0, 60)}…")`
    );
  }
}

// Semua judul tanya-jawab dari bank — dipakai di beberapa section.
const entries = context.PENGETAHUAN.filter(entry => entry && typeof entry.q === 'string');

/* ═══════════════════════════════════════════════════════════
 * 4. TEST RUNNER — section-based dengan try/catch
 * ═══════════════════════════════════════════════════════════ */

const state = {
  lulus: 0,
  gagal: 0,
  daftarGagal: []
};

const cocokFilter = nama =>
  !CLI.filter || nama.toLowerCase().includes(CLI.filter.toLowerCase());

/** Cetak header bagian (suppressed saat --filter aktif). */
function bagian(judul) {
  if (CLI.filter) return;
  console.log('\n── ' + judul + ' ──');
}

/**
 * Definisikan & jalankan satu section.
 * Skip kalau namanya tidak cocok dengan --filter.
 * Kalau throw → dicatat sebagai gagal, tapi section berikutnya tetap jalan
 * (kecuali --bail).
 */
function suite(nama, fn) {
  if (!cocokFilter(nama)) return;
  bagian(nama);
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
      console.log('\nBail: berhenti setelah section gagal pertama.');
      prosesSelesai();
      process.exit(1);
    }
  }
}

function prosesSelesai() {
  const total = state.lulus + state.gagal;
  const mode = CLI.filter ? ' (filter: "' + CLI.filter + '", ' + total + ' match)' : '';
  console.log(
    '\n' + state.lulus + ' section uji Nara lulus'
    + (state.gagal ? ', ' + state.gagal + ' gagal' : '')
    + mode + '.'
  );

  if (state.gagal) {
    console.log('\nSection yang gagal:');
    for (const n of state.daftarGagal) console.log('  • ' + n);
    process.exitCode = 1;
  }
}

/* ═══════════════════════════════════════════════════════════
 * 5. TEST CASES
 * ═══════════════════════════════════════════════════════════ */

suite('Exact match semua entri bank pengetahuan', () => {
  // Setiap entry.q harus bisa ditemukan via 'pengetahuan' saat ditanya persis.
  const exactFailures = [];
  for (const entry of entries) {
    const result = ask(entry.q);
    if (result.via !== 'pengetahuan') {
      exactFailures.push({ question: entry.q, via: result.via });
    }
  }
  assert.equal(
    exactFailures.length, 0,
    `Ada pertanyaan bank pengetahuan yang gagal: ${JSON.stringify(exactFailures.slice(0, 8))}`
  );

  // Tidak boleh ada duplikat judul.
  const questionTitles = entries.map(entry => entry.q);
  assert.equal(
    new Set(questionTitles).size, questionTitles.length,
    'Ada judul pertanyaan yang duplikat di bank pengetahuan.'
  );
});

suite('Variasi pertanyaan sehari-hari pada materi baru', () => {
  expectKnowledge('apa arti inflasi', 'harga');
  expectKnowledge('bedanya partikel ni dan de', 'lokasi');
  expectKnowledge('gimana cek sumber informasi', 'sumber');
  expectKnowledge('cara belajar kanji', 'kanji');
  expectKnowledge('bagaimana cara belajar efektif', 'tujuan');
  expectKnowledge('jelaskan psikologi', 'perilaku');
  expectKnowledge('apa itu DNS', 'domain');
  expectKnowledge('apa itu biaya peluang', 'pilihan');
  expectKnowledge('jelaskan retrieval augmented generation', 'RAG');
  expectKnowledge('apa perbedaan data training validation dan testing', 'Data training');
  expectKnowledge('apa itu promise javascript', 'Promise');
  expectKnowledge('apa gambar vektor dan raster', 'piksel');
  expectKnowledge('arti hourensou di jepang', '報告');
  expectKnowledge('apa tugas pemeriksaan produk di pabrik', 'pemeriksaan barang');
  expectKnowledge('bagaimana cara memberi feedback yang baik', 'spesifik');
  expectKnowledge('apa itu titik impas usaha', 'total pendapatan');
  expectKnowledge('apa itu moodboard desain', 'referensi visual');
  expectKnowledge('jelaskan RAG pada AI', 'model generatif');
  expectKnowledge('apa itu biaya mendapat pelanggan baru', 'pelanggan baru');
  expectKnowledge('bagaimana cara meminta orang mengulang penjelasan dalam bahasa Jepang', 'sekali lagi');
  expectKnowledge('apa itu konteks dalam percakapan', 'keadaan dan informasi');
  expectKnowledge('mengapa konteks penting saat mengobrol', 'mengurangi salah paham');
  expectKnowledge('apa perbedaan makna literal dan makna tersirat', 'arti langsung');
  expectKnowledge('bagaimana cara meminta klarifikasi saat belum paham', 'spesifik dan netral');
  expectKnowledge('bagaimana memahami emosi lawan bicara tanpa berasumsi', 'jangan menganggap');
  expectKnowledge('apa yang harus dilakukan jika satu pesan memiliki beberapa kemungkinan arti', 'klarifikasi singkat');
});

suite('Statistika dan metode ilmiah', () => {
  expectKnowledge('apa arti p value', 'hipotesis nol');
  expectKnowledge('kenapa korelasi belum tentu sebab akibat', 'sebab akibat');
  expectKnowledge('bedanya sampel dan populasi', 'seluruh kelompok');
  expectKnowledge('bagaimana memilih grafik yang tepat untuk data', 'grafik batang');
  expectKnowledge('apa maksud survivorship bias', 'berhasil bertahan');
  expectKnowledge('apa perbedaan persen dan poin persentase', 'poin persentase');
});

suite('Keamanan siber dan privasi', () => {
  expectKnowledge('apa itu cybersecurity', 'melindungi perangkat');
  expectKnowledge('gimana cara bikin password aman', 'panjang');
  expectKnowledge('apa fungsi password manager', 'brankas terenkripsi');
  expectKnowledge('apa itu autentikasi dua faktor', 'bukti kedua');
  expectKnowledge('apa itu phishing', 'informasi sensitif');
  expectKnowledge('apa beda HTTPS dan keamanan situs', 'tidak membuktikan');
  expectKnowledge('apa itu ransomware', 'meminta tebusan');
  expectKnowledge('apa aturan backup 3 2 1', 'tiga salinan');
  expectKnowledge('apakah VPN bikin aman sepenuhnya', 'Tidak.');
  expectKnowledge('apa itu passkey', 'menggantikan kata sandi');
  expectKnowledge('apa itu jejak digital', 'rekaman aktivitas');
  expectKnowledge('apa yang dilakukan saat data bocor', 'mengganti kata sandi');
});

suite('Literasi keuangan pribadi', () => {
  expectKnowledge('apa itu literasi keuangan', 'mengelola pendapatan');
  expectKnowledge('cara bikin anggaran pribadi', 'rencana');
  expectKnowledge('apa bedanya kebutuhan dan keinginan', 'dapat ditunda');
  expectKnowledge('apa itu dana darurat', 'simpanan');
  expectKnowledge('apa itu bunga majemuk', 'bunga yang dihitung');
  expectKnowledge('apa itu pokok pinjaman', 'jumlah uang yang dipinjam');
  expectKnowledge('Mengapa perlu membandingkan biaya pinjaman total', 'total pembayaran');
  expectKnowledge('apa itu paylater', 'buy now pay later');
  expectKnowledge('apa itu premi asuransi', 'pembayaran');
  expectKnowledge('apa itu diversifikasi', 'menyebarkan dana');
  expectKnowledge('apa hubungan risiko dan imbal hasil', 'ketidakpastian hasil');
  expectKnowledge('apa itu kekayaan bersih', 'total nilai aset');
  expectKnowledge('Mengapa PIN dan OTP tidak boleh dibagikan', 'informasi rahasia');
  expectKnowledge('apa itu biaya peluang', 'alternatif terbaik yang dilepaskan');
});

/* ▶ LANJUT KE BAGIAN 2 ⬇ */

suite('Konteks percakapan lintas giliran', () => {
  // ── Rujukan singkat harus mengikuti topik sebelumnya ──
  const topikAwal = ask('Apa itu konteks dalam percakapan');
  assert.equal(topikAwal.via, 'pengetahuan');

  const contohLanjutan = ask('contohnya?');
  assert.equal(contohLanjutan.via, 'konteks percakapan');
  assert.match(contohLanjutan.jawab, /topik kita tadi/);

  const maksudLanjutan = ask('maksudnya apa?');
  assert.equal(maksudLanjutan.via, 'konteks percakapan');
  assert.match(maksudLanjutan.jawab, /konteks dalam percakapan/);

  const maksudRujukan = ask('itu maksudnya apa?');
  assert.equal(maksudRujukan.via, 'konteks percakapan');

  const ulangLanjutan = ask('ulangi jawaban tadi');
  assert.equal(ulangLanjutan.via, 'konteks percakapan');
  assert.match(ulangLanjutan.jawab, /jawaban terakhir/);

  // ── Pertanyaan baru yang mengandung kata "itu" tidak boleh ditelan sebagai konteks lama ──
  assert.equal(ask('Tomat itu buah atau sayur').via, 'pengetahuan');
  assert.equal(ask('Apa itu active recall').via, 'pengetahuan');
});

suite('Bahasa gaul diarahkan ke entri baku', () => {
  expectKnowledge('gmn cara cek sumber informasi', 'Periksa siapa pembuatnya');
});

suite('Memori pengguna — lihat, hapus, kosongkan', () => {
  // Simpan
  assert.equal(ask('ingat: warna favorit = biru').via, 'memori');
  assert.match(ask('ingatan').jawab, /warna favorit = biru/);

  // Hapus satu
  assert.equal(ask('lupakan: warna favorit').via, 'memori');
  assert.doesNotMatch(ask('ingatan').jawab, /warna favorit = biru/);

  // Hapus semua
  assert.equal(ask('hapus semua ingatan').via, 'memori');
  assert.equal(ask('lupakan konteks').via, 'memori');
});

suite('Respons emosional dasar', () => {
  // Obrolan dasar untuk kondisi emosional tidak mengklaim mengetahui penyebabnya.
  assert.equal(ask('aku sedih banget').via, 'obrolan');
});

suite('Matematika — prioritas operator, kurung, bilangan negatif', () => {
  assert.match(ask('2 + 3 * 4').jawab, /14/);
  assert.match(ask('(2 + 3) * 4').jawab, /20/);
  assert.match(ask('-5 + 2 * 3').jawab, /1/);
  assert.equal(ask('1 / 0').via, 'logika');
});

suite('Logika nilai bernama', () => {
  // Simpan nilai
  assert.equal(ask('apel = 12').via, 'logika');
  // Gunakan nilai
  assert.match(ask('3 apel + 2 apel').jawab, /60/);
});

suite('Statistik & catatan pertanyaan tak terjawab', () => {
  // ── Perintah memori ──
  assert.equal(ask('ingat: warna favorit = biru').via, 'memori');
  assert.match(ask('statistik').jawab, /pengetahuan/);

  // ── Pertanyaan tanpa jawaban → masuk catatan ──
  assert.equal(ask('apa itu topik yang tidak ada di bank').via, 'belum tahu');
  assert.match(ask('catatan').jawab, /topik yang tidak ada/);

  // ── Statistik harus cocok dengan jumlah entry bank ──
  const stats = JSON.parse(vm.runInContext('JSON.stringify(Brain.statistik())', context));
  assert.equal(stats.pengetahuan, entries.length);

  console.log(`LULUS: ${entries.length} pertanyaan bank, variasi bahasa, konteks percakapan, matematika, logika nilai, dan kontrol memori.`);
  console.log(`Statistik: ${stats.pengetahuan} entri pengetahuan.`);
});

suite('OCR — parsing tabel sumber daya Rise of Kingdoms', () => {
  context.OCR = 'Food 13.8M 15.3M\nKayu 13.2M 15.0M\nStone 596.2K 7.3M\n@ eEmas 51.000 700.7K';
  const rss = vm.runInContext('Berkas.parse(OCR)', context);

  assert.equal(rss.food.total, 15.3e6);
  assert.equal(rss.stone.item, 596200);
  assert.equal(rss.gold.item, 51000);

  context.RSS = rss;
  assert.ok(
    vm.runInContext(
      'Berkas.laporan([{nama:"a",data:RSS},{nama:"b",data:RSS}])',
      context
    ).includes('Total RSS: 76.6M')
  );
});

/* ═══════════════════════════════════════════════════════════
 * 6. SUMMARY
 * ═══════════════════════════════════════════════════════════ */

prosesSelesai();

// Kalau filter tidak match apapun, beri peringatan eksplisit.
if (CLI.filter && state.lulus + state.gagal === 0) {
  console.log('Tidak ada section yang cocok dengan filter: "' + CLI.filter + '"');
  process.exitCode = 1;
}