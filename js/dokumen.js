/* DOKUMEN (Nara 2.1) — baca file (CSV, TSV, Excel, Word, JSON, teks), buat laporan otomatis,
 * dan jawab pertanyaan tentang isinya.
 *
 * Semua dihitung dari isi file — tidak ada angka yang ditebak. Data disimpan sebagai
 * JSON biasa supaya bisa masuk riwayat chat.
 *
 * Alur: baca() → dokumen { nama, jenis, teks, tabel[] } → laporan() → jawab(pertanyaan).
 *
 * API publik: baca, dariTeks, tambah, laporan, jawab, sebut, ekspor, impor, daftar, angkaSel, kosongkan
 */
const Dokumen = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA & STATE
   * ═══════════════════════════════════════════════════════════ */

  const MAKS = Object.freeze({ baris: 3000, kolom: 40, teks: 40000, dok: 8 });
  let docs = [];
  const CACHE = new WeakMap();          // tabel → meta kolom (lihat `meta`)

  /* ═══════════════════════════════════════════════════════════
   * 1. HELPER TEKS & FORMAT
   * ═══════════════════════════════════════════════════════════ */

  const norm = s => String(s ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const fmt = (n, d = 2) => Number.isFinite(n)
    ? n.toLocaleString('id-ID', { maximumFractionDigits: d })
    : '-';

  const kata = s => norm(s).split(' ').filter(Boolean);
  const unik = a => [...new Set(a)];

  /* ═══════════════════════════════════════════════════════════
   * 2. PARSING ANGKA DARI SEL
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Parse angka dari isi sel. Paham:
   *   "Rp 15.000"    → 15000
   *   "1.234,56"     → 1234.56   (format Indonesia)
   *   "1,234.56"     → 1234.56   (format Inggris)
   *   "12%"          → 12
   *   "(500)"        → -500
   *   "2,5K"         → 2500
   *
   * @param {*} v - isi sel (string/number)
   * @returns {number} NaN kalau bukan angka
   */
  function angkaSel(v) {
    if (typeof v === 'number') return v;
    let s = String(v ?? '').trim();
    if (!s) return NaN;

    const neg = /^\(.*\)$/.test(s);
    // Buang simbol mata uang di depan dan `%`/kurung di belakang.
    s = s.replace(/^[(\s]*(rp\.?|idr|usd|us\$|\$|€|£)?\s*/i, '')
         .replace(/[)\s]*%?[)\s]*$/, '')
         .replace(/\s+/g, '');

    const m = s.match(/^(-?)(\d[\d.,]*)([kmb])?$/i);
    if (!m) return NaN;

    let n = m[2];
    const titik = (n.match(/\./g) || []).length;
    const koma = (n.match(/,/g) || []).length;

    if (titik && koma) {
      // Ada dua jenis separator → yang terakhir = desimal, sisanya ribuan.
      const d = Math.max(n.lastIndexOf('.'), n.lastIndexOf(','));
      n = n.slice(0, d).replace(/[.,]/g, '') + '.' + n.slice(d + 1);
    } else if (titik + koma > 1) {
      // Banyak separator sejenis → semuanya pemisah ribuan.
      n = n.replace(/[.,]/g, '');
    } else if (titik + koma === 1) {
      const d = n.search(/[.,]/);
      const digitSetelah = n.length - d - 1;
      // Tiga digit setelah separator + sebelum ≤ 3 → kemungkinan thousand separator (mis. "1,000").
      if (!m[3] && digitSetelah === 3 && d <= 3) n = n.replace(/[.,]/, '');
      else n = n.replace(',', '.');  // desimal
    }

    const x = parseFloat(n) * (m[1] ? -1 : 1) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[3] || '').toLowerCase()] || 1);
    return neg ? -Math.abs(x) : x;
  }

  /* ═══════════════════════════════════════════════════════════
   * 3. PARSING CSV / TSV
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Parse teks CSV/TSV jadi array baris (array sel).
   * Deteksi delimiter otomatis (`,` `;` `\t` `|`) berdasarkan 12 baris pertama.
   * Mendukung sel berkutip (dengan `""` sebagai escape).
   */
  function pisahCsv(teks) {
    const t = teks.replace(/^\uFEFF/, '');   // strip BOM

    // Deteksi delimiter: cari delimiter yang paling konsisten di baris-baris awal.
    const awal = t.split(/\r?\n/).filter(l => l.trim()).slice(0, 12);
    let d = ',', terbaik = -1;
    for (const c of [',', ';', '\t', '|']) {
      const n = awal.map(l => l.split(c).length - 1);
      if (!n.length || !n[0]) continue;
      const skor = n.filter(x => x === n[0]).length * 1000 + n[0];
      if (skor > terbaik) { terbaik = skor; d = c; }
    }

    // Parser CSV manual (tahan kutip multi-baris).
    const out = [];
    let baris = [], sel = '', kutip = false;
    const akhir = () => {
      baris.push(sel); sel = '';
      if (baris.some(c => c.trim() !== '')) out.push(baris);
      baris = [];
    };

    for (let i = 0; i < t.length && out.length < MAKS.baris; i++) {
      const ch = t[i];
      if (kutip) {
        if (ch === '"') {
          if (t[i + 1] === '"') { sel += '"'; i++; }
          else kutip = false;
        } else sel += ch;
      } else if (ch === '"' && sel === '') {
        kutip = true;
      } else if (ch === d) {
        baris.push(sel); sel = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && t[i + 1] === '\n') i++;
        akhir();
      } else {
        sel += ch;
      }
    }
    if (sel !== '' || baris.length) akhir();
    return out;
  }

  /* ═══════════════════════════════════════════════════════════
   * 4. BUAT TABEL
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Bangun struktur tabel dari array baris mentah.
   *  - Deteksi apakah baris pertama adalah header (≥60% sel non-numerik).
   *  - Header yang duplikat diberi `*` di belakang.
   *  - Semua sel di-cast ke string & trim.
   *
   * Return null kalau tidak ada baris / tidak ada kolom.
   */
  function buatTabel(nama, rows) {
    rows = rows.map(r => r.map(c => String(c ?? '').trim()));

    const lebar = Math.min(MAKS.kolom, Math.max(0, ...rows.map(r => r.length)));
    rows = rows.map(r => Array.from({ length: lebar }, (_, i) => r[i] ?? ''));
    if (!rows.length || !lebar) return null;

    const h = rows[0];
    const judul = rows.length > 1
      && h.filter(c => c && Number.isNaN(angkaSel(c))).length >= Math.max(1, h.filter(Boolean).length * 0.6)
      && h.filter(Boolean).length >= Math.ceil(lebar / 2);

    // Deduplikasi nama kolom.
    const pakai = new Set();
    const kepala = Array.from({ length: lebar }, (_, i) => {
      let n = (judul && h[i]) || 'Kolom ' + (i + 1);
      while (pakai.has(n)) n += '*';
      pakai.add(n);
      return n;
    });

    return {
      nama,
      kepala,
      baris: (judul ? rows.slice(1) : rows).slice(0, MAKS.baris)
    };
  }

  /* ═══════════════════════════════════════════════════════════
   * 5. KONSTRUKTOR DOKUMEN
   * ═══════════════════════════════════════════════════════════ */

  const dokTeks = (nama, teks, sumber, catatan = []) => ({
    nama, jenis: 'teks', sumber,
    teks: teks.replace(/\r/g, '').slice(0, MAKS.teks),
    tabel: [], catatan
  });

  const dokTabel = (nama, tabel, sumber, teks = '', catatan = []) => ({
    nama,
    jenis: tabel.length ? 'tabel' : 'teks',
    sumber,
    teks: teks.replace(/\r/g, '').slice(0, MAKS.teks),
    tabel, catatan
  });

  /* ═══════════════════════════════════════════════════════════
   * 6. PARSING JSON
   * ═══════════════════════════════════════════════════════════ */

  const cel = v => v == null ? ''
    : typeof v === 'object' ? JSON.stringify(v).slice(0, 200)
    : String(v);

  function ratakan(o, awal = '', dalam = 0, out = []) {
    for (const [k, v] of Object.entries(o)) {
      if (out.length >= 300) break;
      if (v && typeof v === 'object' && !Array.isArray(v) && dalam < 3) {
        ratakan(v, awal + k + '.', dalam + 1, out);
      } else {
        out.push([awal + k, cel(v)]);
      }
    }
    return out;
  }

  function dariJson(nama, teks) {
    let j;
    try { j = JSON.parse(teks); }
    catch (e) { return dokTeks(nama, teks, 'json', ['JSON ini tidak valid, jadi dibaca sebagai teks biasa.']); }

    let rows;
    if (Array.isArray(j) && j.length && j.every(x => x && typeof x === 'object' && !Array.isArray(x))) {
      // Array of objects → kolom = gabungan keys.
      const kunci = unik(j.slice(0, 300).flatMap(o => Object.keys(o))).slice(0, MAKS.kolom);
      rows = [kunci, ...j.map(o => kunci.map(k => cel(o[k])))];
    } else if (Array.isArray(j)) {
      rows = [['nilai'], ...j.map(x => [cel(x)])];
    } else if (j && typeof j === 'object') {
      rows = [['kunci', 'nilai'], ...ratakan(j)];
    } else {
      return dokTeks(nama, teks, 'json');
    }

    const t = buatTabel('JSON', rows);
    return dokTabel(nama, t ? [t] : [], 'json');
  }

  /* ═══════════════════════════════════════════════════════════
   * 7. PARSING XML (Word & Excel — keduanya ZIP berisi XML)
   * ═══════════════════════════════════════════════════════════ */

  const ent = s => s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  const isiTag = (xml, tag) => [...xml.matchAll(
    new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>', 'g')
  )].map(m => m[1]);

  const teksXml = xml => ent(
    xml.replace(/<w:tab\s*\/>/g, '\t')
       .replace(/<w:(?:br|cr)\s*\/>/g, '\n')
       .replace(/<\/w:p>/g, '\n')
       .replace(/<[^>]+>/g, '')
  );

  const bacaEntri = async (z, nama) => {
    const e = z.find(x => x.nama === nama && x.blob);
    return e ? e.blob.text() : '';
  };

  async function dariDocx(nama, blob) {
    const z = await Zip.buka(blob);
    let xml = await bacaEntri(z, 'word/document.xml');
    if (!xml) {
      return dokTeks(nama, '', 'docx', ['Isi Word tidak ditemukan di dalam file — mungkin file tidak lengkap atau rusak.']);
    }

    // Ganti tabel dengan placeholder "[Tabel N]", simpan tabel terpisah.
    const tabel = [];
    xml = xml.replace(/<w:tbl>[\s\S]*?<\/w:tbl>/g, m => {
      const rows = isiTag(m, 'w:tr').map(tr =>
        isiTag(tr, 'w:tc').map(tc => teksXml(tc).replace(/\s+/g, ' ').trim())
      );
      const t = buatTabel('Tabel ' + (tabel.length + 1), rows);
      if (t) tabel.push(t);
      return '<w:p><w:r><w:t>[Tabel ' + tabel.length + ']</w:t></w:r></w:p>';
    });

    return dokTabel(nama, tabel, 'docx', teksXml(xml).replace(/\n{3,}/g, '\n\n').trim());
  }

  /** Kolom referensi Excel → indeks 0-based: "AB12" → 27. */
  const kolomIdx = ref => {
    let n = 0;
    for (const c of ref.replace(/\d/g, '')) n = n * 26 + c.charCodeAt(0) - 64;
    return n - 1;
  };

  async function dariXlsx(nama, blob) {
    const z = await Zip.buka(blob);
    const bersama = isiTag(await bacaEntri(z, 'xl/sharedStrings.xml'), 'si')
      .map(si => ent(isiTag(si, 't').join('')));

    // Petakan relasi r:id → path file worksheet.
    const wb = await bacaEntri(z, 'xl/workbook.xml');
    const rel = await bacaEntri(z, 'xl/_rels/workbook.xml.rels');
    const target = {};
    for (const m of rel.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = (m[0].match(/\bId="([^"]+)"/) || [])[1];
      const to = (m[0].match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && to) target[id] = to.replace(/^\/?(xl\/)?/, 'xl/');
    }

    // Daftar sheet: [nama, path file].
    const lembar = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m, i) => ({
      nama: ent((m[0].match(/\bname="([^"]*)"/) || [])[1] || 'Sheet' + (i + 1)),
      file: target[(m[0].match(/\br:id="([^"]+)"/) || [])[1]]
        || 'xl/worksheets/sheet' + (i + 1) + '.xml'
    }));

    const tabel = [], catatan = [];
    for (const l of lembar) {
      const xml = await bacaEntri(z, l.file);
      if (!xml) continue;

      const rows = [];
      for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const baris = [];
        for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ref = (c[1].match(/\br="([A-Z]+\d+)"/) || [])[1];
          const tipe = (c[1].match(/\bt="([^"]+)"/) || [])[1];
          const isi = c[2] || '';
          const v = (isi.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
          let nilai = '';
          if (tipe === 's') nilai = bersama[+v] ?? '';
          else if (tipe === 'inlineStr') nilai = ent(isiTag(isi, 't').join(''));
          else if (tipe === 'b') nilai = v === '1' ? 'Ya' : 'Tidak';
          else if (v != null) nilai = ent(v);
          if (ref && kolomIdx(ref) < MAKS.kolom) baris[kolomIdx(ref)] = nilai;
        }
        rows.push(Array.from(baris, x => x ?? ''));
        if (rows.length > MAKS.baris) break;
      }

      const t = buatTabel(l.nama, rows.filter(r => r.some(x => x !== '')));
      if (t) tabel.push(t);
    }

    if (!tabel.length) catatan.push('Tidak ada data yang terbaca di Excel ini.');
    else catatan.push('Tanggal di Excel bisa tampil sebagai nomor seri (misalnya 45000).');
    return dokTabel(nama, tabel, 'xlsx', '', catatan);
  }

  /* ═══════════════════════════════════════════════════════════
   * 8. ENTRY POINT PARSING & BACA
   * ═══════════════════════════════════════════════════════════ */

  function dariTeks(nama, teks) {
    if (/\.json$/i.test(nama)) return dariJson(nama, teks);
    if (/\.(csv|tsv)$/i.test(nama)) {
      const t = buatTabel('Data', pisahCsv(teks));
      return t ? dokTabel(nama, [t], /tsv$/i.test(nama) ? 'tsv' : 'csv') : dokTeks(nama, teks, 'csv');
    }
    return dokTeks(nama, teks, /\.md$/i.test(nama) ? 'md' : 'txt');
  }

  async function baca(nama, blob) {
    if (/\.docx$/i.test(nama)) return dariDocx(nama, blob);
    if (/\.xlsx$/i.test(nama)) return dariXlsx(nama, blob);
    return dariTeks(nama, await blob.text());
  }

