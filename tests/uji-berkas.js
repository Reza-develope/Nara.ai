/* Uji pembaca foto dan dokumen Nara.ai.
 *
 * Jalankan: node uji-berkas.js [--filter=<pola>] [--bail] [--verbose]
 * Atau lewat: npm test
 *
 * Perlu Node 18 ke atas (memakai Blob, Response, DecompressionStream).
 *
 * Flag:
 *   --filter=<pola>  Hanya jalankan section yang namanya mengandung pola (case-insensitive).
 *   --bail           Berhenti setelah section gagal pertama — cocok saat debug.
 *   --verbose / -v   Tampilkan stack trace error untuk section yang gagal.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

/* ═══════════════════════════════════════════════════════════
 * 0. KONFIGURASI
 * ═══════════════════════════════════════════════════════════ */

const CONFIG = Object.freeze({
  root: path.resolve(__dirname, '..'),
  contoh: path.join(__dirname, 'contoh'),
  scripts: [
    'js/pengetahuan.js',
    'js/zip.js',
    'js/dokumen.js',
    'js/berkas.js',
    'js/riwayat.js'
  ]
});

const CLI = Object.freeze({
  filter: (process.argv.find(a => a.startsWith('--filter=')) || '').slice(9),
  bail: process.argv.includes('--bail'),
  verbose: process.argv.includes('--verbose') || process.argv.includes('-v')
});

/* ═══════════════════════════════════════════════════════════
 * 1. LOAD SCRIPT (dengan cache)
 * ═══════════════════════════════════════════════════════════ */

const scriptCache = new Map();
function loadScript(src) {
  if (!scriptCache.has(src)) {
    scriptCache.set(src, fs.readFileSync(path.join(CONFIG.root, src), 'utf8'));
  }
  return scriptCache.get(src);
}

/* ═══════════════════════════════════════════════════════════
 * 2. CONTEXT VM
 * ═══════════════════════════════════════════════════════════ */

const mem = new Map();
const ctx = {
  console, Date, Math, Set, Map, WeakMap, RegExp, JSON,
  Number, String, Array, Object, parseFloat, Promise, Error,
  Uint8Array, DataView, Blob, Response, DecompressionStream, TextDecoder, Intl,
  setTimeout, clearTimeout,
  crypto: globalThis.crypto,
  navigator: { hardwareConcurrency: 8 },
  localStorage: {
    getItem: k => mem.has(k) ? mem.get(k) : null,
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: k => mem.delete(k)
  }
};
vm.createContext(ctx);
for (const f of CONFIG.scripts) {
  vm.runInContext(loadScript(f), ctx, { filename: f });
}

/* ═══════════════════════════════════════════════════════════
 * 3. HELPER UMUM
 * ═══════════════════════════════════════════════════════════ */

const run = c => vm.runInContext(c, ctx);
const berkasBlob = n => new Blob([fs.readFileSync(path.join(CONFIG.contoh, n))]);
const berkasPalsu = (nama, isi) => Object.assign(new Blob([isi]), { name: nama });

const tanya = t => { ctx.T = t; return run('Berkas.jawab(T)'); };
const jw = t => {
  const r = tanya(t);
  assert.ok(r, 'tidak dijawab: ' + t);
  return r.jawab;
};

/** Parse hasil OCR teks → objek tabel sumber daya. */
const P = t => {
  ctx.OCR = t;
  return JSON.parse(run('JSON.stringify(Berkas.parse(OCR))'));
};

/** Teks tabel sumber daya "bersih" — dipakai section 1 dan 2. */
const TABEL_BERSIH =
  'Food 13.8M 15.3M\nKayu 13.2M 15.0M\nStone 596.2K 7.3M\n@ Emas 51.000 700.7K';

/** Teks tabel sumber daya "bagus" — dipakai mock Tesseract di section 7. */
const TABEL_BAGUS =
  'Food 12.0M 14.2M\nKayu 13.3M 14.9M\nStone 780.7K 7.2M\nEmas 63.000 1.0M';

/* ═══════════════════════════════════════════════════════════
 * 4. FIXTURE — dibaca sekali, dipakai banyak section
 * ═══════════════════════════════════════════════════════════ */

ctx.CSV = fs.readFileSync(path.join(CONFIG.contoh, 'penjualan.csv'), 'utf8');
ctx.XL = berkasBlob('karyawan.xlsx');
ctx.DX = berkasBlob('laporan.docx');

