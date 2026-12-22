/* Uji otomatis Nara 2.0 (mesin berpikir tiga tingkat).
 *
 * Jalankan: node uji-nalar.js [--filter=<pola>] [--bail] [--verbose]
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

  // Modul yang TIDAK boleh ikut di-load (butuh DOM / browser-only).
  excludeFromLoad: new Set([
    'js/app.js',
    'js/berkas.js',
    'js/dokumen.js',
    'js/zip.js'
  ])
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

// Validasi: nalar.js harus terdaftar — kalau tidak, seluruh test akan aneh.
assert.ok(
  scripts.includes('js/nalar.js'),
  'js/nalar.js belum didaftarkan di index.html'
);

// Cache isi script — hindari re-read dari disk per test.
const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) scriptCache.set(src, read(src));
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. VM HARNESS — baru() membangun konteks VM terisolasi
 * ═══════════════════════════════════════════════════════════ */

/**
 * Buat sesi test baru.
 *
 * @param {Map} [mem] - localStorage. Default: Map baru (isolasi penuh).
 *                      Kalau ingin simulasi "reload", panggil `baru(mem)` dua kali
 *                      dengan `mem` yang sama.
 * @returns {{
 *   ctx: object,
 *   mem: Map,
 *   pikir: (t: string, l: number) => object,   // Nalar.pikir
 *   lama: (t: string) => object,                // Brain.berpikir (Nara 1.0)
 *   catatan: () => string[]                     // daftar pertanyaan yg belum terjawab
 * }}
 */