/* ═══════════════════════════════════════════════════════════
 * 9. ANALISIS TABEL — meta per kolom
 * ═══════════════════════════════════════════════════════════ */

/**
 * Hitung metadata tiap kolom tabel (numerik / teks).
 * Di-cache per objek tabel via WeakMap — recompute otomatis kalau tabel berubah.
 *
 * Kolom angka: { i, nama, nn, angka:true, kosong, nilai[], sel[], n, jumlah, min, maks, median, rata, id? }
 * Kolom teks:  { i, nama, nn, angka:false, kosong, sel[], hitung: [[nilai, count], …] }
 */
function meta(tab) {
  if (!tab || !Array.isArray(tab.kepala) || !Array.isArray(tab.baris)) return [];
  if (CACHE.has(tab)) return CACHE.get(tab);

  const m = tab.kepala.map((nama, i) => {
    const sel = tab.baris.map(r => r[i] ?? '');
    const isi = sel.filter(x => x !== '');
    const nilai = sel.map(angkaSel);
    const ada = nilai.filter(Number.isFinite);
    const angka = isi.length > 0 && ada.length / isi.length >= 0.8;

    const k = { i, nama, nn: norm(nama), angka, kosong: sel.length - isi.length, nilai, sel };

    if (angka) {
      const s = [...ada].sort((a, b) => a - b), n = s.length;
      Object.assign(k, {
        n,
        jumlah: s.reduce((a, b) => a + b, 0),
        min: s[0], maks: s[n - 1],
        median: n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2
      });
      k.rata = k.jumlah / n;
      k.id = /^(no|nomor|id|urut|kode)$/.test(k.nn);
    } else {
      const h = new Map();
      for (const x of isi) h.set(x, (h.get(x) || 0) + 1);
      k.hitung = [...h.entries()].sort((a, b) => b[1] - a[1]);
    }
    return k;
  });

  CACHE.set(tab, m);
  return m;
}