/* ═══════════════════════════════════════════════════════════
 * 5. MOCK TESSERACT & BERKAS (dipakai section 7-9)
 * ═══════════════════════════════════════════════════════════ */

ctx.KABAR = () => {};
let panggilan = [];
let pekerjaDibuat = 0;

/**
 * Mock teks OCR berdasarkan nama file & mode siapkan.
 *  - "bagus-*" → selalu menghasilkan TABEL_BAGUS
 *  - "sulit-*" → potongan tabel hanya 2 baris, seluruh layar lengkap
 *  - "teks-*"  → mode normal → teks dokumen; mode lain → 'xx'
 *  - "kosong-*" → ''
 */
ctx.FAKE_TEKS = c =>
  c.nama.startsWith('bagus')  ? TABEL_BAGUS
  : c.nama.startsWith('sulit') ? (c.tabel ? 'Food 12.0M 14.2M\nKayu 13.3M 14.9M' : TABEL_BAGUS)
  : c.nama.startsWith('teks')  ? (c.mode === 'normal'
      ? 'Rapat tim dimulai pukul sembilan pagi untuk evaluasi aplikasi Nara.'
      : 'xx')
  : '';

ctx.Tesseract = {
  createWorker: async () => {
    pekerjaDibuat++;
    return {
      setParameters: async () => {},
      recognize: async c => { panggilan.push(c); return { data: { text: ctx.FAKE_TEKS(c) } }; },
      terminate: async () => {}
    };
  }
};

// Mock `Berkas.buka` (gambar tidak benar-benar didekode — cukup nama & dimensi)
// dan `Berkas.siapkan` (kembalikan konteks siap-periksa).
run(
  'Berkas.buka = async b => ({ width: 1520, height: 720, nama: await b.text() });'
  + ' Berkas.siapkan = (img, mode, tabel) => ({ nama: img.nama, mode, tabel });'
  + ' Berkas.pustaka = async () => {};'
);

/** Jalankan `Berkas.muat` pada array Blob palsu. */
async function muatFile(daftar) {
  ctx.F = daftar;
  return run('Berkas.muat(F, KABAR)');
}

/** Reset state Berkas + Dokumen + localStorage + counter panggilan. */
function reset() {
  mem.clear();
  run('Berkas.impor(null); Dokumen.kosongkan()');
  panggilan = [];
}

/* ═══════════════════════════════════════════════════════════
 * 6. BUAT ZIP — helper untuk uji Zip.buka / Berkas.muat
 * ═══════════════════════════════════════════════════════════ */

/**
 * Bangun buffer ZIP dari daftar [nama, isi, mode?].
 * mode: 'simpan' (stored, no compression) atau default (deflate).
 */
