/* Uji Hitung Lanjut — persen, pangkat, akar, ribuan Indonesia, x sebagai kali, dan
 * persamaan linear satu variabel.
 *
 * Jalankan: node uji-hitung.js [--filter=<pola>] [--bail] [--verbose]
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

// Validasi: semua script yang di-index.html harus ada file-nya di disk.
for (const src of scripts) {
  const full = path.join(CONFIG.root, src);
  assert.ok(fs.existsSync(full), `Script tidak ditemukan di disk: ${src}`);
}

// Cache isi script — hindari re-read dari disk per `fresh()`.
const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) scriptCache.set(src, read(src));
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. VM HARNESS — fresh() membangun konteks VM terisolasi
 * ═══════════════════════════════════════════════════════════ */

/**
 * Buat sesi test baru: VM context dengan semua script, plus `ask(q)` helper
 * untuk memanggil `Brain.berpikir` (Nara 1.0).
 *
 * Isolasi per test: setiap panggilan `fresh()` membangun konteks baru, jadi
 * test yang memodifikasi state (mis. lewat Memori / ingat:) tidak bocor ke
 * test lain.
 *
 * @param {Map} [mem] - localStorage. Default: Map baru.
 * @returns {{ctx, mem, ask}}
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

  /** Panggil Brain.berpikir(teks) → objek jawaban. */
  const ask = (q) => {
    ctx.TEST_QUESTION = q;
    return JSON.parse(
      vm.runInContext('JSON.stringify(Brain.berpikir(TEST_QUESTION))', ctx)
    );
  };

  return { ctx, mem, ask };
}

/* ═══════════════════════════════════════════════════════════
 * 3. HELPER ASERSI — pakai fresh() supaya tiap test isolated
 * ═══════════════════════════════════════════════════════════ */

/**
 * Pastikan `q` dihitung sebagai `via === 'hitung'` dan jawabannya memuat
 * substring `harap`.
 */
function assertHitung(q, harap) {
  const r = fresh().ask(q);
  assert.equal(
    r.via, 'hitung',
    `"${q}" → via "${r.via}", bukan "hitung": ${r.jawab}`
  );
  assert.ok(
    r.jawab.includes(harap),
    `"${q}" → jawab "${r.jawab}" (harusnya memuat "${harap}")`
  );
}

/** Pastikan `q` TIDAK dihitung sebagai `via === 'hitung'`. */
function assertBukanHitung(q) {
  const r = fresh().ask(q);
  assert.notEqual(
    r.via, 'hitung',
    `"${q}" → via seharusnya bukan "hitung": ${r.jawab}`
  );
}

/* ═══════════════════════════════════════════════════════════
 * 4. TEST RUNNER
 * ═══════════════════════════════════════════════════════════ */

const state = { lulus: 0, gagal: 0, daftarGagal: [] };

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
 * 5. TEST CASES — dikelompokkan per kategori
 * ═══════════════════════════════════════════════════════════ */

bagian('Persen');

uji('15% dari 200 → 30', () => assertHitung('berapa 15% dari 200', '30'));
uji('20 persen dari 500 → 100', () => assertHitung('20 persen dari 500', '100'));
uji('100 dikurangi 20% → 80', () => assertHitung('100 dikurangi 20%', '80'));
uji('100 naik 20% → 120', () => assertHitung('100 naik 20%', '120'));

bagian('Pangkat & akar');

uji('2^10 → 1.024', () => assertHitung('2^10', '1.024'));
uji('2 pangkat 8 → 256', () => assertHitung('2 pangkat 8', '256'));
uji('5 kuadrat → 25', () => assertHitung('5 kuadrat', '25'));
uji('akar 144 → 12', () => assertHitung('akar 144', '12'));
uji('√81 → 9', () => assertHitung('√81', '9'));

bagian('Ribuan Indonesia & desimal');

uji('15.000 + 5.000 → 20.000', () => assertHitung('15.000 + 5.000', '20.000'));
uji('1,5 * 4 → 6', () => assertHitung('1,5 * 4', '6'));

bagian('Operasi campuran');

uji('3 x 4 → 12 (x sebagai kali)', () => assertHitung('3 x 4', '12'));
uji('3 + 4 * 2 → 11 (presedensi operator)', () => assertHitung('berapa 3 + 4 * 2', '11'));

bagian('Persamaan linear satu variabel');

uji('2x + 3 = 11 → x = 4', () => assertHitung('2x + 3 = 11, berapa x?', 'x = 4'));
uji('3x - 4 = 2x + 5 → x = 9', () => assertHitung('3x - 4 = 2x + 5', 'x = 9'));
uji('2(x + 3) = 10 → x = 2', () => assertHitung('2(x + 3) = 10', 'x = 2'));
uji('x/2 + 1 = 4 → x = 6', () => assertHitung('x/2 + 1 = 4', 'x = 6'));

bagian('Yang tidak boleh dihitung sebagai hasil');

uji('2 3 + 1 — angka berdampingan tanpa operator', () => assertBukanHitung('2 3 + 1'));
uji('10 / 0 — bagi nol', () => assertBukanHitung('10 / 0'));
uji('2020 — angka tunggal tanpa operator', () => assertBukanHitung('2020'));
uji('Jika x = 3 maka berapa 2x + 1? — logika bernilai', () => assertBukanHitung('Jika x = 3 maka berapa 2x + 1?'));
uji('apel = 3, jeruk = 2, berapa total? — logika bernilai', () => assertBukanHitung('apel = 3, jeruk = 2, berapa total?'));

/* ═══════════════════════════════════════════════════════════
 * 6. SUMMARY
 * ═══════════════════════════════════════════════════════════ */

function prosesSelesai() {
  const total = state.lulus + state.gagal;
  const mode = CLI.filter ? ' (filter: "' + CLI.filter + '", ' + total + ' match)' : '';
  console.log(
    '\n' + state.lulus + ' uji hitung lulus'
    + (state.gagal ? ', ' + state.gagal + ' gagal' : '')
    + mode
  );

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