/* ═══════════════════════════════════════════════════════════
 * 10. DETEKSI PENCILAN (outlier)
 * ═══════════════════════════════════════════════════════════ */

const tanggal = v => /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}/.test(v);
const labelBaris = (tab, m, r) => {
  const t = m.find(k => !k.angka && !tanggal(k.sel.find(x => x) || ''))
    || m.find(k => !k.angka);
  return t && tab.baris[r][t.i] ? tab.baris[r][t.i] : 'baris ' + (r + 1);
};
const sebutBaris = (tab, r) =>
  tab.kepala.map((h, i) => h + ': ' + (tab.baris[r][i] || '-')).join(' · ');

/**
 * Cari outlier berdasarkan IQR × 3 (sangat longgar — hanya extreme).
 * Minimal butuh 8 nilai dan IQR > 0.
 */
function pencilan(k) {
  const s = k.nilai.filter(Number.isFinite).sort((a, b) => a - b);
  if (s.length < 8) return [];

  const q = p => s[Math.floor((s.length - 1) * p)];
  const iqr = q(0.75) - q(0.25);
  if (!iqr) return [];

  const lo = q(0.25) - 3 * iqr, hi = q(0.75) + 3 * iqr;
  return k.nilai.map((v, r) => [v, r])
    .filter(([v]) => Number.isFinite(v) && (v < lo || v > hi))
    .slice(0, 3);
}

/* ═══════════════════════════════════════════════════════════
 * 11. LAPORAN TABEL
 * ═══════════════════════════════════════════════════════════ */