const buatZip = (daftar, komentar = '') => {
  const bag = [], pusat = [];
  let off = 0;
  for (const [nama, isi, cara] of daftar) {
    const simpan = cara === 'simpan';
    const cara8 = simpan ? 0 : 8;
    const n = Buffer.from(nama);
    const raw = Buffer.from(isi);
    const cmp = simpan ? raw : zlib.deflateRawSync(raw);
    const crc = zlib.crc32 ? zlib.crc32(raw) : 0;

    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(cara8, 8);
    h.writeUInt32LE(crc >>> 0, 14);
    h.writeUInt32LE(cmp.length, 18);
    h.writeUInt32LE(raw.length, 22);
    h.writeUInt16LE(n.length, 26);
    bag.push(h, n, cmp);

    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(cara8, 10);
    c.writeUInt32LE(crc >>> 0, 16);
    c.writeUInt32LE(cmp.length, 20);
    c.writeUInt32LE(raw.length, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(off, 42);
    pusat.push(c, n);
    off += 30 + n.length + cmp.length;
  }

  const cd = Buffer.concat(pusat);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(daftar.length, 8);
  e.writeUInt16LE(daftar.length, 10);
  e.writeUInt32LE(cd.length, 12);
  e.writeUInt32LE(off, 16);
  e.writeUInt16LE(Buffer.byteLength(komentar), 20);
  return Buffer.concat([...bag, cd, e, Buffer.from(komentar)]);
};

/* ═══════════════════════════════════════════════════════════
 * 7. TEST RUNNER
 * ═══════════════════════════════════════════════════════════ */

const state = { lulus: 0, gagal: 0, daftarGagal: [] };
const cocokFilter = nama =>
  !CLI.filter || nama.toLowerCase().includes(CLI.filter.toLowerCase());

function bagian(judul) {
  if (CLI.filter && !cocokFilter(judul)) return;
  console.log('\n── ' + judul + ' ──');
}

/**
 * Definisikan & jalankan satu suite (satu section test).
 * Skip kalau namanya tidak cocok filter.
 */
async function suite(nama, fn) {
  if (!cocokFilter(nama)) return;
  bagian(nama);
  try {
    await fn();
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

function prosesSelesai() {
  const total = state.lulus + state.gagal;
  const mode = CLI.filter ? ' (filter: "' + CLI.filter + '", ' + total + ' match)' : '';
  console.log(
    '\n' + state.lulus + ' suite uji berkas lulus'
    + (state.gagal ? ', ' + state.gagal + ' gagal' : '')
    + mode + '.'
  );

  if (state.gagal) {
    console.log('\nSuite yang gagal:');
    for (const n of state.daftarGagal) console.log('  • ' + n);
    process.exitCode = 1;
  }
}

/* ═══════════════════════════════════════════════════════════
 * 8. TEST CASES
 * ═══════════════════════════════════════════════════════════ */

(async () => {

await suite('Baca tabel foto — variasi salah baca', async () => {
  const bersih = TABEL_BERSIH;
  const varian = {
    bersih,
    'nama emas salah baca (Ernas)': bersih.replace('@ Emas', '@ Ernas'),
    'nama emas hilang': bersih.replace('@ Emas', '@'),
    'nama menempel ke angka': bersih.replace('@ Emas 51.000', '© Emas51.000'),
    'huruf pengganti angka': bersih.replace('51.000', 'S1.OOO').replace('700.7K', '7OO.7K'),
    'koma desimal': bersih.replace('700.7K', '700,7K').replace('13.8M', '13,8M'),
    'suffix terpisah spasi': bersih.replace('700.7K', '700.7 K'),
    'keempat nama hilang': '@ 13.8M 15.3M\n® 13.2M 15.0M\n# 596.2K 7.3M\n@ 51.000 700.7K',
    'ada baris derau':
      'SUMBER DAYA & SPEEDUP KAMU\nJenis Sumber Daya Dari Item Sumber Daya Total\n'
      + bersih
      + '\nCatatan: Sumber daya dan speedup dari Paket Sumber Daya dan peti Pilih Satu tidak ditampilkan di sini.'
  };

  for (const [nama, teks] of Object.entries(varian)) {
    const d = P(teks);
    assert.equal(d.food.total, 15.3e6, nama + ': food');
    assert.equal(d.wood.item, 13.2e6, nama + ': kayu');
    assert.equal(d.stone.item, 596200, nama + ': stone');
    assert.equal(d.gold.item, 51000, nama + ': emas item');
    assert.equal(d.gold.total, 700700, nama + ': emas total');
  }

  // Emas hilang total: tidak boleh ditebak.
  assert.equal(P('Food 13.8M 15.3M\nKayu 13.2M 15.0M\nStone 596.2K 7.3M').gold, undefined);

  // Dua baris angka tanpa nama untuk satu sumber daya kosong: jangan ditebak.
  assert.equal(
    P('Food 13.8M 15.3M\nKayu 13.2M 15.0M\nStone 596.2K 7.3M\n390.816 1.4M\n1.7M 6.7M').gold,
    undefined
  );
});

await suite('Tanya jawab tentang foto', async () => {
  run(
    'Berkas.impor({foto:[{nama:"a.jpg",data:'
    + JSON.stringify(P(TABEL_BERSIH))
    + '},{nama:"b.jpg",data:'
    + JSON.stringify(P('Food 1.0M 2.0M\nKayu 1.0M 2.0M\nStone 100.0K 1.0M\nEmas 10.000 2.0M'))
    + '}]})'
  );

  assert.match(jw('berapa total emas'), /Emas: 2\.7M/);
  assert.match(jw('berapa food di foto 2'), /Foto 2[\s\S]*Food: total 2M/);
  assert.match(jw('foto mana yang emasnya paling banyak?'), /foto 2/i);
  assert.match(jw('foto mana yang foodnya terbanyak'), /foto 1/i);
  assert.match(jw('rata-rata kayu'), /Kayu: 8\.5M/);
  assert.match(jw('persentase rss'), /Food: \d+\.\d%/);
  assert.match(jw('bandingkan foto'), /Foto 1[\s\S]*Foto 2/);
  assert.match(jw('berapa total rss'), /Total RSS: 45\.3M/);
  assert.equal(tanya('berapa 2 + 3'), null);
  assert.match(jw('koreksi foto 1 emas item 51000 total 800000'), /Foto 1 Emas: total 800K/);
  assert.match(jw('total emas'), /Emas: 2\.8M/);
  assert.match(jw('koreksi foto 9 emas total 5'), /tidak ada|Foto nomor/);
  assert.match(jw('ubah foto 2 food 3000000'), /total 3M/);
});

await suite('Dokumen CSV', async () => {
  run('Berkas.impor(null)');
  run('Dokumen.tambah(Dokumen.dariTeks("penjualan.csv", CSV))');

  const lap = jw('laporan dokumen');
  assert.match(lap, /10 baris × 6 kolom/);
  assert.match(lap, /Jumlah: total 1\.080/);
  assert.match(lap, /Harga: total 178\.000/);
  assert.match(lap, /jauh dari kebiasaan: 999/);

  assert.match(jw('berapa total jumlah?'), /Total Jumlah: 1\.080/);
  assert.match(jw('total jumlah untuk Minuman'), /1\.043/);
  assert.match(jw('rata-rata harga'), /17\.800/);
  assert.match(jw('jumlah tertinggi'), /999 pada Kopi Susu/);
  assert.match(jw('jumlah terendah'), /4 pada Roti Bakar/);
  assert.match(jw('total jumlah per kota'), /Jakarta: 1\.042[\s\S]*Bandung: 38/);
  assert.match(jw('total jumlah per kategori'), /Minuman: 1\.043/);
  assert.match(jw('berapa baris data?'), /10 baris/);
  assert.match(jw('kolomnya apa saja?'), /Tanggal, Produk, Kategori/);
  assert.match(jw('berapa baris di Bandung'), /5 baris cocok/);
  assert.match(jw('3 jumlah terbesar'), /999[\s\S]*20[\s\S]*12/);
  assert.match(jw('berapa jumlah Nasi Goreng'), /Total Jumlah: 21/);
  assert.match(jw('harga di atas 18000'), /baris cocok|Harga/);
  assert.match(jw('produk apa saja yang ada di dokumen'), /Kopi Susu/);
  assert.equal(tanya('apa itu inflasi'), null);
});

/* ▶ LANJUT KE BAGIAN 2 ⬇ */

await suite('Dokumen Excel dan Word', async () => {
  run('Dokumen.kosongkan()');

  const xl = JSON.parse(await vm.runInContext(
    'Dokumen.baca("karyawan.xlsx", XL).then(d => JSON.stringify(Dokumen.tambah(d)))',
    ctx
  ));
  assert.equal(xl.tabel.length, 2);
  assert.deepEqual(xl.tabel[0].kepala, ['Nama', 'Divisi', 'Gaji', 'Bonus']);
  assert.equal(xl.tabel[0].baris.length, 4);

  assert.match(jw('total gaji'), /33\.000\.000/);
  assert.match(jw('rata-rata gaji divisi IT'), /8\.750\.000/);
  assert.match(jw('gaji tertinggi'), /9\.500\.000 pada Andi/);
  assert.match(jw('laporan karyawan'), /Sel kosong: Bonus 1/);
  assert.match(jw('total hari cuti'), /8/);

  const dx = JSON.parse(await vm.runInContext(
    'Dokumen.baca("laporan.docx", DX).then(d => JSON.stringify(Dokumen.tambah(d)))',
    ctx
  ));
  assert.equal(dx.tabel.length, 1);
  assert.match(dx.teks, /Proyek Nara bertujuan/);
  assert.match(jw('total biaya di laporan.docx'), /35\.000\.000/);
  assert.match(jw('berapa anggaran proyek nara dalam dokumen laporan'), /45\.000\.000/);
  assert.match(jw('ringkas laporan.docx'), /Proyek Nara|Anggaran/);
});

await suite('Beberapa dokumen sekaligus', async () => {
  run('Dokumen.kosongkan()');
  run('Dokumen.tambah(Dokumen.dariTeks("penjualan.csv", CSV))');
  await vm.runInContext(
    'Dokumen.baca("karyawan.xlsx", XL).then(d => Dokumen.tambah(d))',
    ctx
  );

  assert.match(jw('total gaji'), /Dari karyawan\.xlsx[\s\S]*33\.000\.000/);
  assert.match(jw('total jumlah per kota'), /Dari penjualan\.csv[\s\S]*Jakarta: 1\.042/);
  assert.match(
    jw('laporan'),
    /LAPORAN DOKUMEN: karyawan\.xlsx[\s\S]*LAPORAN DOKUMEN: penjualan\.csv|LAPORAN DOKUMEN: penjualan\.csv[\s\S]*LAPORAN DOKUMEN: karyawan\.xlsx/
  );
  assert.match(jw('laporan penjualan'), /LAPORAN DOKUMEN: penjualan\.csv/);
});

await suite('JSON dan teks', async () => {
  run('Dokumen.kosongkan()');
  run(
    'Dokumen.tambah(Dokumen.dariTeks("stok.json", JSON.stringify([{barang:"Pensil",stok:40},{barang:"Buku",stok:15},{barang:"Penghapus",stok:5}])))'
  );
  assert.match(jw('total stok'), /60/);
  assert.match(jw('stok terendah'), /5 pada Penghapus/);

  run(
    'Dokumen.tambah(Dokumen.dariTeks("catatan.txt", '
    + '"Rapat tim dimulai pukul sembilan pagi. Agenda utama adalah evaluasi aplikasi Nara dan rencana rilis versi Android.\\n\\nHasil evaluasi menunjukkan pembaca foto sudah akurat, tetapi pembaca dokumen masih perlu dilatih. Rilis dijadwalkan pada bulan Januari."))'
  );
  assert.match(jw('kapan rilis dijadwalkan di catatan.txt'), /Januari/);
  assert.match(jw('ringkas catatan.txt'), /evaluasi/);
});

await suite('Riwayat chat', async () => {
  mem.clear();
  const id1 = run('Riwayat.aktif()');
  run(
    'Riwayat.tambah("user", "halo nara");'
    + ' Riwayat.tambah("bot", "halo juga", "aturan", ["a"]);'
    + ' Riwayat.simpanBerkas({foto:[{nama:"x",data:{}}],dokumen:[]});'
    + ' Riwayat.simpanFokus({pertanyaan:"p",jawaban:"j",sumber:"pengetahuan"})'
  );

  const id2 = run('Riwayat.baru()');
  assert.notEqual(id1, id2);

  run('Riwayat.tambah("user", "pertanyaan kedua")');
  assert.equal(
    JSON.parse(run('JSON.stringify(Riwayat.daftar().map(c => c.judul))')).join('|'),
    'pertanyaan kedua|halo nara'
  );

  run('Riwayat.pilih("' + id1 + '")');
  assert.equal(run('Riwayat.pesan().length'), 2);
  assert.equal(run('Riwayat.berkas().foto[0].nama'), 'x');
  assert.equal(run('Riwayat.fokus().pertanyaan'), 'p');

  run('Riwayat.hapus("' + id1 + '")');
  assert.equal(run('Riwayat.daftar().length'), 1);
  assert.ok(
    ![...mem.keys()].some(k => k.includes(id1)),
    'data chat terhapus harus bersih'
  );

  run('Riwayat.hapusSemua()');
  assert.equal(run('Riwayat.daftar().length'), 0);
});

await suite('Jalur cepat foto dan ZIP', async () => {
  // ── Satu foto bagus: cukup 1× OCR, potongan tabel ketat ──
  reset();
  let o = await muatFile([berkasPalsu('a.jpg', 'bagus-1')]);
  assert.match(o, /Food: total 14\.2M \(dari item 12M\)/);
  assert.match(o, /Emas: total 1M \(dari item 63K\)/);
  assert.match(o, /Selesai dalam/);
  assert.equal(panggilan.length, 1, 'foto bagus cukup satu kali OCR');
  assert.equal(panggilan[0].tabel, 'ketat', 'percobaan pertama hanya memotong baris tabel');

  // ── Foto yang sama diambil dari cache (tanpa OCR baru) ──
  o = await muatFile([berkasPalsu('lagi.jpg', 'bagus-1')]);
  assert.equal(panggilan.length, 1, 'foto yang sama diambil dari cache, tanpa OCR');
  assert.match(o, /Food: total 14\.2M/);
  assert.equal(pekerjaDibuat, 1, 'mesin dipakai ulang');

  // ── Foto sulit: 3 percobaan (ketat, lebar, seluruh layar) ──
  reset();
  o = await muatFile([berkasPalsu('b.jpg', 'sulit-1')]);
  assert.equal(panggilan.length, 3, 'baris tabel ketat, potongan lebar, lalu seluruh layar');
  assert.equal(panggilan[1].tabel, 'lebar');
  assert.equal(panggilan[2].tabel, false);
  assert.match(o, /Stone: total 7\.2M/);

  // ── 4 foto, satu duplikat persis ──
  reset();
  pekerjaDibuat = 0;
  o = await muatFile([
    berkasPalsu('1.jpg', 'bagus-1'),
    berkasPalsu('2.jpg', 'bagus-2'),
    berkasPalsu('3.jpg', 'bagus-3'),
    berkasPalsu('4.jpg', 'bagus-3')
  ]);
  assert.match(o, /sama persis/);
  assert.match(o, /\(3 foto\)/);
  assert.match(o, /Food: 42\.6M/);
  assert.match(o, /kembar persis: foto 1, 2, 3[\s\S]*hapus foto 2, 3/);
  assert.ok(
    pekerjaDibuat >= 1 && pekerjaDibuat <= 4,
    'kolam maksimal 4 mesin'
  );

  // ── Foto "teks": tidak ada tabel sumber daya, jadi dibaca sebagai dokumen ──
  reset();
  o = await muatFile([berkasPalsu('catatan.jpg', 'teks-1')]);
  assert.equal(panggilan.length, 5);
  assert.match(o, /LAPORAN DOKUMEN: catatan \(foto\)\.txt/);
  assert.equal(run('Dokumen.daftar().length'), 1);

  // ── Foto kosong ──
  reset();
  o = await muatFile([berkasPalsu('kosong.jpg', 'kosong-1')]);
  assert.match(o, /tidak ada tabel sumber daya/);

  // ── ZIP: foto + csv + file tak dipakai (tidak boleh diurai) ──
  reset();
  const zipBuf = buatZip([
    ['foto/bagus-a.jpg', 'bagus-a'],
    ['foto/bagus-b.jpg', 'bagus-b'],
    ['sampah.bin', 'x'.repeat(500)],
    ['data.csv', fs.readFileSync(path.join(CONFIG.contoh, 'penjualan.csv'), 'utf8')]
  ]);
  ctx.ZB = berkasPalsu('paket.zip', zipBuf);

  const z = JSON.parse(await vm.runInContext(
    'Zip.buka(ZB, { saring: n => /\\.(jpg|csv)$/.test(n) }).then(r => JSON.stringify(r.map(x => [x.nama, !!x.blob, !!x.abaikan])))',
    ctx
  ));
  assert.deepEqual(z, [
    ['foto/bagus-a.jpg', true, false],
    ['foto/bagus-b.jpg', true, false],
    ['sampah.bin', false, true],
    ['data.csv', true, false]
  ]);

  o = await muatFile([ctx.ZB]);
  assert.match(o, /ZIP paket\.zip berisi 4 file: 2 foto, 1 dokumen, 1 file lain diabaikan/);
  assert.match(o, /\(2 foto\)/);
  assert.match(o, /LAPORAN DOKUMEN: data\.csv/);
  assert.match(o, /Selesai dalam/);

  // ── Mesin OCR tidak bisa dibuat (mis. offline): pesan jelas, bukan macet ──
  reset();
  run('Berkas.tutupKolam()');
  ctx.Tesseract = { createWorker: async () => { throw new Error('tidak ada internet'); } };
  o = await muatFile([berkasPalsu('x.jpg', 'bagus-9')]);
  assert.match(o, /Pembaca foto belum bisa dipakai/);
});

/* ▶ LANJUT KE BAGIAN 3 ⬇ */

await suite('ZIP — sampah, urutan alami, kompresi, komentar, rusak', async () => {
  // ── File sampah dibuang, urutan alami, entri tanpa kompresi ──
  const zb = berkasPalsu('campur.zip', buatZip([
    ['foto/shot-2.jpg', 'var-2', 'simpan'],
    ['foto/shot-10.jpg', 'var-10'],
    ['foto/shot-1.jpg', 'var-1', 'simpan'],
    ['__MACOSX/foto/._shot-1.jpg', 'x'],
    ['foto/._shot-2.jpg', 'x'],
    ['.DS_Store', 'x'],
    ['Thumbs.db', 'x'],
    ['foto/', '']
  ], 'dibuat oleh uji'));
  ctx.ZC = zb;

  const r = JSON.parse(await vm.runInContext(
    'Zip.buka(ZC, { urut: true }).then(async r => JSON.stringify(await Promise.all(r.map(async x => [x.nama, x.blob ? await x.blob.text() : null]))))',
    ctx
  ));
  assert.deepEqual(r, [
    ['foto/shot-1.jpg', 'var-1'],
    ['foto/shot-2.jpg', 'var-2'],
    ['foto/shot-10.jpg', 'var-10']
  ]);

  // ── Melewati batas jumlah ditandai, bukan hilang diam-diam ──
  const dua = JSON.parse(await vm.runInContext(
    'Zip.buka(ZC, { maks: 2 }).then(r => JSON.stringify(r.map(x => [x.nama, !!x.lewati])))',
    ctx
  ));
  assert.deepEqual(
    dua.map(x => x[1]),
    [false, false, true],
    'melewati batas jumlah ditandai, bukan hilang diam-diam'
  );

  // ── Bukan ZIP → reject dengan pesan jelas ──
  ctx.BUKAN = berkasPalsu('x.zip', 'ini bukan zip sama sekali, hanya teks biasa yang panjang');
  await assert.rejects(vm.runInContext('Zip.buka(BUKAN)', ctx), /bukan ZIP/);

  // ── ZIP rusak lewat Berkas.muat → catatan jelas, tidak crash ──
  reset();
  const o = await muatFile([berkasPalsu('rusak.zip', 'isi sembarang bukan zip tetapi cukup panjang')]);
  assert.match(o, /rusak\.zip: gagal dibuka/);
});

await suite('60 foto — ZIP besar, resep belajar, laporan ringkas', async () => {
  const lamaTeks = ctx.FAKE_TEKS;
  run('Berkas.tutupKolam()');
  ctx.Tesseract = {
    createWorker: async () => {
      pekerjaDibuat++;
      return {
        setParameters: async () => {},
        recognize: async c => { panggilan.push(c); return { data: { text: ctx.FAKE_TEKS(c) } }; },
        terminate: async () => {}
      };
    }
  };
  ctx.FAKE_TEKS = c => {
    let m = c.nama.match(/^var-(\d+)$/);
    if (m) {
      const n = +m[1];
      return 'Food ' + n + '.0M ' + (n + 1) + '.0M\n'
        + 'Kayu 2.0M 3.0M\n'
        + 'Stone ' + n + '0.0K ' + n + '1.0K\n'
        + 'Emas ' + n + '.000 ' + (n + 1) + '.000';
    }
    m = c.nama.match(/^resep-(\d+)$/);
    if (m) {
      // potongan tabel selalu kurang, seluruh layar lengkap → memaksa resep belajar
      return c.tabel
        ? 'Food 1.0M 2.0M'
        : 'Food 1.0M 2.0M\nKayu 1.0M 2.0M\nStone 1.0K 2.0K\nEmas 1.000 2.000';
    }
    return lamaTeks(c);
  };

  // ── 60 foto dalam satu ZIP, urutan nama sengaja diacak ──
  const nomor = Array.from({ length: 60 }, (_, i) => i + 1)
    .sort((a, b) => ((a * 37) % 61) - ((b * 37) % 61));
  reset();
  pekerjaDibuat = 0;
  const waktu = Date.now();
  let o = await muatFile([
    berkasPalsu('enampuluh.zip', buatZip(nomor.map(n => ['shot-' + n + '.jpg', 'var-' + n]), 'ZIP uji'))
  ]);
  assert.ok(Date.now() - waktu < 5000, 'alur 60 foto harus cepat (mesin palsu)');
  assert.match(o, /ZIP enampuluh\.zip berisi 60 file: 60 foto/);
  assert.match(o, /LAPORAN SUMBER DAYA \(60 foto\)/);
  assert.match(o, /RINCIAN PER FOTO/);
  assert.match(o, /ANALISA/);
  assert.match(o, /Terbaca lengkap dan valid: 60 dari 60 foto/);
  assert.match(o, /\n1\. shot-1\.jpg — Food 2M/);
  assert.match(o, /\n10\. shot-10\.jpg — Food 11M/);
  assert.match(o, /\n60\. shot-60\.jpg — Food 61M/);
  assert.match(o, /Food: 1\.89B/);
  assert.match(o, /RSS terbanyak: foto 60/);
  assert.match(o, /RSS tersedikit: foto 1 /);
  assert.ok(!/kembar persis/.test(o), 'angka semua berbeda, tidak ada yang kembar');
  assert.ok(!/Foto 1: shot/.test(o), 'laporan ringkas tidak mengulang tiap foto tiga baris');
  assert.ok(
    pekerjaDibuat >= 1 && pekerjaDibuat <= 4,
    'kolam maksimal 4 mesin untuk 60 foto, dibuat ' + pekerjaDibuat
  );
  assert.equal(panggilan.length, 60, 'tiap foto bagus cukup satu kali OCR');
  assert.equal(run('Berkas.ekspor().foto.length'), 60);

  // ── Tanya jawab atas 60 foto ──
  assert.match(jw('berapa foto yang terbaca'), /60 foto/);
  assert.match(jw('5 foto food terbanyak'), /foto 60[\s\S]*Foto 59[\s\S]*dan 55 foto lainnya/);
  assert.match(jw('foto mana yang emasnya di atas 50K'), /11 dari 60 foto[\s\S]*Foto 50 \(shot-50\.jpg\)/);
  assert.match(jw('ada duplikat?'), /Tidak ada foto dengan angka kembar/);
  assert.match(jw('foto mana yang foodnya terendah'), /Tersedikit Food[\s\S]*foto 1 /);
  assert.match(jw('ada foto bermasalah?'), /Semua 60 foto terbaca lengkap/);
  assert.match(jw('hapus foto 3, 5'), /Foto 3, 5 sudah aku buang[\s\S]*58 foto/);
  assert.match(jw('berapa foto'), /58 foto/);
  assert.match(jw('hapus foto 99'), /tidak ada/);
  assert.match(jw('berapa foto'), /58 foto/);
  assert.match(jw('hapus semua foto'), /sudah dihapus/);
  assert.equal(tanya('berapa foto'), null);

  run('Dokumen.tambah(Dokumen.dariTeks("penjualan.csv", CSV))');
  assert.match(jw('hapus foto 2'), /Belum ada foto/);
  assert.equal(
    run('Dokumen.daftar().length'), 1,
    'dokumen tidak ikut terhapus oleh "hapus foto 2"'
  );

  // ── Resep belajar: foto pertama gagal 3 percobaan, foto berikutnya pakai resep ──
  reset();
  o = await muatFile(Array.from({ length: 12 }, (_, i) => berkasPalsu('r' + i + '.jpg', 'resep-' + i)));
  assert.match(o, /\(12 foto\)/);
  assert.ok(
    panggilan.length <= 3 * 5 + 7,
    'resep dipakai ulang di dalam satu kelompok, panggilan: ' + panggilan.length
  );
  assert.ok(mem.has('nara.resepFoto.v1'), 'resep tersimpan di perangkat');

  mem.delete('nara.fotoCache.v2');
  panggilan = [];
  o = await muatFile([
    berkasPalsu('baru1.jpg', 'resep-101'),
    berkasPalsu('baru2.jpg', 'resep-102')
  ]);
  assert.equal(panggilan.length, 2, 'resep yang tersimpan dipakai sejak foto pertama: satu OCR per foto');
  assert.ok(panggilan.every(c => c.tabel === false), 'resep = seluruh layar');

  // ── Laporan kecil tetap rinci per foto ──
  reset();
  o = await muatFile([berkasPalsu('a.jpg', 'var-1'), berkasPalsu('b.jpg', 'var-2')]);
  assert.match(o, /Foto 1: a\.jpg/);
  assert.ok(!/RINCIAN PER FOTO/.test(o));

  ctx.FAKE_TEKS = lamaTeks;
});

/* ═══════════════════════════════════════════════════════════
 * 9. SUMMARY
 * ═══════════════════════════════════════════════════════════ */

prosesSelesai();

})().catch(e => {
  console.error(e);
  process.exitCode = 1;
});