function baru(mem = new Map()) {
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

  /** Nalar 2.0 — pikir(teks, level). Level: 0/1/2. */
  const pikir = (t, l) => {
    ctx.T = t;
    ctx.L = l;
    return vm.runInContext('Nalar.pikir(T, L)', ctx);
  };

  /** Nalar 1.0 — Brain.berpikir(teks). */
  const lama = (t) => {
    ctx.T = t;
    return vm.runInContext('Brain.berpikir(T)', ctx);
  };

  /** Daftar pertanyaan yang belum terjawab (dari localStorage 'otak-ai-belum'). */
  const catatan = () =>
    JSON.parse(mem.get('otak-ai-belum') || '[]').map(x => x.q);

  return { ctx, mem, pikir, lama, catatan };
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

bagian('Tingkat 0 — Tanpa usaha');

uji('Tanpa usaha = jawaban Nara 1.0, tanpa jejak dan tanpa keyakinan', () => {
  const n = baru();
  const r = n.pikir('Apa itu obligasi', 0);
  const l = n.lama('Apa itu obligasi');
  assert.equal(r.jawab, l.jawab, 'jawaban level 0 harus sama dengan Brain.berpikir');
  assert.equal(r.via, 'pengetahuan');
  assert.equal(r.jejak.length, 0, 'level 0 tidak boleh punya jejak');
  assert.equal(r.yakin, null, 'level 0 tidak boleh punya keyakinan');
  assert.equal(r.level, 0);
});

bagian('Tingkat 1 — Sedang');

uji('Sedang: pertanyaan biasa dijawab, ada jejak dan keyakinan', () => {
  const r = baru().pikir('Apa itu obligasi', 1);
  assert.match(r.jawab, /surat utang/);
  assert.ok(r.jejak.length >= 3, 'jejak terlalu pendek: ' + r.jejak.length);
  assert.ok(r.yakin > 0.8 && r.yakin <= 1, 'yakin harus >0.8: ' + r.yakin);
  assert.ok(r.jejak.some(t => /^Memahami:/.test(t)), 'harus ada langkah Memahami');
});

uji('Sedang: salah ketik diperbaiki, tanpa ketikan salah itu tidak terjawab', () => {
  const n = baru();
  assert.equal(n.pikir('apa itu keamanan sibr', 0).via, 'belum tahu');
  const r = n.pikir('apa itu keamanan sibr', 1);
  assert.equal(r.via, 'pengetahuan');
  assert.ok(
    r.jejak.some(t => /Memperbaiki ketikan: "sibr" menjadi "siber"/.test(t)),
    'harus ada langkah perbaikan ketik'
  );
});

uji('Sedang tidak memecah, tapi menyarankan Mendalam', () => {
  const r = baru().pikir(
    'Apa itu inflasi dan apa itu obligasi serta siapa presiden mars?',
    1
  );
  assert.equal(r.via, 'belum tahu');
  assert.match(r.jawab, /tingkat Mendalam/);
});

bagian('Tingkat 2 — Mendalam');

uji('Mendalam: pertanyaan majemuk dipecah dan tiap bagian dijawab', () => {
  const r = baru().pikir('Apa itu inflasi dan apa itu obligasi?', 2);
  assert.match(r.jawab, /Inflasi adalah kenaikan/);
  assert.match(r.jawab, /Obligasi adalah surat utang/);
  assert.ok(r.jejak.some(t => /^Memecah menjadi 2 pertanyaan/.test(t)));
  assert.ok(r.jejak.some(t => /Menguji ulang/.test(t)));
});

uji('Mendalam: pertanyaan majemuk juga dipecah bila ditulis di baris terpisah', () => {
  const r = baru().pikir('Apa itu inflasi\nApa itu obligasi?', 2);
  assert.match(r.jawab, /Inflasi adalah kenaikan/);
  assert.match(r.jawab, /Obligasi adalah surat utang/);
});

uji('Baris yang hanya lanjutan kalimat tidak dipecah', () => {
  const r = baru().pikir('Apa itu inflasi\nmenurut ilmu ekonomi', 2);
  assert.ok(
    r.jejak.some(t => /tunggal/.test(t)),
    'harus dianggap satu pertanyaan (bukan dipecah)'
  );
});

uji('Mendalam: "apa bedanya dengan Y" merujuk ke subjek sebelumnya', () => {
  const r = baru().pikir(
    'Apa itu machine learning dan apa bedanya dengan deep learning?',
    2
  );
  assert.match(r.jawab, /Machine learning atau pembelajaran mesin/);
  assert.match(r.jawab, /deep learning/i);
  assert.ok(
    r.jejak.some(t => /Dua hal yang dibandingkan: "machine learning" dan "deep learning"/.test(t)),
    'jejak harus menyebut dua hal yang dibandingkan'
  );
});

uji('Perbandingan tanpa entri khusus: definisi masing-masing digabung, dan diakui sebagai gabungan', () => {
  const sedang = baru().pikir('apa beda inflasi dan obligasi', 1);
  const dalam  = baru().pikir('apa beda inflasi dan obligasi', 2);

  for (const r of [sedang, dalam]) {
    assert.match(r.jawab, /Inflasi: Inflasi adalah/);
    assert.match(r.jawab, /Obligasi: Obligasi adalah/);
    assert.match(r.jawab, /bukan analisis di luar materi/);
  }
  assert.match(dalam.jawab, /Catatan perbandingan/);
  assert.ok(
    !/Catatan perbandingan/.test(sedang.jawab),
    'level 1 tidak boleh menambah catatan perbandingan'
  );
});

bagian('Integritas — tidak mengarang');

uji('Tidak mengarang: bagian yang tidak ada materinya diakui dan dicatat', () => {
  const n = baru();
  const r = n.pikir('Apa itu inflasi dan siapa presiden mars?', 2);
  assert.match(r.jawab, /Inflasi adalah kenaikan/);
  assert.match(r.jawab, /belum ada di materiku/);
  assert.ok(
    n.catatan().some(q => /presiden mars/.test(q)),
    'pertanyaan belum terjawab harus tercatat'
  );
  assert.ok(r.yakin < 0.9, 'keyakinan harus turun kalau ada bagian yang belum terjawab: ' + r.yakin);
});

uji('Tidak mengarang: pertanyaan tanpa materi di semua tingkat', () => {
  for (const l of [0, 1, 2]) {
    const n = baru();
    const r = n.pikir('kenapa langit hijau di planet zorg', l);
    assert.equal(r.via, 'belum tahu', 'tingkat ' + l);
    assert.match(r.jawab, /nggak mau asal nebak/);
    assert.equal(
      n.catatan().length, 1,
      'harus tercatat tepat satu kali di tingkat ' + l
    );
  }
});

bagian('Modul lain tidak terganggu');

uji('Perintah, ingatan, dan hitungan dilayani apa adanya di semua tingkat', () => {
  for (const l of [0, 1, 2]) {
    const n = baru();
    assert.equal(n.pikir('12 * 3 + 4', l).via, 'hitung', 'hitung di level ' + l);
    assert.match(n.pikir('12 * 3 + 4', l).jawab, /40/);
    assert.equal(n.pikir('ingat: warna = biru', l).via, 'memori', 'memori di level ' + l);
    assert.equal(
      n.pikir('Jika apel = 12 dan jeruk = 17, tiga apel + 4 jeruk?', l).via,
      'logika',
      'logika di level ' + l
    );
    assert.match(
      n.pikir('Jika apel = 12 dan jeruk = 17, tiga apel + 4 jeruk?', l).jawab,
      /104/
    );
  }
});

uji('Rujukan singkat mengikuti topik sebelumnya', () => {
  const n = baru();
  n.pikir('Apa itu obligasi', 1);
  const r = n.pikir('ulangi jawaban tadi', 1);
  assert.equal(r.via, 'konteks percakapan');
  assert.match(r.jawab, /surat utang/);
});

bagian('Batasan & ketahanan');

uji('Keyakinan selalu 0..1 atau kosong, tingkat tercatat benar', () => {
  const n = baru();
  const kasus = ['Apa itu obligasi', 'apa beda inflasi dan obligasi', 'zzz qqq www', 'halo'];
  for (const t of kasus) {
    for (const l of [0, 1, 2]) {
      const r = n.pikir(t, l);
      assert.equal(r.level, l, 'level untuk "' + t + '" tingkat ' + l);
      assert.ok(
        r.yakin === null || (r.yakin >= 0 && r.yakin <= 1),
        t + ' tingkat ' + l + ': yakin = ' + r.yakin
      );
      assert.ok(Array.isArray(r.jejak), 'jejak harus array');
      assert.ok(typeof r.jawab === 'string' && r.jawab.length > 0, 'jawab harus string non-empty');
    }
  }
});

uji('Pesan kosong dan sangat panjang tidak membuat error', () => {
  const n = baru();
  for (const l of [0, 1, 2]) {
    assert.ok(n.pikir('', l).jawab, 'kosong di level ' + l);
    assert.ok(n.pikir('   ', l).jawab, 'spasi di level ' + l);
    assert.ok(n.pikir('apa itu inflasi '.repeat(300), l).jawab, 'sangat panjang di level ' + l);
    assert.ok(n.pikir('???', l).jawab, 'tanda baca di level ' + l);
  }
});

uji('Tingkat di luar jangkauan dijepit ke 0..2', () => {
  const n = baru();
  assert.equal(n.pikir('Apa itu obligasi', 9).level, 2, 'level 9 → 2');
  assert.equal(n.pikir('Apa itu obligasi', -3).level, 0, 'level -3 → 0');
});

bagian('Integrasi Riwayat');

uji('Riwayat menyimpan versi, tingkat, dan keyakinan tiap jawaban', () => {
  const n = baru();
  vm.runInContext(
    "Riwayat.tambah('bot', 'jawaban', 'pengetahuan', ['a','b'], { v: '2.0', l: 2, y: 0.8765 });"
    + " Riwayat.tambah('user', 'tanya', '', [], null);",
    n.ctx
  );
  const p = JSON.parse(vm.runInContext('JSON.stringify(Riwayat.pesan())', n.ctx));
  assert.equal(
    JSON.stringify(p[0].x),
    JSON.stringify({ v: '2.0', l: 2, y: 0.88 }),
    'metadata bot harus dibulatkan ke 2 desimal'
  );
  assert.equal(p[1].x, undefined, 'pesan user tidak boleh punya metadata');
});

/* ═══════════════════════════════════════════════════════════
 * 5. SUMMARY
 * ═══════════════════════════════════════════════════════════ */

function prosesSelesai() {
  const total = state.lulus + state.gagal;
  const mode = CLI.filter ? ' (filter: "' + CLI.filter + '", ' + total + ' match)' : '';
  console.log(
    '\n' + state.lulus + ' uji Nara 2.0 lulus'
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