function laporanTabel(tab) {
  const m = meta(tab), out = [];

  out.push('Tabel "' + tab.nama + '": ' + fmt(tab.baris.length, 0) + ' baris × ' + tab.kepala.length + ' kolom.');
  out.push('Kolom: ' + m.map(k => k.nama + ' (' + (k.angka ? 'angka' : 'teks') + ')').join(', '));

  const ang = m.filter(k => k.angka && !k.id);
  const txt = m.filter(k => !k.angka);

  if (ang.length) {
    out.push('', 'ANGKA');
    for (const k of ang) {
      out.push('• ' + k.nama + ': total ' + fmt(k.jumlah)
        + ', rata-rata ' + fmt(k.rata)
        + ', terendah ' + fmt(k.min)
        + ', tertinggi ' + fmt(k.maks)
        + (k.kosong ? ', kosong ' + k.kosong : ''));
    }
  }

  if (txt.length) {
    out.push('', 'TEKS');
    for (const k of txt.slice(0, 8)) {
      if (!k.hitung.length) { out.push('• ' + k.nama + ': kosong semua'); continue; }
      out.push('• ' + k.nama + ': ' + fmt(k.hitung.length, 0) + ' nilai berbeda'
        + (k.hitung[0][1] > 1
          ? '; terbanyak ' + k.hitung.slice(0, 3).map(([v, n]) => v + ' (' + n + ')').join(', ')
          : '')
        + (k.kosong ? '; kosong ' + k.kosong : ''));
    }
  }

  // Catatan kualitas data
  const cat = [];
  const kembar = tab.baris.length - new Set(tab.baris.map(r => r.join('\u0001'))).size;
  if (kembar > 0) cat.push(kembar + ' baris persis sama dengan baris lain.');

  const kos = m.filter(k => k.kosong).map(k => k.nama + ' ' + k.kosong);
  if (kos.length) cat.push('Sel kosong: ' + kos.slice(0, 6).join(', ') + '.');

  for (const k of ang) {
    const p = pencilan(k);
    if (p.length) {
      cat.push(k.nama + ' punya nilai yang jauh dari kebiasaan: '
        + p.map(([v, r]) => fmt(v) + ' (' + labelBaris(tab, m, r) + ')').join(', ')
        + '. Mungkin salah ketik, coba dicek.');
    }
  }

  if (cat.length) out.push('', 'CATATAN', ...cat.map(c => '• ' + c));
  return out.join('\n');
}

/* ═══════════════════════════════════════════════════════════
 * 12. ANALISIS & LAPORAN TEKS
 * ═══════════════════════════════════════════════════════════ */

const kalimat = t => (t.replace(/\s+/g, ' ').match(/[^.!?。]+[.!?。]*/g) || [])
  .map(s => s.trim()).filter(s => s.length > 3);

/** Kata kunci: token (dari Pengetahuan.tokens) yang sering muncul & bukan angka murni. */
function kataKunci(teks, n = 8) {
  const h = new Map();
  for (const t of Pengetahuan.tokens(teks)) {
    if (t.length > 2 && !/^\d+$/.test(t)) h.set(t, (h.get(t) || 0) + 1);
  }
  return [...h.entries()]
    .sort((a, b) => b[1] - a[1])
    .filter(([, c], i) => c > 1 || i < 5)
    .slice(0, n)
    .map(([t]) => t);
}

/** Ringkasan ekstraktif: pilih n kalimat dengan term-frequency tertinggi. */
function ringkas(teks, n = 3) {
  const ks = kalimat(teks).filter(s => s.length >= 25 && s.length <= 400);
  if (ks.length <= n) return ks;

  const tf = new Map();
  for (const t of Pengetahuan.tokens(teks)) tf.set(t, (tf.get(t) || 0) + 1);

  const skor = ks.map((s, i) => {
    const tk = Pengetahuan.tokens(s);
    return {
      i, s,
      v: tk.reduce((a, t) => a + (tf.get(t) || 0), 0) / Math.sqrt(tk.length || 1) * (i === 0 ? 1.2 : 1)
    };
  });
  return skor.sort((a, b) => b.v - a.v).slice(0, n).sort((a, b) => a.i - b.i).map(x => x.s);
}

