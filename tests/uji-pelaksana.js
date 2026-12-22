/* Uji Pelaksana (Nara 2.5) — eksekusi instruksi, tindak lanjut, obrolan ringan, bahasa gaul.
 *
 * Jalankan: node uji-pelaksana.js [--filter=<pola>] [--bail] [--verbose]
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

// Cache isi script — hindari re-read dari disk per test.
const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) scriptCache.set(src, read(src));
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. VM HARNESS — fresh() membangun konteks VM terisolasi
 * ═══════════════════════════════════════════════════════════ */

/**
 * Buat sesi test baru.
 *
 * @param {Map} [mem] - localStorage. Default: Map baru (isolasi penuh).
 *                      Kalau ingin simulasi "reload", panggil `fresh(mem)` dua kali
 *                      dengan `mem` yang sama.
 * @returns {Function} `run(q, level?)` — panggil untuk chat, return `{jawab, via, jejak}`
 *                      (property tambahan: `run.ctx` = VM context, `run.mem` = localStorage)
 */
function fresh(mem = new Map()) {
  const ctx = {
    console, Date, Math, Set, Map, RegExp, JSON, TextDecoder,
    Number, String, Array, Object, parseFloat,
    localStorage: {
      getItem: k => mem.has(k) ? mem.get(k) : null,
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: k => mem.delete(k)
    }
  };
  vm.createContext(ctx);

  for (const src of scripts) {
    vm.runInContext(loadScript(src), ctx, { filename: src });
  }
  vm.runInContext('Pengetahuan.init()', ctx);

  /**
   * Kirim pesan ke Nalar pada level tertentu. Tambahkan user+bot messages
   * ke Riwayat supaya konteks percakapan persisten antar panggilan.
   */
  const run = (q, level = 2) => {
    ctx.Q = q;
    ctx.L = level;
    vm.runInContext("Riwayat.tambah('user', Q, '', [], null)", ctx);
    const r = JSON.parse(vm.runInContext('JSON.stringify(Nalar.pikir(Q, L))', ctx));
    ctx.R = r;
    vm.runInContext("Riwayat.tambah('bot', R.jawab, R.via, R.jejak, null)", ctx);
    return r;
  };

  run.ctx = ctx;
  run.mem = mem;
  return run;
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

/** Definisikan & jalankan satu test. Skip kalau namanya tidak cocok filter. */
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
 * 4. TEST CASES — dikelompokkan per kategori
 * ═══════════════════════════════════════════════════════════ */

bagian('Obrolan & basa-basi');

uji('Basa-basi umum dijawab sebagai obrolan, bukan dicari di bank pengetahuan', () => {
  const run = fresh();
  const kasus = [
    ['apa kabar?', /kabarku baik/i],
    ['lagi ngapain?', /nemenin/i],
    ['wkwkwk lucu banget', /ketawa/i],
    ['apakh kamu bisa membntu saya?', /bisa banget/i]
  ];
  for (const [q, re] of kasus) {
    const r = run(q);
    assert.equal(r.via, 'obrolan', 'via tidak sesuai untuk: ' + q);
    assert.match(r.jawab, re, 'jawaban tidak sesuai untuk: ' + q);
  }
});

uji('Lelucon, fakta menarik, dan pertanyaan pilihan ditanggapi tanpa pura-pura punya selera', () => {
  const run = fresh();
  assert.match(run('kasih aku lelucon').jawab, /😄/);
  assert.match(run('ceritain sesuatu yang menarik').jawab, /fakta/i);

  const p = run('menurut kamu kopi atau teh lebih enak?');
  assert.equal(p.via, 'obrolan');
  assert.match(p.jawab, /nggak punya lidah|selera pribadi/i);
  assert.match(p.jawab, /kopi/i);
  assert.match(p.jawab, /teh/i);
});

uji('Pertanyaan reflektif setelah curhat ditanggapi dengan empati, bukan dianggap belum tahu', () => {
  const run = fresh();
  run('aku lagi sedih');
  const r = run('kenapa ya aku gini terus');
  assert.equal(r.via, 'obrolan');
  assert.match(r.jawab, /nggak bisa menebak/i);
});

uji('Pernyataan biasa tidak dibalas sebagai pertanyaan yang belum terjawab', () => {
  const r = fresh()('tadi aku makan nasi goreng enak banget di warung depan');
  assert.equal(r.via, 'obrolan');
  assert.doesNotMatch(r.jawab, /belum punya jawaban/);
});

bagian('Normalisasi slang & typo');

uji('Bahasa gaul dan salah ketik dirapikan dan tetap terjawab', () => {
  const run = fresh();
  const r = run('jelaskan tntg fotosintsis');
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /^Fotosintesis adalah/);

  const n = JSON.parse(vm.runInContext(
    "JSON.stringify(Pelaksana.normal('gw pengen tau tntg fotosintsis bgt'))",
    run.ctx
  ));
  assert.equal(n.teks, 'aku ingin tau tentang fotosintesis banget');
});

bagian('Instruksi & operasi teks');