function laporanTeks(d) {
  const t = d.teks, out = [];
  const ks = kalimat(t);
  const par = t.split(/\n\s*\n/).filter(x => x.trim()).length;

  out.push('Teks: ' + fmt(kata(t).length, 0) + ' kata, '
    + fmt(ks.length, 0) + ' kalimat, ' + par + ' paragraf.');

  // Heading (markdown) atau judul (baris pertama pendek tanpa titik).
  const judul = t.split('\n').map(l => l.trim())
    .filter(l => /^#{1,4}\s/.test(l))
    .map(l => l.replace(/^#+\s*/, '')).slice(0, 8);
  if (judul.length) out.push('Bagian: ' + judul.join(' • '));
  else {
    const a = (t.split('\n').find(l => l.trim()) || '').trim();
    if (a && a.length <= 80 && !/[.!?]$/.test(a)) out.push('Judul: ' + a);
  }

  const kk = kataKunci(t);
  if (kk.length) out.push('Kata kunci: ' + kk.join(', '));

  const r = ringkas(t);
  if (r.length) out.push('', 'RINGKASAN', ...r.map(s => '• ' + s));

  // Angka signifikan yang disebut di teks (≥2 digit atau persen).
  const ang = [...t.matchAll(
    /((?:[\p{L}]+\s+){0,3})((?:Rp\.?\s?)?\d[\d.,]*\s?(?:%|juta|ribu|miliar|[KMB]\b)?)/gu
  )].filter(x => /\d{2,}|%/.test(x[2])).slice(0, 8);
  if (ang.length) out.push('', 'ANGKA YANG DISEBUT', ...ang.map(x => '• ' + (x[1] + x[2]).trim()));

  return out.join('\n');
}

/* ═══════════════════════════════════════════════════════════
 * 13. LAPORAN DOKUMEN
 * ═══════════════════════════════════════════════════════════ */

/**
 * Susun laporan lengkap untuk satu dokumen.
 * @param {object} d - dokumen hasil `baca`
 * @returns {string}
 */
function laporan(d) {
  const out = [
    'LAPORAN DOKUMEN: ' + d.nama,
    'Jenis: ' + d.sumber.toUpperCase() + (d.jenis === 'tabel' ? ', tabel' : ', teks')
  ];

  if (d.teks) out.push('', laporanTeks(d));
  d.tabel.forEach(t => out.push('', laporanTabel(t)));
  if (d.catatan.length) out.push('', ...d.catatan.map(c => 'Catatan: ' + c));
  if (!d.teks && !d.tabel.length) out.push('', 'Isinya kosong atau belum bisa aku baca.');

  // Saran pertanyaan lanjutan.
  const kolAngka = d.tabel.length ? meta(d.tabel[0]).find(k => k.angka && !k.id) : null;
  out.push('', 'Silakan tanya, misalnya: '
    + (kolAngka
      ? '"total ' + kolAngka.nama.toLowerCase() + '", "rata-rata", "yang tertinggi", "ada berapa baris?"'
      : '"ringkas dokumen", "kata kuncinya apa?", atau pertanyaan tentang isinya'));

  return out.join('\n');
}

  /* ═══════════════════════════════════════════════════════════
   * 14. Q&A: TABEL
   * ═══════════════════════════════════════════════════════════ */

  const OP = [
    ['rata',   /\b(rata rata|rerata|average|mean)\b/],
    ['median', /\bmedian\b/],
    ['max',    /\b(tertinggi|terbesar|terbanyak|terbaik|terlaris|termahal|maksimum|maksimal|maks|max|paling (tinggi|besar|banyak|mahal|laris))\b/],
    ['min',    /\b(terendah|terkecil|tersedikit|termurah|minimum|minimal|min|paling (rendah|kecil|sedikit|murah))\b/],
    ['jumlah', /\b(total|jumlah|jumlahkan|sum|keseluruhan|seluruhnya|semuanya)\b/]
  ];
  const NAMA_OP = { rata: 'rata-rata', median: 'median', max: 'tertinggi', min: 'terendah', jumlah: 'total' };
  const SEPELE = new Set(['di', 'ke', 'ya', 'dan', 'itu', 'ini', 'ia', 'si', 'yg', 'se', 'ber', 'per', 'no', 'on', 'of', 'to', 'in', 'is', 'ada', 'apa', 'mu', 'ku']);
  const BARIS_KATA = /\b(baris|data|entri|record|catatan|orang|item|transaksi|produk|barang|siswa|karyawan|pelanggan|pesanan|entry)\b/;

  /**
   * Cocokkan nama kolom dengan query. Return daftar kolom terurut berdasarkan
   * skor kecocokan (nama persis > nama parsial > kata dalam nama).
   */
  function cocokKolom(m, qn, qk) {
    return m.map(k => {
      if (!k.nn) return { k, s: 0 };
      if ((' ' + qn + ' ').includes(' ' + k.nn + ' ')) {
        return { k, s: 1 + k.nn.length / 100 };
      }
      const hk = k.nn.split(' ');
      const ada = hk.filter(w => w.length > 2 && qk.has(w.replace(/s$/, '')) || qk.has(w)).length;
      return { k, s: hk.length && ada ? 0.9 * ada / hk.length : 0 };
    }).filter(x => x.s >= 0.5).sort((a, b) => b.s - a.s).map(x => x.k);
  }

  /**
   * Jawab pertanyaan tentang tabel.
   * @returns {{t: string, j: string[]}|null}
   */
  function jawabTabel(d, tab, q, qn, tegas) {
    const m = meta(tab), qk = new Set(qn.split(' ')), jejak = [];
    const awal = 'Dari ' + d.nama + (d.tabel.length > 1 ? ' (' + tab.nama + ')' : '') + ': ';

    const cols = cocokKolom(m, qn, qk);
    const ops = OP.find(([, re]) => re.test(qn));
    const op = ops && ops[0];

    // ── Saring baris: nilai teks yang disebut, syarat angka (>X / <X) ──
    let idx = tab.baris.map((_, r) => r);
    const syarat = [];
    const pakaiKol = new Set();

    for (const k of m.filter(x => !x.angka && x.hitung.length <= 500)) {
      const cocok = k.hitung.map(([v]) => [v, norm(v)])
        .filter(([, vn]) => vn.length >= 2 && !SEPELE.has(vn) && !/^\d+$/.test(vn)
          && (' ' + qn + ' ').includes(' ' + vn + ' '))
        .sort((a, b) => b[1].length - a[1].length)[0];
      if (cocok && !(cols[0] === k && qn.split(' ').length <= 2)) {
        idx = idx.filter(r => norm(tab.baris[r][k.i]) === cocok[1]);
        syarat.push(k.nama + ' = ' + cocok[0]);
        pakaiKol.add(k);
      }
    }

    const kolAngka = cols.filter(k => k.angka);
    const lebih = qn.match(/\b(?:lebih dari|di atas|diatas|lebih besar dari|melebihi)\s+([\d.,]+\s?[kmb]?)\b/);
    const kurang = qn.match(/\b(?:kurang dari|di bawah|dibawah|lebih kecil dari)\s+([\d.,]+\s?[kmb]?)\b/);
    const kb = kolAngka.find(k => !k.id) || m.find(k => k.angka && !k.id);
    if ((lebih || kurang) && kb) {
      const bt = lebih ? angkaSel(lebih[1]) : angkaSel(kurang[1]);
      if (Number.isFinite(bt)) {
        idx = idx.filter(r => lebih ? kb.nilai[r] > bt : kb.nilai[r] < bt);
        syarat.push(kb.nama + (lebih ? ' > ' : ' < ') + fmt(bt));
      }
    }

    const ket = syarat.length ? ' (syarat: ' + syarat.join(', ') + ')' : '';
    if (syarat.length) jejak.push('Saring baris: ' + syarat.join(', ') + ' → ' + idx.length + ' baris.');

    // ── Struktur tabel: pertanyaan tentang kolom ──
    if (/\b(berapa|jumlah)\b.*\bkolom\b|\b(nama|daftar|apa saja|apa aja)\b.*\bkolom\b|\bkolom apa\b|\bkolomnya\b/.test(qn)) {
      return {
        t: awal + tab.kepala.length + ' kolom: ' + tab.kepala.join(', ') + '.',
        j: ['Menjawab dari struktur tabel.']
      };
    }

    // ── Group by (per / setiap / berdasarkan / menurut) ──
    const grup = qn.match(/\b(?:per|tiap|setiap|berdasarkan|menurut|masing masing)\s+(\p{L}+(?: \p{L}+)?)/u);
    let gk = null;
    if (grup) {
      const w = grup[1].split(' ');
      gk = m.find(k => k.nn === grup[1] || k.nn === w[0])
        || m.find(k => k.nn.split(' ').includes(w[0]) && !k.angka);
    }
    if (gk) { pakaiKol.add(gk); jejak.push('Kelompokkan per kolom ' + gk.nama + '.'); }

    const hitungBaris = (/\b(berapa|jumlah|banyak\w*|ada berapa)\b/.test(qn) && BARIS_KATA.test(qn))
      || /\bbanyaknya\b/.test(qn);

    // ── Group-by dengan agregasi ──
    if (gk) {
      // Kalau user minta hitung baris (tanpa op eksplisit) → count, jangan pilih kolom angka.
      let kv = null;
      if (!(hitungBaris && !op)) {
        kv = kolAngka.find(k => k !== gk && !k.id)
          || (kolAngka.length
            ? null
            : (m.filter(k => k.angka && !k.id).length === 1 && !hitungBaris
              ? m.find(k => k.angka && !k.id)
              : null));
      }

      const h = new Map();
      for (const r of idx) {
        const g = tab.baris[r][gk.i] || '(kosong)';
        const x = h.get(g) || { n: 0, s: 0, a: 0 };
        x.n++;
        if (kv && Number.isFinite(kv.nilai[r])) { x.s += kv.nilai[r]; x.a++; }
        h.set(g, x);
      }
      const nilai = x => !kv ? x.n
        : op === 'rata' ? (x.a ? x.s / x.a : 0)
        : x.s;

      const daftar = [...h.entries()].sort((a, b) =>
        op === 'min' ? nilai(a[1]) - nilai(b[1]) : nilai(b[1]) - nilai(a[1]));

      const judul = !kv
        ? 'Jumlah baris per ' + gk.nama
        : (op === 'rata' ? 'Rata-rata ' : 'Total ') + kv.nama + ' per ' + gk.nama;

      jejak.push(kv ? 'Kolom angka: ' + kv.nama + '.' : 'Tidak ada kolom angka, jadi menghitung baris.');
      return {
        t: awal + judul + ket + ':\n'
          + daftar.slice(0, 10).map(([g, x]) =>
              '• ' + g + ': ' + fmt(nilai(x)) + (kv ? ' (' + x.n + ' baris)' : '')
            ).join('\n')
          + (daftar.length > 10 ? '\n… dan ' + (daftar.length - 10) + ' kelompok lain.' : ''),
        j: jejak
      };
    }

    // ── Jumlah baris ──
    if (hitungBaris && !(op && kolAngka.length)) {
      jejak.push('Menghitung baris.');
      return {
        t: awal + (syarat.length
          ? idx.length + ' baris cocok' + ket + ' dari ' + tab.baris.length + ' baris.'
          : 'ada ' + fmt(tab.baris.length, 0) + ' baris data.'),
        j: jejak
      };
    }

    // ── Hitung kolom angka ──
    let hit = kolAngka.filter(k => !k.id);
    const butuhAngka = op && !hitungBaris;
    if (butuhAngka && !hit.length) {
      const semua = m.filter(k => k.angka && !k.id);
      if (semua.length === 1 && (tegas || syarat.length)) hit = semua;
      else if (semua.length > 1 && (tegas || syarat.length)) {
        return {
          t: awal + 'kolom angka yang mana ya? Pilihannya: ' + semua.map(k => k.nama).join(', ')
            + '. Contoh: "' + NAMA_OP[op] + ' ' + semua[0].nama.toLowerCase() + '".',
          j: ['Operasi ' + NAMA_OP[op] + ' butuh kolom angka, tapi pesannya belum menyebut kolomnya.']
        };
      } else if (!semua.length && (tegas || syarat.length)) {
        return {
          t: awal + 'tidak ada kolom angka di tabel ini, jadi aku tidak bisa menghitung ' + NAMA_OP[op] + '.',
          j: jejak
        };
      }
    }

    if (hit.length && (op || !syarat.length)) {
      if (!idx.length) return { t: awal + 'tidak ada baris yang cocok' + ket + '.', j: jejak };

      const top = (qn.match(/\b(\d+)\s+(?:\p{L}+\s+)?(?:terbesar|tertinggi|teratas|terbanyak|terendah|terkecil|termurah|termahal|paling)/u)
        || qn.match(/\btop\s*(\d+)/) || [])[1];

      const baris = hit.slice(0, 4).map(k => {
        const v = idx.filter(r => Number.isFinite(k.nilai[r]));
        const s = v.map(r => k.nilai[r]);
        if (!s.length) return '• ' + k.nama + ': tidak ada angka' + ket;
        const jum = s.reduce((a, b) => a + b, 0);
        jejak.push(k.nama + ': ' + s.length + ' angka dihitung.');

        if (op === 'max' || op === 'min') {
          const urut = [...v].sort((a, b) =>
            op === 'max' ? k.nilai[b] - k.nilai[a] : k.nilai[a] - k.nilai[b]
          ).slice(0, Math.min(10, +top || 1));
          return '• ' + (op === 'max' ? 'Tertinggi' : 'Terendah') + ' ' + k.nama
            + (urut.length > 1 ? ' (' + urut.length + ')' : '') + ket + ':\n'
            + urut.map(r => '  - ' + fmt(k.nilai[r]) + ' pada ' + labelBaris(tab, m, r)).join('\n');
        }
        if (op === 'rata') return '• Rata-rata ' + k.nama + ': ' + fmt(jum / s.length) + ket + ' (dari ' + s.length + ' baris)';
        if (op === 'median') {
          const o = [...s].sort((a, b) => a - b), n = o.length;
          return '• Median ' + k.nama + ': ' + fmt(n % 2 ? o[(n - 1) / 2] : (o[n / 2 - 1] + o[n / 2]) / 2) + ket;
        }
        if (op === 'jumlah') return '• Total ' + k.nama + ': ' + fmt(jum) + ket + ' (dari ' + s.length + ' baris)';

        // Tanpa operasi + tanpa saringan → ringkasan statistik.
        if (!syarat.length) {
          return '• ' + k.nama + ': total ' + fmt(jum)
            + ', rata-rata ' + fmt(jum / s.length)
            + ', terendah ' + fmt(Math.min(...s))
            + ', tertinggi ' + fmt(Math.max(...s));
        }
        return '• ' + k.nama + ket + ': ' + v.slice(0, 5).map(r => fmt(k.nilai[r])).join(', ');
      });
      return { t: awal + '\n' + baris.join('\n'), j: jejak };
    }

    // ── Hanya saringan: tampilkan baris yang cocok ──
    if (syarat.length) {
      const tampil = idx.slice(0, 5).map(r => '• ' + sebutBaris(tab, r));
      return {
        t: awal + idx.length + ' baris cocok' + ket
          + (idx.length
            ? ':\n' + tampil.join('\n')
              + (idx.length > 5 ? '\n… dan ' + (idx.length - 5) + ' baris lain.' : '')
            : '.'),
        j: jejak
      };
    }

    // ── Nilai berbeda dari kolom teks ──
    const kt = cols.find(k => !k.angka);
    if (kt && /\b(unik|berbeda|macam|apa saja|apa aja|sebutkan|daftar)\b/.test(qn)) {
      return {
        t: awal + 'kolom ' + kt.nama + ' berisi ' + kt.hitung.length + ' nilai berbeda: '
          + kt.hitung.slice(0, 15).map(([v, n]) => v + ' (' + n + ')').join(', ')
          + (kt.hitung.length > 15 ? ', …' : '') + '.',
        j: ['Menghitung nilai berbeda di kolom ' + kt.nama + '.']
      };
    }
    if (kt && !kt.angka && (tegas || cols.length)) {
      return {
        t: awal + kt.nama + ': ' + kt.hitung.length + ' nilai berbeda; terbanyak '
          + kt.hitung.slice(0, 3).map(([v, n]) => v + ' (' + n + ')').join(', ')
          + (kt.kosong ? '; kosong ' + kt.kosong : '') + '.',
        j: ['Ringkasan kolom teks ' + kt.nama + '.']
      };
    }

    // ── Tampilkan baris awal ──
    if (/\b(tampilkan|lihat|tunjukkan|contoh|isi)\b.*\b(baris|data|tabel)\b|\b(baris|data) (pertama|awal)\b/.test(qn)) {
      return {
        t: awal + 'lima baris pertama:\n'
          + tab.baris.slice(0, 5).map((_, r) => '• ' + sebutBaris(tab, r)).join('\n'),
        j: ['Menampilkan baris awal.']
      };
    }

    return null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 15. Q&A: TEKS
   * ═══════════════════════════════════════════════════════════ */

  function jawabTeks(d, q, qn, tegas) {
    const awal = 'Dari ' + d.nama + ': ';

    if (/\b(ringkas|ringkasan|rangkum|rangkuman|intinya|inti|isi dokumen|isinya|tentang apa|bahas apa|simpulan|kesimpulan)\b/.test(qn)) {
      const r = ringkas(d.teks, 4);
      return r.length
        ? { t: awal + 'ringkasannya:\n' + r.map(s => '• ' + s).join('\n'), j: ['Memilih kalimat dengan kata paling sering dibahas.'] }
        : null;
    }

    if (/\bkata kunci|\btopik utama|\bpaling sering dibahas\b/.test(qn)) {
      return { t: awal + 'kata kuncinya: ' + kataKunci(d.teks, 10).join(', ') + '.', j: ['Menghitung kata yang paling sering muncul.'] };
    }

    if (/\b(berapa|jumlah)\b.*\b(kata|kalimat|paragraf)\b/.test(qn)) {
      return {
        t: awal + fmt(kata(d.teks).length, 0) + ' kata, ' + kalimat(d.teks).length
          + ' kalimat, ' + d.teks.split(/\n\s*\n/).filter(x => x.trim()).length + ' paragraf.',
        j: ['Menghitung langsung dari isi teks.']
      };
    }

    // Cari kalimat yang paling cocok dengan query (token overlap).
    const qt = unik(Pengetahuan.tokens(q)).filter(t => !/^(dokumen|file|berkas|laporan|isi|teks)$/.test(t));
    if (!qt.length) return null;

    const ks = kalimat(d.teks);
    const skor = ks.map((s, i) => {
      const st = new Set(Pengetahuan.tokens(s));
      return { i, s, v: qt.filter(t => st.has(t)).length / qt.length };
    }).filter(x => x.v > 0).sort((a, b) => b.v - a.v || a.i - b.i);

    if (!skor.length || skor[0].v < (tegas ? 0.3 : 0.6)) {
      return tegas
        ? { t: awal + 'aku tidak menemukan bagian yang menjawab itu. Coba pakai kata yang muncul di dokumennya, atau minta "ringkas dokumen".', j: ['Tidak ada kalimat yang cukup cocok (skor tertinggi ' + (skor[0] ? skor[0].v.toFixed(2) : '0') + ').'] }
        : null;
    }

    // Ambil 1-2 kalimat teratas.
    const pilih = [skor[0]];
    if (skor[1] && skor[1].v >= skor[0].v * 0.7 && Math.abs(skor[1].i - skor[0].i) > 0) pilih.push(skor[1]);
    pilih.sort((a, b) => a.i - b.i);

    return {
      t: awal + 'bagian yang paling cocok:\n'
        + pilih.map(x => '• ' + (x.i ? '… ' : '') + x.s).join('\n'),
      j: ['Mencari kalimat dengan kata kunci: ' + qt.join(', ') + '.', 'Skor tertinggi ' + pilih[0].v.toFixed(2) + '.']
    };
  }

  /* ═══════════════════════════════════════════════════════════
   * 16. SCORING DOKUMEN — pilih dokumen paling relevan
   * ═══════════════════════════════════════════════════════════ */

  const sebut = teks => {
    const qn = ' ' + norm(teks) + ' ';
    return docs.some(d =>
      kata(d.nama.replace(/\.[^.]+$/, '')).some(w => w.length > 2 && qn.includes(' ' + w + ' ')));
  };

  const namaSkor = (d, qn) =>
    kata(d.nama.replace(/\.[^.]+$/, '')).filter(w =>
      w.length > 2 && (' ' + qn + ' ').includes(' ' + w + ' ')).length;

  const tokenDok = new WeakMap();

  /**
   * Skor kecocokan dokumen dengan query:
   *  +3 per kata nama file yang cocok
   *  + jumlah kolom cocok + jumlah sel teks cocok
   *  + proporsi token teks dokumen yang ada di query
   */
  function skorDok(d, q, qn) {
    const qk = new Set(qn.split(' '));
    let s = namaSkor(d, qn) * 3;

    s += Math.max(0, ...d.tabel.map(t => {
      const m = meta(t);
      return cocokKolom(m, qn, qk).length
        + m.filter(k => !k.angka && k.hitung.length <= 500
            && k.hitung.some(([v]) => {
              const vn = norm(v);
              return vn.length >= 3 && (' ' + qn + ' ').includes(' ' + vn + ' ');
            })).length;
    }));

    if (d.teks) {
      if (!tokenDok.has(d)) tokenDok.set(d, new Set(Pengetahuan.tokens(d.teks)));
      const qt = unik(Pengetahuan.tokens(q));
      const ada = tokenDok.get(d);
      if (qt.length) s += qt.filter(t => ada.has(t)).length / qt.length;
    }

    // `catatan` juga dihitung (mis. "tanggal seri excel").
    if (d.catatan && d.catatan.length) {
      const ct = new Set(Pengetahuan.tokens(d.catatan.join(' ')));
      const qt = unik(Pengetahuan.tokens(q));
      if (qt.length) s += 0.5 * qt.filter(t => ct.has(t)).length / qt.length;
    }

    return s;
  }

  function pilihTabel(d, qn) {
    const qk = new Set(qn.split(' '));
    return d.tabel.map(t => ({
      t,
      s: cocokKolom(meta(t), qn, qk).length
        + (norm(t.nama) && (' ' + qn + ' ').includes(' ' + norm(t.nama) + ' ') ? 2 : 0)
        + t.baris.length / 1e6
    })).sort((a, b) => b.s - a.s)[0].t;
  }

  /* ═══════════════════════════════════════════════════════════
   * 17. DISPATCH UTAMA — jawab(teks)
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Jawab pertanyaan tentang dokumen yang tersimpan.
   * @param {string} teks - pertanyaan user
   * @param {boolean} [tegas=false] - true kalau user jelas menunjuk dokumen
   * @returns {{jawab, via:'berkas', jejak:string[]}|null}
   */
  function jawab(teks, tegas = false) {
    if (!docs.length) return null;
    const qn = norm(teks);
    if (!qn) return null;

    tegas = tegas || sebut(teks);
    const urut = docs.map((d, i) => ({
      d, i,
      s: skorDok(d, teks, qn),
      n: namaSkor(d, qn)
    })).sort((x, y) => y.s - x.s || y.i - x.i);

    const info = d => 'Dokumen: ' + d.nama
      + (docs.length > 1 ? ' (dari ' + docs.length + ' dokumen)' : '') + '.';

    // ── Permintaan laporan lengkap ──
    if (/\b(laporan|rekap|rekapan|analisis|analisa|ringkas(an)?|rangkum\w*)\b/.test(qn)
        && (tegas || docs.length === 1 || qn.split(' ').length <= 3)
        && !/\b(foto|gambar|rss)\b/.test(qn)
        && !/\bper\b/.test(qn)) {
      const d = urut[0].d;

      // "ringkas" pada teks-only → ringkasan biasa.
      if (/\b(ringkas|ringkasan|rangkum|rangkuman)\b/.test(qn) && d.teks && !d.tabel.length) {
        const r = jawabTeks(d, teks, qn, tegas);
        if (r) return { jawab: r.t, via: 'berkas', jejak: [info(d), ...r.j] };
      }

      const pilih = urut[0].n || docs.length === 1 ? [d] : docs.slice(-3);
      return {
        jawab: pilih.map(laporan).join('\n\n'),
        via: 'berkas',
        jejak: [
          pilih.length > 1
            ? 'Pesan tidak menyebut nama file, jadi ' + pilih.length + ' dokumen terakhir dilaporkan.'
            : info(d),
          'Menyusun laporan dari isi dokumen.'
        ]
      };
    }

    // ── Coba jawab dengan dokumen paling cocok dulu ──
    for (const { d } of urut) {
      let r = null;
      if (d.tabel.length) r = jawabTabel(d, pilihTabel(d, qn), teks, qn, tegas && d === urut[0].d);
      if (!r && d.teks) r = jawabTeks(d, teks, qn, tegas && d === urut[0].d);
      if (r) return { jawab: r.t, via: 'berkas', jejak: [info(d), ...r.j] };
    }

    // ── Tidak ada yang cocok ──
    const d = urut[0].d;
    return tegas
      ? {
          jawab: 'Dari ' + d.nama + ': aku belum menemukan jawabannya. Coba sebut nama kolomnya, '
            + 'atau ketik "laporan dokumen" untuk melihat ringkasan dan kolom yang ada.',
          via: 'berkas',
          jejak: [info(d), 'Tidak ada kolom atau kalimat yang cocok.']
        }
      : null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 18. DAFTAR DOKUMEN (state API)
   * ═══════════════════════════════════════════════════════════ */

  function tambah(d) {
    docs = docs.filter(x => x.nama !== d.nama);
    docs.push(d);
    if (docs.length > MAKS.dok) docs = docs.slice(-MAKS.dok);
    return d;
  }

  const ekspor = () => docs.map(d => ({
    ...d,
    tabel: d.tabel.map(t => ({ nama: t.nama, kepala: t.kepala, baris: t.baris }))
  }));

  const impor = arr => {
    docs = (Array.isArray(arr) ? arr : [])
      .filter(d => d && typeof d.nama === 'string' && Array.isArray(d.tabel))
      .map(d => ({
        nama: d.nama, jenis: d.jenis, sumber: d.sumber || 'txt',
        teks: d.teks || '', tabel: d.tabel, catatan: d.catatan || []
      }))
      .slice(-MAKS.dok);
  };

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return {
    baca, dariTeks, tambah, laporan, jawab, sebut,
    ekspor, impor, angkaSel,
    daftar: () => docs,
    kosongkan: () => { docs = []; }
  };
})();