uji('Instruksi jelaskan benar-benar dikerjakan dan mengikuti batas kalimat', () => {
  const r = fresh()('jelaskan apa itu inflasi dalam 1 kalimat');
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /^Inflasi adalah/);
  assert.doesNotMatch(r.jawab.trim(), /\.\s+\S/);
});

uji('Satu paragraf tanpa bullet dan singkatan AI dipahami', () => {
  const r = fresh()('jangan pakai bullet, jelaskan dalam satu paragraf apa itu AI');
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /kecerdasan buatan/i);
  assert.doesNotMatch(r.jawab, /•|\n/);
});

uji('Instruksi majemuk: penjelasan singkat lalu contoh yang jujur', () => {
  const r = fresh()('tolong jelaskan apa itu fotosintesis, lalu beri 2 contoh, jawab singkat');
  assert.doesNotMatch(r.jawab, /Aku menangkap instruksinya/);
  assert.match(r.jawab, /^Fotosintesis adalah/);
  assert.match(r.jawab, /contoh/i);
});

uji('Daftar bernomor disusun dari bank dan tidak berpura-pura mutlak', () => {
  const r = fresh()('buatkan 5 tips belajar urut dari yang terpenting');
  assert.equal(r.via, 'pengetahuan');
  assert.match(r.jawab, /5 butir/);
  assert.match(r.jawab, /\n1\. /);
  assert.match(r.jawab, /bukan penilaian pasti/);
});

uji('Operasi teks dikerjakan langsung pada teks yang diberikan', () => {
  const run = fresh();

  const a = run(
    'ringkas teks ini: Kucing adalah hewan karnivora yang sering dipelihara. '
    + 'Kucing aktif di malam hari dan pandai berburu tikus. '
    + 'Banyak orang menyukai kucing karena lucu. '
    + 'Kucing juga bisa mendengkur saat nyaman.'
  );
  assert.equal(a.via, 'instruksi');
  assert.match(a.jawab, /^Ringkasannya:/);
  assert.ok(a.jawab.length < 200);

  assert.match(
    run('urutkan: pisang, apel, jeruk, mangga').jawab,
    /1\. apel\n2\. jeruk\n3\. mangga\n4\. pisang/
  );
  assert.match(run('hitung jumlah kata: aku suka makan nasi goreng').jawab, /5 kata/);
  assert.equal(
    run('ubah ke huruf besar: halo dunia yang indah').jawab,
    'HALO DUNIA YANG INDAH'
  );
});

bagian('Tindak lanjut');

uji('Tindak lanjut singkat bekerja pada jawaban sebelumnya', () => {
  const run = fresh();
  run('jelaskan apa itu inflasi');

  const s = run('singkat aja');
  assert.equal(s.via, 'konteks percakapan');
  assert.match(s.jawab, /^Versi ringkasnya: /);

  assert.match(run('jadikan poin-poin').jawab, /^Dalam poin-poin:\n• /);
  assert.match(run('kok gitu?').jawab, /materi tentang/);
  assert.match(run('ulangi').jawab, /^Oke, aku ulangi ya/);
  assert.match(run('lanjutkan').jawab, /Lanjut ya|sudah hampir semua/);
});

uji('Tindak lanjut tanpa jawaban sebelumnya dijelaskan, bukan dianggap belum tahu', () => {
  const r = fresh()('lanjutkan');
  assert.equal(r.via, 'obrolan');
  assert.match(r.jawab, /belum punya jawaban sebelumnya/);
});

bagian('Bahasa Jepang');

uji('Frasa Jepang harian diterjemahkan dari daftar, sisanya diakui belum ada', () => {
  const run = fresh();
  assert.match(run("terjemahkan 'selamat pagi' ke bahasa Jepang").jawab, /おはようございます/);
  assert.match(run('arti arigatou apa?').jawab, /terima kasih/);
  assert.match(run("terjemahkan 'kucing terbang' ke bahasa Jepang").jawab, /tidak mau mengarang/);
});

bagian('Keterbatasan yang diakui');

uji('Tugas tanpa materi diakui jujur dan tidak ditebak', () => {
  const r = fresh()('bandingkan Python dan JavaScript');
  assert.equal(r.via, 'instruksi');
  assert.match(r.jawab, /tidak mau menebak/);
});

bagian('Regresi & kompatibilitas');

uji('Hitungan dan Nalar level 0 (tanpa usaha) tetap jalan', () => {
  const run = fresh();
  assert.match(run('hitung 15% dari 240000').jawab, /36\.000/);
  // Level 0 = "Tanpa usaha" di Nalar 2.0 — jejak langkah seharusnya kosong
  // untuk pesan singkat yang tidak melewati pipeline penalaran.
  assert.deepEqual(run('halo', 0).jejak, []);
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

if (CLI.filter && state.lulus + state.gagal === 0) {
  console.log('Tidak ada test yang cocok dengan filter: "' + CLI.filter + '"');
  process.exitCode = 1;
} else {
  prosesSelesai();
}