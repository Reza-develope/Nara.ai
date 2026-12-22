/* BERKAS (Nara 2.2) — terima foto / ZIP / dokumen.
 *
 * Foto tabel "Sumber Daya" Rise of Kingdoms dibaca lewat OCR (Tesseract.js dari CDN,
 * perlu internet; mesin OCR dipakai ulang, dipanaskan lebih dulu, foto dibaca paralel).
 * Dokumen (CSV, Excel, Word, JSON, teks) dibaca oleh js/dokumen.js.
 * Lalu laporan dibuat dan pertanyaan lanjutan dijawab dari isinya.
 *
 * Pembacaan foto dibuat tahan salah baca: beberapa percobaan OCR, nama baris yang
 * toleran, cadangan berdasarkan urutan baris, dan pemeriksaan "dari item" tidak
 * boleh lebih besar dari "total". Angka meragukan ditandai, bisa dikoreksi
 * dengan perintah "koreksi".
 *
 * API publik: muat, jawab, parse, laporan, koreksi, ekspor, impor, panaskan,
 *             bersihkanCache, tutupKolam, ada, onUbah (hook), buka/siapkan/pustaka
 */
const Berkas = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA & STATE
   * ═══════════════════════════════════════════════════════════ */

  /** Sumber daya yang dikenali dari tabel Sumber Daya.
   *  [id, label, pola-OCR (longgar), pola-pesan-user] */
  const JENIS = Object.freeze([
    ['food',  'Food',  /f[o0]{2}d|makanan|jagung/i,       /\b(food|makanan|jagung)(?:nya)?\b/i],
    ['wood',  'Kayu',  /\bka[yv]u|w[o0]{2}d/i,            /\b(kayu|wood)(?:nya)?\b/i],
    ['stone', 'Stone', /st[o0]ne|\bbatu/i,                /\b(stone|batu)(?:nya)?\b/i],
    ['gold',  'Emas',  /(?:^|[^a-z])[a-z]?(?:[ef]mas|ernas|g[o0]ld|g[o0]{2}d)/i, /\b(emas|gold|good)(?:nya)?\b/i]
  ]);

  const GAMBAR = /\.(png|jpe?g|webp|bmp)$/i;
  const TEKS   = /\.(txt|csv|tsv|md|json|docx|xlsx)$/i;
  const BELUM  = /\.(pdf|xls|doc|ppt|pptx|odt|ods)$/i;

  let foto = [];                            // daftar foto yang sudah dibaca
  const api = { onUbah: null };             // hook + properti publik
  const ubah = () => { try { if (api.onUbah) api.onUbah(); } catch (e) { /* abaikan */ } };

  /* ═══════════════════════════════════════════════════════════
   * 1. FORMAT ANGKA
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Parse angka dari string OCR atau input user.
   *  - Dengan suffix K/M/B: kalikan; koma diperlakukan desimal (`1,5K` → 1500).
   *  - Tanpa suffix: format Indonesia — titik = ribuan (hanya jika diikuti 3 digit),
   *    koma = desimal. Contoh: `15.000` → 15000; `1,5` → 1.5; `15.5` → 15.5.
   */
  const angka = (n, s) => {
    if (s) {
      const mult = { K: 1e3, M: 1e6, B: 1e9 }[s.toUpperCase()] || 1;
      return parseFloat(n.replace(',', '.')) * mult;
    }
    if (n.includes(',')) {
      // Format Indonesia: titik = ribuan, koma = desimal.
      return Number(n.replace(/\./g, '').replace(',', '.'));
    }
    if (/^\d{1,3}(?:\.\d{3})+$/.test(n)) {
      // Semua titik di posisi ribuan → semua titik adalah pemisah ribuan.
      return Number(n.replace(/\./g, ''));
    }
    return Number(n);
  };

  /** Tampilkan angka ringkas: 1500 → "1.5K", 2_000_000 → "2M". */
  const rapi = v => {
    const [bagi, s] = v >= 1e9 ? [1e9, 'B']
      : v >= 1e6 ? [1e6, 'M']
      : v >= 1e3 ? [1e3, 'K']
      : [1, ''];
    return (v / bagi).toLocaleString('en-US', { maximumFractionDigits: 2 }) + s;
  };

  /**
   * Satu token OCR → angka atau null.
   * Huruf yang sering tertukar dengan angka (O, l, I, S) dibetulkan,
   * asalkan ada minimal satu digit asli di dalamnya.
   */
  function angkaToken(t) {
    t = t.replace(/^[^\w|]+|[^\w|]+$/g, '');
    const m = t.match(/^([0-9OoIl|Ss][0-9OoIl|Ss.,]*)([KkMmBb])?$/);
    if (!m || !/[0-9]/.test(m[1])) return null;
    const n = m[1].replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/[Ss]/g, '5');
    return /^\d+(?:[.,]\d+)*$/.test(n) ? angka(n, m[2]) : null;
  }

  /** Ambil semua angka dari satu baris OCR. */
  function angkaBaris(s) {
    const tok = s.split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < tok.length; i++) {
      let t = tok[i];
      // "13.8 M" terpisah spasi → gabungkan dulu sebelum parse.
      if (i + 1 < tok.length && /\d$/.test(t) && /^[KMBkmb]$/.test(tok[i + 1])) {
        t += tok[++i];
      }
      const v = angkaToken(t);
      if (v != null) out.push(v);
    }
    return out;
  }

  /** Parse satu angka dari teks user ("51000", "70K"). Return NaN kalau gagal. */
  const angkaTeks = s => {
    const m = String(s).trim().match(/^([\d.,]+)\s?([kmb])?$/i);
    return m ? angka(m[1], m[2]) : NaN;
  };

  /* ═══════════════════════════════════════════════════════════
   * 2. MEMBACA HASIL OCR
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Pecah hasil OCR jadi baris-baris { id, a }.
   * Baris yang namanya tidak dikenali diberi id = null — bisa diisikan
   * kemudian oleh `parse` berdasarkan urutan.
   */
  function bacaBaris(teks) {
    return teks.split('\n').map(baris => {
      let id = null, sisa = baris;
      for (const j of JENIS) {
        const m = baris.match(j[2]);
        if (m) { id = j[0]; sisa = baris.slice(m.index + m[0].length); break; }
      }
      return { id, a: angkaBaris(sisa) };
    }).filter(r => r.a.length);
  }

  /**
   * Bentuk { item, total } dari array angka.
   *  ≥2 angka: dua angka terakhir = item, total.
   *  1 angka: total saja.
   */
  const ambil = (a, via) => {
    const d = a.length >= 2
      ? { item: a[a.length - 2], total: a[a.length - 1] }
      : { item: null, total: a[0] };
    if (via) d.via = via;
    return d;
  };

  /** Valid: harus punya item dan item ≤ total. */
  const sah = d => !!d && d.item != null && d.item <= d.total;

  /**
   * Parse hasil OCR jadi objek { food, wood, stone, gold }.
   * Baris bernama dikenali langsung dipakai.
   * Baris tanpa nama diisikan berurutan ke sumber daya yang masih kosong,
   * hanya kalau jumlahnya pas — kalau tidak, "tidak terbaca" lebih baik
   * daripada salah tempat.
   */
  function parse(teks) {
    const baris = bacaBaris(teks);
    const data = {};
    for (const r of baris) if (r.id && !data[r.id]) data[r.id] = ambil(r.a);

    const hilang = JENIS.map(j => j[0]).filter(id => !data[id]);
    const tanpa = baris.filter(r => !r.id && r.a.length >= 2);
    if (hilang.length && hilang.length === tanpa.length) {
      hilang.forEach((id, i) => { data[id] = ambil(tanpa[i].a, 'urutan'); });
    }
    return data;
  }

  /** Semua 4 sumber daya valid (punya item ≤ total)? */
  const lengkap = d => JENIS.every(j => sah(d[j[0]]));

  /**
   * Gabungkan beberapa percobaan OCR. Prioritas per sumber daya:
   *  1. Yang sah (item ≤ total)
   *  2. Yang punya dua angka (item + total)
   *  3. Apa saja yang ada
   */
  function gabung(daftar) {
    const out = {};
    for (const [id] of JENIS) {
      const c = daftar.map(d => d[id]).filter(Boolean);
      const pilih = c.find(sah) || c.find(x => x.item != null) || c[0];
      if (pilih) out[id] = pilih;
    }
    return out;
  }

  /* ═══════════════════════════════════════════════════════════
   * 3. LAPORAN
   * ═══════════════════════════════════════════════════════════ */

  const RINGKAS = 8; // >8 foto: jumlah + analisa dulu, rincian cukup satu baris per foto

  /** Tanda tangan angka (item/total) untuk deteksi foto kembar. */
  const tanda = d => JENIS.map(([id]) => {
    const x = d[id];
    return x ? x.item + '/' + x.total : '-';
  }).join('|');

  /**
   * Periksa kualitas bacaan dan deteksi foto kembar.
   *  cek    = peringatan per foto×resource (pakai `jenis` — bisa subset).
   *  kembar = grup nomor foto 1-indexed dengan tanda tangan sama
   *           (pakai JENIS penuh — foto kembar berarti identik di semua resource).
   */
  function periksa(daftar, jenis) {
    const cek = [], peta = new Map();

    daftar.forEach((f, i) => {
      for (const [id, label] of jenis) {
        const d = f.data[id];
        const no = 'foto ' + (i + 1) + ' ' + label;
        if (!d) cek.push(no + ' tidak terbaca');
        else if (d.item == null) cek.push(no + ' hanya terbaca satu angka');
        else if (d.item > d.total) cek.push(no + ': angka item lebih besar dari total');
        else if (d.via === 'urutan') cek.push(no + ' dibaca dari urutan baris, bukan dari namanya');
      }
      if (JENIS.every(([id]) => f.data[id])) {
        const k = tanda(f.data);
        peta.set(k, [...(peta.get(k) || []), i + 1]);
      }
    });

    return { cek, kembar: [...peta.values()].filter(g => g.length > 1) };
  }

  const teksKembar = kembar =>
    'ℹ Angka foto ini kembar persis: '
    + kembar.map(g => 'foto ' + g.join(', ')).join('; ')
    + '. Kalau itu foto yang sama, ketik misalnya: hapus foto '
    + kembar.flatMap(g => g.slice(1)).join(', ');

  const potongCek = cek => cek.length > 12
    ? cek.slice(0, 12).join('; ') + '; dan ' + (cek.length - 12) + ' lainnya'
    : cek.join('; ');

  /**
   * Susun laporan sumber daya dari daftar foto.
   * @param {Array<{nama: string, data: object}>} daftar
   * @param {string[]} [pilih] - filter id sumber daya (opsional)
   */
  function laporan(daftar, pilih) {
    const jenis = JENIS.filter(j => !pilih || !pilih.length || pilih.includes(j[0]));
    const { cek, kembar } = periksa(daftar, jenis);
    const ringkas = daftar.length > RINGKAS;
    const out = ['LAPORAN SUMBER DAYA (' + daftar.length + ' foto)'];

    /** Jumlah satu kolom untuk satu resource di semua foto. */
    const jumlahKol = (id, kol = 'total') =>
      daftar.reduce((s, f) => s + (f.data[id]?.[kol] || 0), 0);

    const jumlah = () => {
      const b = ['', 'JUMLAH SEMUA FOTO'];
      let semua = 0, item = 0;
      for (const [id, label] of jenis) {
        const t = jumlahKol(id), it = jumlahKol(id, 'item');
        semua += t; item += it;
        b.push('• ' + label + ': ' + rapi(t) + ' (dari item ' + rapi(it) + ')');
      }
      if (jenis.length > 1) b.push('• Total RSS: ' + rapi(semua) + ' (dari item ' + rapi(item) + ')');
      return b;
    };

    const per = f => jenis.reduce((s, [id]) => s + (f.data[id]?.total || 0), 0);

    if (!ringkas) {
      daftar.forEach((f, i) => {
        out.push('', 'Foto ' + (i + 1) + ': ' + f.nama);
        for (const [id, label] of jenis) {
          const d = f.data[id];
          out.push(!d
            ? '• ' + label + ': tidak terbaca'
            : '• ' + label + ': total ' + rapi(d.total) + (d.item == null ? '' : ' (dari item ' + rapi(d.item) + ')'));
        }
      });
      out.push(...jumlah());
    } else {
      out.push(...jumlah());
      const urut = daftar.map((f, i) => ({ i, f, v: per(f) })).sort((a, b) => b.v - a.v);
      const nm = jenis.length === 1 ? jenis[0][1] : 'RSS';
      const lengkapSemua = daftar.filter(f => jenis.every(([id]) => sah(f.data[id]))).length;
      out.push('', 'ANALISA',
        '• Rata-rata per foto: ' + jenis.map(([id, l]) =>
          l + ' ' + rapi(jumlahKol(id) / daftar.length)).join(', '),
        '• ' + nm + ' terbanyak: foto ' + (urut[0].i + 1) + ' (' + urut[0].f.nama + ') ' + rapi(urut[0].v),
        '• ' + nm + ' tersedikit: foto ' + (urut[urut.length - 1].i + 1) + ' (' + urut[urut.length - 1].f.nama + ') ' + rapi(urut[urut.length - 1].v),
        '• Terbaca lengkap dan valid: ' + lengkapSemua + ' dari ' + daftar.length + ' foto');
      out.push('', 'RINCIAN PER FOTO (total)');
      daftar.forEach((f, i) => out.push(
        (i + 1) + '. ' + f.nama + ' — ' + jenis.map(([id, l]) =>
          l + ' ' + (f.data[id] ? rapi(f.data[id].total) : '?')).join(' · ')));
    }

    if (cek.length) out.push('',
      '⚠ Mohon cek manual, jumlah bisa kurang tepat: ' + potongCek(cek) + '.',
      'Kalau ada angka yang salah, ketik misalnya: koreksi foto 1 emas item 51000 total 700700');
    if (kembar.length) out.push('', teksKembar(kembar));

    out.push('', 'Angka di game sudah dibulatkan, jadi hasilnya perkiraan.');
    return out.join('\n');
  }

/* ═══════════════════════════════════════════════════════════
 * 4. TANYA-JAWAB FOTO
 * ═══════════════════════════════════════════════════════════ */

const nilai = (f, id, kol = 'total') => f.data[id]?.[kol] ?? null;
const NO_KATA = { pertama: 1, satu: 1, kedua: 2, dua: 2, ketiga: 3, tiga: 3, keempat: 4, empat: 4, kelima: 5, lima: 5 };

/** Nomor foto yang disebut di teks, atau 0 kalau tidak disebut. */
function nomorFoto(t) {
  let m = t.match(/\bfoto\s*(?:ke)?\s*-?\s*(\d+)\b/i);
  if (m) return +m[1];
  m = t.match(/\bfoto\s*(?:ke)?\s*(pertama|satu|kedua|dua|ketiga|tiga|keempat|empat|kelima|lima)\b/i);
  if (m) return NO_KATA[m[1].toLowerCase()];
  return /\bfoto\s+(terakhir|paling akhir)\b/i.test(t) ? foto.length : 0;
}

/**
 * Handle perintah koreksi angka foto.
 * Format: "koreksi foto 1 emas item 51000 total 700700"
 *         "koreksi foto 1 emas 700700" (total saja)
 * Return null kalau bukan perintah koreksi.
 */
function koreksi(t) {
  const m = t.match(/^\s*(?:koreksi|ubah|perbaiki|ganti|betulkan)\s+(.+)$/i);
  if (!m) return null;
  const bungkus = jawab => ({ jawab, via: 'foto', jejak: ['Perintah koreksi angka foto.'] });
  const contoh = 'Formatnya: koreksi foto 1 emas item 51000 total 700700';

  if (!foto.length) return bungkus('Belum ada foto yang aku baca, jadi belum ada yang bisa dikoreksi 🌷');

  const isi = m[1];
  const j = JENIS.find(x => x[3].test(isi));
  if (!j) return bungkus(contoh + ' 🌸');

  const no = nomorFoto(isi) || (foto.length === 1 ? 1 : 0);
  if (!no || !foto[no - 1]) {
    return bungkus('Foto nomor berapa ya? Sekarang ada ' + foto.length + ' foto. ' + contoh + ' 🌸');
  }

  const baru = {};
  for (const x of isi.matchAll(/\b(item|total)\s*(?:jadi|=|:)?\s*([\d.,]+\s?[kmb]?)(?![\w])/gi)) {
    baru[x[1].toLowerCase()] = angkaTeks(x[2]);
  }
  if (!Object.keys(baru).length) {
    // Fallback: angka di akhir → anggap total.
    const x = isi.replace(/foto\s*(?:ke)?\s*-?\s*\d+/i, '').match(/([\d.,]+\s?[kmb]?)\s*$/i);
    if (x) baru.total = angkaTeks(x[1]);
  }
  if (!Object.keys(baru).length || Object.values(baru).some(v => !Number.isFinite(v))) {
    return bungkus('Angkanya belum kebaca. ' + contoh + ' 🌸');
  }

  const lama = foto[no - 1].data[j[0]] || { item: null, total: null };
  const d = { ...lama, ...baru, via: 'koreksi' };
  foto[no - 1].data[j[0]] = d;
  ubah();
  return bungkus('Sudah aku perbaiki 🌸 Foto ' + no + ' ' + j[1] + ': total ' + rapi(d.total)
    + (d.item == null ? '' : ' (dari item ' + rapi(d.item) + ')')
    + '. Tanya "total rss" lagi untuk melihat jumlah barunya.');
}

/* ── Konteks obrolan foto: memahami pertanyaan lanjutan ("berapa persen semua itu?") ── */
let konteks = null;   // { op, pilih, no, kolom } dari jawaban foto terakhir

const OP = [
  ['persen', /\b(persen\w*|porsi|proporsi|komposisi)\b|%/i],
  ['rata-rata', /\brata\s*-?\s*rata|\brerata/i],
  ['selisih', /\bselisih/i],
  ['terbanyak', /\b(tertinggi|terbesar|terbanyak|paling (?:banyak|besar|tinggi))/i],
  ['tersedikit', /\b(terendah|terkecil|tersedikit|paling (?:sedikit|kecil|rendah))/i],
  ['rincian', /\b(rincian|detail|per foto|tiap foto|masing[ -]masing|banding)/i],
  ['total', /\b(total|jumlah|berapa|brp|digabung|hitung)/i]
];
const cariOp = t => (OP.find(o => o[1].test(t)) || [])[0];

// Pesan lanjutan hanya boleh berisi kata-kata ini. Ada kata lain = ganti topik.
const KATA_LANJUT = new Set(('berapa brp persen persentase porsi proporsi komposisi itu tadi ini tersebut semua seluruh dari yang yg '
  + 'kalau kalo klo terus trus lalu sekarang coba dong deh ya sih nih aja saja doang juga dan atau sama buat kasih tau tahu jadi '
  + 'total jumlah hitung hitungin hitungkan digabung gabungan rata rerata selisih paling banyak besar tinggi sedikit kecil rendah '
  + 'terbanyak terbesar tertinggi tersedikit terkecil terendah rincian detail bandingkan bandingin dibanding per tiap masing '
  + 'foto ke pertama kedua ketiga keempat kelima terakhir item mana apa aku gw gue saya lu lo kamu mau pengen minta tolong lihat liat '
  + 'tampilkan sebutkan angka dalam di lagi gimana bagaimana resource resources rss sumber daya makanan food jagung kayu wood '
  + 'batu stone emas gold nya bro bang min').split(' '));

function ingat(t) {
  konteks = {
    op: cariOp(t) || 'laporan',
    pilih: JENIS.filter(j => j[3].test(t)).map(j => j[0]),
    no: nomorFoto(t),
    kolom: /\bitem\b/i.test(t) && !/\btotal\b/i.test(t) ? 'item' : 'total'
  };
}

/** Ubah pertanyaan lanjutan jadi pertanyaan lengkap. null kalau bukan lanjutan. */
function lengkapi(teks) {
  if (!konteks || !foto.length) return null;
  const t = teks.toLowerCase().replace(/%/g, ' persen ').replace(/[^a-z0-9\s-]/g, ' ');
  const kata = t.replace(/\b(foto|ke)[\s-]*\d+\b/g, ' ').split(/[\s-]+/).filter(Boolean);
  if (!kata.length || kata.some(w => !KATA_LANJUT.has(w) && !KATA_LANJUT.has(w.replace(/(nya|kah|lah)$/, '')))) return null;

  const sebut = JENIS.filter(j => j[3].test(t)).map(j => j[0]);
  const m = t.match(/\b(?:yang|yg|foto|ke)[\s-]*(?:ke[\s-]*)?(pertama|kedua|ketiga|keempat|kelima|terakhir|\d+)\b/);
  const noBaru = !m ? 0 : m[1] === 'terakhir' ? foto.length : NO_KATA[m[1]] || +m[1];
  let op = cariOp(t);
  if (!op && !sebut.length && !noBaru) return null;

  const tegas = /\b(total|jumlah)/.test(t);
  if (!op || (op === 'total' && !tegas && /^\s*(kalau|kalo|klo|terus|trus|lalu)\b/.test(t))) op = konteks.op;
  if (op === 'laporan' && (sebut.length || noBaru)) op = 'total';

  const semua = /\b(semua|seluruh)/.test(t);
  const pilih = sebut.length ? sebut : semua ? [] : konteks.pilih;
  const lintasFoto = ['terbanyak', 'tersedikit', 'rata-rata', 'rincian'].includes(op);
  const no = noBaru || (semua || lintasFoto ? 0 : konteks.no);
  const kolom = /\bitem\b/.test(t) ? 'item' : konteks.kolom;
  const nama = JENIS.filter(j => pilih.includes(j[0])).map(j => j[1].toLowerCase()).join(' ');

  if ((op === 'terbanyak' || op === 'tersedikit') && !pilih.length && !/\bfoto\b/.test(t)
      && ['persen', 'total', 'laporan'].includes(konteks.op)) {
    return op + ' sumber daya apa' + (no ? ' foto ' + no : '');
  }
  const perintah = { persen: 'persentase', total: 'jumlah' }[op] || op;
  return perintah + ' ' + (nama || 'rss') + (kolom === 'item' ? ' item' : '') + (/\btotal\b/.test(t) && /\bitem\b/.test(t) ? ' total' : '')
    + ' foto' + (no ? ' ' + no : '');
}

/** Jawab pertanyaan foto, dengan bantuan konteks obrolan sebelumnya. */
function jawabFotoKonteks(teks) {
  const merujuk = /\b(itu|tadi|tersebut|semuanya|kalau|kalo|klo|terus|trus|lalu)\b|\b(yang|yg)\s+(pertama|kedua|ketiga|keempat|kelima|terakhir)\b/i.test(teks);
  const coba = q => { const r = q && jawabFoto(q); if (r) ingat(q); return r; };
  const penuh = lengkapi(teks);
  const r = (merujuk && coba(penuh)) || coba(teks) || coba(penuh);
  if (r && penuh && r.jejak) r.jejak.unshift('Memahami dari obrolan sebelumnya.');
  return r;
}

/** Handle pertanyaan tentang foto yang tersimpan. Return null kalau bukan. */
function jawabFoto(t) {
  t = t.replace(/%/g, ' persen ');
  const kor = koreksi(t);
  if (kor) return kor;

  // Butuh minimal satu foto + minimal satu kata kunci pertanyaan.
  if (!foto.length || !/\b(total|berapa|jumlah|hitung|laporan|rekap|rata|tertinggi|terbesar|terbanyak|terendah|terkecil|tersedikit|persen\w*|porsi|proporsi|komposisi|bandingkan|banding|rincian|detail|selisih|paling|mana|duplikat|kembar|ganda|bermasalah|mencurigakan|salah baca|tidak terbaca|gagal)/i.test(t)) {
    return null;
  }

  const pesanFoto = (jawab, jejak) => ({
    jawab, via: 'foto',
    jejak: ['Data dari ' + foto.length + ' foto terakhir.', ...jejak]
  });

  // ── Pertanyaan meta: kembar / bermasalah ──
  if (/\b(duplikat|kembar|ganda|sama persis)\b/i.test(t)) {
    const p = periksa(foto, JENIS);
    return pesanFoto(
      p.kembar.length ? teksKembar(p.kembar) : 'Tidak ada foto dengan angka kembar persis 🌸',
      ['Membandingkan angka item dan total semua foto.']
    );
  }
  if (/\b(bermasalah|mencurigakan|salah baca|tidak terbaca|gagal)\b/i.test(t)) {
    const p = periksa(foto, JENIS);
    return pesanFoto(
      p.cek.length
        ? 'Yang perlu dicek manual (' + p.cek.length + '):\n'
          + p.cek.slice(0, 30).map(x => '• ' + x).join('\n')
          + (p.cek.length > 30 ? '\n• dan ' + (p.cek.length - 30) + ' lainnya' : '')
          + '\nPerbaiki dengan: koreksi foto 1 emas item 51000 total 700700'
        : 'Semua ' + foto.length + ' foto terbaca lengkap dan valid 🌸',
      ['Memeriksa tiap foto: angka hilang, item lebih besar dari total, dibaca dari urutan.']
    );
  }
  if (/\b(berapa|jumlah)\s+(?:banyak\s+)?(?:foto|gambar|screenshot)\b/i.test(t)
      && !/\b(food|makanan|jagung|kayu|wood|stone|batu|emas|gold|rss)\b/i.test(t)) {
    return pesanFoto('Ada ' + foto.length + ' foto yang sudah aku baca di chat ini 🌸',
      ['Menghitung foto yang tersimpan.']);
  }

  // ── Deteksi resource & kategori ──
  const pilih = JENIS.filter(j => j[3].test(t)).map(j => j[0]);
  const rss = /\b(rss|resources?|sumber daya|semua foto|laporan|rekap|foto|gambar|screenshot)\b/i.test(t);
  if (!pilih.length && !rss) return null;

  const semuaRss = /\b(rss|resources?)\b/i.test(t);
  const jenis = JENIS.filter(j => !pilih.length || semuaRss || pilih.includes(j[0]));
  const bungkus = (jawab, jejak) => ({
    jawab, via: 'foto',
    jejak: ['Data dari ' + foto.length + ' foto terakhir.', ...jejak]
  });
  const no = nomorFoto(t);
  const sumKol = f => jenis.reduce((s, [id]) => s + (nilai(f, id) || 0), 0);
  const label = jenis.length === 1 ? jenis[0][1] : 'RSS';
  const kolom = /\bitem\b/i.test(t) && !/\btotal\b/i.test(t) ? 'item' : 'total';
  const nilaiFoto = f => jenis.reduce((s, [id]) => s + (nilai(f, id, kolom) || 0), 0);

  if (no && !foto[no - 1]) {
    return bungkus('Foto nomor ' + no + ' tidak ada, yang terbaca baru ' + foto.length + ' foto 🌷', []);
  }

  // ── Filter numerik: di atas / di bawah batas ──
  const am = t.match(/\b(di\s?atas|lebih dari|melebihi|di\s?bawah|kurang dari)\s*([\d.,]+\s?[kmb]?)(?![\w])/i);
  if (am && Number.isFinite(angkaTeks(am[2]))) {
    const batas = angkaTeks(am[2]);
    const atas = /atas|lebih|melebihi/i.test(am[1]);
    const cocok = foto.map((f, i) => ({ i, f, v: nilaiFoto(f) }))
      .filter(x => atas ? x.v > batas : x.v < batas);
    return bungkus(
      cocok.length
        ? cocok.length + ' dari ' + foto.length + ' foto punya ' + label + ' (' + kolom + ') '
          + (atas ? 'di atas ' : 'di bawah ') + rapi(batas) + ':\n'
          + cocok.slice(0, 25).map(x => '• Foto ' + (x.i + 1) + ' (' + x.f.nama + '): ' + rapi(x.v)).join('\n')
          + (cocok.length > 25 ? '\n• dan ' + (cocok.length - 25) + ' foto lainnya' : '')
        : 'Tidak ada foto dengan ' + label + ' (' + kolom + ') ' + (atas ? 'di atas ' : 'di bawah ') + rapi(batas) + '.',
      ['Menyaring foto menurut batas ' + rapi(batas) + '.']
    );
  }

  // ── Sumber daya mana yang terbanyak / tersedikit ──
  const paling = cariOp(t);
  if ((paling === 'terbanyak' || paling === 'tersedikit') && jenis.length > 1
      && (foto.length === 1 || /\b(sumber daya|rss|resources?) (apa|mana)\b/i.test(t))) {
    const data = no ? [foto[no - 1]] : foto;
    const urut = jenis.map(([id, l]) => [l, data.reduce((s, f) => s + (nilai(f, id, kolom) || 0), 0)])
      .sort((a, b) => paling === 'terbanyak' ? b[1] - a[1] : a[1] - b[1]);
    return bungkus(
      (paling === 'terbanyak' ? 'Paling banyak' : 'Paling sedikit') + ': ' + urut[0][0] + ' (' + rapi(urut[0][1]) + ').\n'
      + urut.map(([l, v]) => '• ' + l + ': ' + rapi(v)).join('\n'),
      ['Membandingkan antar sumber daya.']);
  }

  // ── Tertinggi / terendah ──
  if (/\b(tertinggi|terbesar|terbanyak|paling (?:banyak|besar|tinggi))\b|\b(terendah|terkecil|tersedikit|paling (?:sedikit|kecil|rendah))\b/i.test(t)
      && foto.length > 1) {
    const tinggi = /\b(tertinggi|terbesar|terbanyak|paling (?:banyak|besar|tinggi))\b/i.test(t);
    const urut = foto.map((f, i) => ({ i, f, v: nilaiFoto(f) }))
      .sort((a, b) => tinggi ? b.v - a.v : a.v - b.v);
    const mN = t.match(/\b(\d{1,3})\s*(?:foto|gambar|teratas|terbawah|terbanyak|terbesar|tertinggi|terendah|tersedikit|terkecil)/i);
    const maksN = mN ? Math.max(1, +mN[1]) : urut.length > 10 ? 5 : urut.length;
    return bungkus(
      (tinggi ? 'Terbanyak' : 'Tersedikit') + ' ' + label + ' (' + kolom + '): foto '
      + (urut[0].i + 1) + ' (' + urut[0].f.nama + ') dengan ' + rapi(urut[0].v)
      + '.\nUrutannya:\n'
      + urut.slice(0, maksN).map(x => '• Foto ' + (x.i + 1) + ': ' + rapi(x.v)).join('\n')
      + (urut.length > maksN ? '\n• dan ' + (urut.length - maksN) + ' foto lainnya (sebut jumlahnya, misalnya "10 foto emas terbanyak")' : ''),
      ['Membandingkan ' + kolom + ' ' + label + ' di tiap foto.']
    );
  }

  // ── Rata-rata ──
  if (/\brata\s*-?\s*rata|\brerata\b/i.test(t)) {
    return bungkus(
      'Rata-rata per foto (' + foto.length + ' foto, ' + kolom + '):\n'
      + jenis.map(([id, l]) => '• ' + l + ': ' + rapi(foto.reduce((s, f) => s + (nilai(f, id, kolom) || 0), 0) / foto.length)).join('\n')
      + (jenis.length > 1 ? '\n• Total RSS: ' + rapi(foto.reduce((s, f) => s + nilaiFoto(f), 0) / foto.length) : ''),
      ['Jumlah dibagi ' + foto.length + ' foto.']
    );
  }

  // ── Persentase ──
  if (/\b(persen\w*|porsi|proporsi|komposisi)\b/i.test(t)) {
    const data = no ? [foto[no - 1]] : foto;
    const jml = (id, k) => data.reduce((s, f) => s + (nilai(f, id, k) || 0), 0);
    const pct = (a, b) => (b ? (a / b * 100).toFixed(1) : '0') + '%';
    const dari = no ? 'foto ' + no : 'semua foto';
    const kurang = data.some(f => JENIS.some(([id]) => nilai(f, id, kolom) == null))
      ? '\n⚠️ Ada angka yang tidak terbaca, jadi persennya belum lengkap.' : '';

    if (/\bitem\b/i.test(t) && /\btotal\b/i.test(t)) {
      return bungkus('Bagian yang berasal dari item (' + dari + '):\n'
        + jenis.map(([id, l]) => '• ' + l + ': ' + pct(jml(id, 'item'), jml(id, 'total'))).join('\n') + kurang,
        ['Angka item dibagi total tiap sumber daya.']);
    }
    const tot = JENIS.map(([id, l]) => [l, jml(id, kolom), id]);
    const semua = tot.reduce((s, x) => s + x[1], 0);
    if (pilih.length && !semuaRss) {
      return bungkus(tot.filter(x => pilih.includes(x[2]))
        .map(([l, v]) => l + ' itu ' + pct(v, semua) + ' dari total RSS di ' + dari + ' (' + rapi(v) + ' dari ' + rapi(semua) + ').')
        .join('\n') + kurang, ['Sumber daya yang ditanya dibagi total RSS.']);
    }
    return bungkus(
      'Komposisi ' + kolom + ' dari ' + dari + ':\n'
      + tot.map(([l, v]) => '• ' + l + ': ' + pct(v, semua) + ' (' + rapi(v) + ')').join('\n')
      + '\n• Total RSS: ' + rapi(semua) + kurang,
      ['Tiap sumber daya dibagi total RSS.']
    );
  }

  // ── Selisih total - item ──
  if (/\bselisih|bukan dari item|selain item|luar item/i.test(t)) {
    return bungkus(
      'Selisih total dikurangi dari item (misalnya dari produksi kota, pasar, dll):\n'
      + jenis.map(([id, l]) => '• ' + l + ': ' + rapi(
        foto.reduce((s, f) => s + Math.max(0, (nilai(f, id) || 0) - (nilai(f, id, 'item') || 0)), 0)
      )).join('\n'),
      ['Total dikurangi dari item, per foto lalu dijumlahkan.']
    );
  }

  // ── Rincian per foto ──
  if (/\b(bandingkan|banding|rincian|detail|per foto|tiap foto|masing masing)\b/i.test(t) && !no) {
    return bungkus(
      'Rincian per foto (' + kolom + '):\n'
      + foto.map((f, i) => '• Foto ' + (i + 1) + ' (' + f.nama + '): '
        + jenis.map(([id, l]) => l + ' ' + (nilai(f, id, kolom) == null ? '?' : rapi(nilai(f, id, kolom)))).join(', ')).join('\n'),
      ['Menampilkan angka tiap foto.']
    );
  }

  // ── Spesifik satu foto ──
  if (no) {
    const f = foto[no - 1];
    return bungkus(
      'Foto ' + no + ' (' + f.nama + '):\n'
      + jenis.map(([id, l]) => {
        const d = f.data[id];
        return '• ' + l + ': ' + (d ? 'total ' + rapi(d.total) + (d.item == null ? '' : ' (dari item ' + rapi(d.item) + ')') : 'tidak terbaca');
      }).join('\n')
      + (jenis.length > 1 ? '\n• Total RSS: ' + rapi(sumKol(f)) : ''),
      ['Menampilkan foto nomor ' + no + '.']
    );
  }

  // ── Default: laporan penuh ──
  return {
    jawab: laporan(foto, semuaRss ? [] : pilih),
    via: 'foto',
    jejak: ['Data dari ' + foto.length + ' foto terakhir.', 'Jumlahkan kolom total dan dari item.']
  };
}

/* ═══════════════════════════════════════════════════════════
 * 5. DISPATCH — jawab pesan yang berkaitan dengan berkas
 * ═══════════════════════════════════════════════════════════ */

/** Cek apakah Dokumen tersedia (bisa tidak ke-load). */
const dokTersedia = () => typeof Dokumen !== 'undefined' && !!Dokumen;

const daftarBerkas = () => {
  const d = dokTersedia() ? Dokumen.daftar() : [];
  return [
    foto.length ? foto.length + ' foto sumber daya (' + foto.map(f => f.nama).join(', ') + ')' : '',
    ...d.map(x => x.nama + ' (' + x.sumber.toUpperCase() + ')')
  ].filter(Boolean);
};

/**
 * Entry point: dipanggil sebelum otak utama.
 * Return null kalau pesan bukan soal berkas.
 */
function jawab(teks) {
  const dok = dokTersedia() ? Dokumen.daftar().length : 0;
  if (!foto.length && !dok) return null;
  const bungkus = (jawab, jejak) => ({ jawab, via: 'berkas', jejak });

  // ── Hapus foto tertentu ──
  const hf = teks.match(/^\s*(?:hapus|buang|lupakan)\s+foto\s*(?:ke)?\s*-?\s*(\d+(?:\s*(?:,|dan|&)\s*(?:ke)?\s*\d+)*)\s*$/i);
  if (hf) {
    if (!foto.length) {
      return bungkus('Belum ada foto yang aku baca, jadi belum ada yang bisa dibuang 🌷',
        ['Perintah: hapus foto tertentu.']);
    }
    const no = [...new Set(hf[1].match(/\d+/g).map(Number))].sort((a, b) => b - a);
    const ada = no.filter(n => n >= 1 && n <= foto.length);
    if (!ada.length) {
      return bungkus('Foto nomor ' + no.reverse().join(', ') + ' tidak ada, yang terbaca baru ' + foto.length + ' foto 🌷',
        ['Perintah: hapus foto tertentu.']);
    }
    ada.forEach(n => foto.splice(n - 1, 1));
    ubah();
    return bungkus(
      'Foto ' + ada.reverse().join(', ') + ' sudah aku buang dari hitungan 🌸 Sekarang ada '
      + foto.length + ' foto, nomornya bergeser mengikuti urutan baru. Tanya "total rss" untuk jumlah barunya.',
      ['Perintah: hapus foto tertentu.']
    );
  }

  // ── Hapus semua berkas ──
  if (/^\s*(hapus|buang|bersihkan|lupakan)\s+(semua\s+)?(berkas|dokumen|foto|file)\b/i.test(teks)) {
    foto = [];
    if (dokTersedia()) Dokumen.kosongkan();
    ubah();
    return bungkus('Semua berkas yang aku baca sudah dihapus dari chat ini ya 🌸',
      ['Perintah: hapus berkas.']);
  }

  // ── Daftar berkas ──
  if (/^\s*(daftar|apa saja|lihat)\s+(berkas|dokumen|file)\b/i.test(teks)) {
    return bungkus(
      'Berkas di chat ini:\n' + daftarBerkas().map((x, i) => (i + 1) + '. ' + x).join('\n'),
      ['Perintah: daftar berkas.']
    );
  }

  // ── Deteksi kategori dari kata kunci ──
  const sebutFoto = /\b(foto|gambar|screenshot|rss|resources?|sumber daya)\b/i.test(teks)
    || JENIS.some(j => j[3].test(teks));
  const sebutDok = /\b(dokumen\w*|file|berkas|csv|excel|xlsx|docx|word|json|tabel|sheet|kolom|baris)\b/i.test(teks)
    || (dokTersedia() && Dokumen.sebut && Dokumen.sebut(teks));

  // ── Ada foto + dokumen + kata "laporan" → dua-duanya ──
  if (foto.length && dok && !sebutFoto && !sebutDok && /\b(laporan|rekap)\b/i.test(teks)) {
    const lapDok = dokTersedia() ? Dokumen.daftar().map(Dokumen.laporan).join('\n\n') : '';
    return bungkus(
      laporan(foto) + '\n\n' + lapDok,
      ['Ada foto dan dokumen, jadi dua-duanya dilaporkan.']
    );
  }

  // ── Coba foto dulu, lalu dokumen ──
  let r = null;
  if (foto.length && !(dok && sebutDok && !sebutFoto)) r = jawabFotoKonteks(teks);
  // Topik pindah (bukan sekadar "oke"/"makasih") → konteks foto dilupakan.
  if (!r && !/^\s*(ok\w*|sip|makasih|terima kasih|thanks|mantap|keren|wah)\b/i.test(teks)) konteks = null;
  if (!r && dok && dokTersedia()) r = Dokumen.jawab(teks, sebutDok);
  return r;
}

/* ═══════════════════════════════════════════════════════════
 * 6. KONSTANTA OCR & HELPER
 * ═══════════════════════════════════════════════════════════ */

// Semua hasil baca disimpan di cache localStorage (400 entri terakhir)
// supaya foto yang sama tidak diulang-ulang OCR.
const TARGET_LEBAR = 1500;
const KUNCI_CACHE  = 'nara.fotoCache.v2';
const KUNCI_RESEP  = 'nara.resepFoto.v1';
const MAKS_CACHE   = 400;

/** Area potong (proporsi [kiri, atas, lebar, tinggi]) untuk tabel di layar landscape. */
const POTONG = Object.freeze({
  ketat: [.17, .25, .66, .56],   // hanya baris tabel (catatan kaki terpotong)
  lebar: [.17, .2,  .66, .74]    // seluruh dialog tabel
});

/** Output OCR — hanya teks, tanpa kotak/hOCR/tsv untuk hemat bandwidth. */
const KELUARAN = Object.freeze({
  text: true, blocks: false, hocr: false, tsv: false, box: false,
  unlv: false, osd: false, pdf: false
});

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

/* ═══════════════════════════════════════════════════════════
 * 7. API TITIK SAMBUNG (bisa diganti saat uji)
 * ═══════════════════════════════════════════════════════════ */

/**
 * Buka blob gambar jadi sesuatu yang bisa digambar ke canvas.
 * Preferensi: createImageBitmap (cepat). Fallback: Image() + URL.
 */
api.buka = blob => {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  return new Promise((ok, gagal) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); gagal(new Error('gambar tidak bisa dibuka')); };
    img.src = url;
  });
};

/**
 * Siapkan kanvas untuk OCR.
 * mode: 'normal' (foto biasa) | 'invert' (teks terang di latar gelap) | 'ambang' (Otsu BW).
 * tabel: false (seluruh layar) | 'ketat' (hanya baris tabel) | 'lebar' (seluruh dialog tabel).
 */
api.siapkan = (img, mode, tabel) => {
  let sx = 0, sy = 0, sw = img.width, sh = img.height, k;

  if (tabel) {
    const [pa, pb, pc, pd] = POTONG[tabel === 'ketat' ? 'ketat' : 'lebar'];
    sx = Math.round(img.width * pa);
    sy = Math.round(img.height * pb);
    sw = Math.round(img.width * pc);
    sh = Math.round(img.height * pd);
    k = Math.max(.6, Math.min(3, TARGET_LEBAR / sw));
  } else {
    k = Math.max(1, Math.min(4, 3000 / img.width, Math.sqrt(12e6 / (img.width * img.height))));
  }

  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * k));
  c.height = Math.max(1, Math.round(sh * k));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);

  // Kontras lookup table — lebih cepat dari filter kanvas.
  const im = g.getImageData(0, 0, c.width, c.height);
  const p = im.data, n = p.length / 4;
  const kontras = mode === 'invert' ? 1.4 : 1.3;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const x = (v - 128) * kontras + 128;
    lut[v] = mode === 'invert' ? 255 - x : x;
  }

  const h = new Array(256).fill(0);
  for (let i = 0; i < p.length; i += 4) {
    const v = lut[Math.round(p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114)];
    p[i] = p[i + 1] = p[i + 2] = v;
    p[i + 3] = 255;
    h[v]++;
  }

  // Threshold Otsu: pilih ambang yang memaksimalkan variansi antar kelas.
  if (mode === 'ambang') {
    let sum = 0, sb = 0, wb = 0, mx = 0, t = 128;
    for (let i = 0; i < 256; i++) sum += i * h[i];
    for (let i = 0; i < 256; i++) {
      wb += h[i];
      const wf = n - wb;
      if (!wb) continue;
      if (!wf) break;
      sb += i * h[i];
      const v = wb * wf * Math.pow(sb / wb - (sum - sb) / wf, 2);
      if (v > mx) { mx = v; t = i; }
    }
    // Kelas yang lebih sedikit = tulisan (kita ingin teks gelap di latar terang).
    let atas = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i] > t) atas++;
    const teksTerang = atas < n / 2;
    for (let i = 0; i < p.length; i += 4) {
      const tulis = teksTerang ? p[i] > t : p[i] <= t;
      p[i] = p[i + 1] = p[i + 2] = tulis ? 0 : 255;
    }
  }

  g.putImageData(im, 0, 0);
  return c;
};

// ── Pustaka Tesseract.js (di-load malas saat pertama dibutuhkan) ──
let janjiPustaka = null;

api.pustaka = () => {
  if (typeof Tesseract !== 'undefined') return Promise.resolve();
  if (janjiPustaka) return janjiPustaka;
  janjiPustaka = new Promise((ok, gagal) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    s.onload = ok;
    s.onerror = () => {
      s.remove();
      gagal(new Error('pembaca foto gagal diunduh, cek internet'));
    };
    document.head.appendChild(s);
  }).catch(e => { janjiPustaka = null; throw e; });
  return janjiPustaka;
};

/* ═══════════════════════════════════════════════════════════
 * 8. KOLAM MESIN OCR
 * ═══════════════════════════════════════════════════════════ */

const kolam = {
  isi: [], tunggu: [], dibuat: 0, timer: null,
  cepat: true,  // model "fast" (lebih kecil, unduh sekali)
  minta: 0      // jumlah mesin yang diminta via panaskan()
};

/** Batas jumlah worker paralel berdasarkan perangkat. */
const maksKolam = () => {
  const n = typeof navigator !== 'undefined' ? navigator : {};
  return Math.max(
    1,
    Math.min(4, Math.floor((n.hardwareConcurrency || 4) / 2), (n.deviceMemory || 4) <= 2 ? 2 : 4)
  );
};

async function buatPekerja() {
  await api.pustaka();
  if (kolam.cepat) {
    try {
      return await Tesseract.createWorker('eng', 1, {
        langPath: 'https://tessdata.projectnaptha.com/4.0.0_fast'
      });
    } catch (e) {
      kolam.cepat = false;
    }
  }
  return Tesseract.createWorker('eng');
}

/** Kembalikan worker ke pool (atau antrean tunggu, atau tutup setelah idle). */
function lepas(x) {
  x.sibuk = false;
  const t = kolam.tunggu.shift();
  if (t) { x.sibuk = true; t.ok(x); return; }
  clearTimeout(kolam.timer);
  kolam.timer = setTimeout(tutupKolam, 120000);
  if (kolam.timer && kolam.timer.unref) kolam.timer.unref();
}

/** Berapa worker yang dibutuhkan saat ini. */
const perluMesin = () => Math.min(
  maksKolam(),
  Math.max(kolam.minta, kolam.isi.filter(x => x.sibuk).length + kolam.tunggu.length)
);

/** Perbesar pool kalau kurang. */
function ukurKolam() {
  if (kolam.isi.length + kolam.dibuat < perluMesin()
      && (kolam.isi.length > 0 || kolam.dibuat === 0)) {
    tambahPekerja();
  }
}

function tambahPekerja() {
  kolam.dibuat++;
  buatPekerja().then(
    w => {
      kolam.dibuat--;
      const x = { w, sibuk: true, kunci: '' };
      kolam.isi.push(x);
      lepas(x);
      ukurKolam();
    },
    err => {
      kolam.dibuat--;
      if (!kolam.isi.length && !kolam.dibuat) {
        kolam.tunggu.splice(0).forEach(t => t.gagal(err));
      }
    }
  );
}

/** Pinjam satu worker (tunggu kalau semua sibuk). */
function pinjam() {
  return new Promise((ok, gagal) => {
    clearTimeout(kolam.timer);
    const e = kolam.isi.find(x => !x.sibuk);
    if (e) { e.sibuk = true; return ok(e); }
    kolam.tunggu.push({ ok, gagal });
    ukurKolam();
  });
}

/** Tutup semua worker kalau sudah tidak ada yang sibuk. */
function tutupKolam() {
  if (kolam.isi.some(x => x.sibuk) || kolam.tunggu.length) return;
  kolam.isi.splice(0).forEach(x => {
    try { x.w.terminate(); } catch (e) { /* abaikan */ }
  });
  kolam.minta = 0;
}

/** Panaskan pool di latar belakang (panggil saat tombol + diketuk). */
function panaskan(n = 1) {
  clearTimeout(kolam.timer);
  kolam.minta = Math.max(kolam.minta, Math.min(n, maksKolam()));
  api.pustaka().then(ukurKolam, () => { /* offline: ketahuan saat dipakai */ });
}

/** Atur parameter worker (cache kalau sama dengan sebelumnya). */
const atur = async (x, psm, putih = '') => {
  const k = psm + '|' + putih;
  if (x.kunci !== k) {
    await x.w.setParameters({ tessedit_pageseg_mode: psm, tessedit_char_whitelist: putih });
    x.kunci = k;
  }
};

/** Semaphore: batasi n proses paralel, sisanya antre. */
function semafor(n) {
  let pakai = 0;
  const antri = [];
  return {
    ambil: () => pakai < n ? (pakai++, Promise.resolve()) : new Promise(ok => antri.push(ok)),
    lepas: () => { const t = antri.shift(); if (t) t(); else pakai--; }
  };
}

  /* ═══════════════════════════════════════════════════════════
   * 9. PROSES SATU FOTO
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Baca satu foto yang sudah didekode. Percobaan berikutnya hanya jalan
   * kalau yang sebelumnya belum lengkap+valid, dan percobaan sama tidak diulang.
   *
   * @returns {Promise<{data, resep, ukuran}>}         - kalau ini tabel sumber daya
   *          {Promise<{teks, data, ukuran}>}          - kalau bukan (teks biasa)
   */
  async function prosesFoto(x, img, resep) {
    const lanskap = img.width / img.height >= 1.3;
    const hasil = [];
    const sudah = new Set();
    const ukuran = img.width + 'x' + img.height;
    let jalan = null;   // resep (percobaan sukses) yang menyelesaikan sendiri

    const coba = async (mode, tabel, psm = '6', putih = '') => {
      const kunci = [mode, tabel, psm, putih].join('|');
      if (sudah.has(kunci)) return false;
      sudah.add(kunci);
      await atur(x, psm, putih);
      const d = parse((await x.w.recognize(api.siapkan(img, mode, tabel), {}, KELUARAN)).data.text);
      hasil.push(d);
      if (!lengkap(gabung(hasil))) return false;
      if (lengkap(d)) jalan = [mode, tabel, psm, putih];
      return true;
    };

    const kunciCukup = () => Object.keys(gabung(hasil)).length;
    const beres = () => ({ data: gabung(hasil), resep: jalan, ukuran });

    // ── Coba resep yang berhasil di foto sebelumnya (kalau ukuran sama) ──
    if (Array.isArray(resep) && (lanskap || !resep[1]) && await coba(...resep)) return beres();

    // ── Percobaan standar untuk foto landscape ──
    if (lanskap && await coba('invert', 'ketat')) return beres();
    if (lanskap && await coba('invert', 'lebar')) return beres();
    if (await coba('invert', false)) return beres();

    // ── Belum cukup? Coba ambang penuh ──
    let ambangPenuh = false;
    if (kunciCukup() < 2) {
      ambangPenuh = true;
      if (await coba('ambang', false)) return beres();

      // Masih kosong → bukan tabel sumber daya. Baca sebagai teks biasa.
      if (kunciCukup() < 2) {
        await atur(x, '3');
        const teks = (await x.w.recognize(api.siapkan(img, 'normal', false), {}, KELUARAN))
          .data.text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
        return { teks, data: gabung(hasil), ukuran };
      }
    }

    // ── Percobaan terakhir: gabungan ambang + whitelist angka ──
    const langkah = [];
    if (lanskap) langkah.push(['ambang', 'ketat'], ['ambang', 'lebar']);
    if (!ambangPenuh) langkah.push(['ambang', false]);
    langkah.push(
      ['invert', false, '4'],
      ['invert', false, '6', '0123456789.,KMB ']
    );
    for (const l of langkah) if (await coba(...l)) break;
    return beres();
  }

  /* ═══════════════════════════════════════════════════════════
   * 10. SIDIK JARI & CACHE
   * ═══════════════════════════════════════════════════════════ */

  /** SHA-1 (atau FNV-1a fallback) hash untuk isi file. */
  async function cap(blob) {
    const buf = await blob.arrayBuffer();
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle) {
        return hex(await crypto.subtle.digest('SHA-1', buf));
      }
    } catch (e) { /* pakai cadangan */ }
    const u = new Uint8Array(buf);
    const loncat = Math.max(1, Math.floor(u.length / 65536));
    let h = 2166136261 ^ u.length;
    for (let i = 0; i < u.length; i += loncat) h = Math.imul(h ^ u[i], 16777619);
    return 'f' + (h >>> 0).toString(16) + '-' + u.length;
  }

  const bacaCache = () => {
    try { return JSON.parse(localStorage.getItem(KUNCI_CACHE)) || {}; }
    catch (e) { return {}; }
  };

  function simpanCache(baru) {
    if (!Object.keys(baru).length) return;
    try {
      const c = { ...bacaCache() };
      for (const [k, data] of Object.entries(baru)) c[k] = { t: Date.now(), data };
      const o = {};
      Object.keys(c).sort((a, b) => c[b].t - c[a].t).slice(0, MAKS_CACHE)
        .forEach(k => { o[k] = c[k]; });
      localStorage.setItem(KUNCI_CACHE, JSON.stringify(o));
    } catch (e) { /* penyimpanan penuh: abaikan */ }
  }

  const bersihkanCache = () => {
    try {
      localStorage.removeItem(KUNCI_CACHE);
      localStorage.removeItem(KUNCI_RESEP);
    } catch (e) { /* abaikan */ }
  };

  const bacaResep = () => {
    try {
      const r = JSON.parse(localStorage.getItem(KUNCI_RESEP));
      return r && typeof r === 'object' ? r : {};
    } catch (e) { return {}; }
  };

  function simpanResep(baru) {
    if (!Object.keys(baru).length) return;
    try {
      localStorage.setItem(KUNCI_RESEP, JSON.stringify(
        Object.fromEntries(Object.entries({ ...bacaResep(), ...baru }).slice(-20))
      ));
    } catch (e) { /* abaikan */ }
  }

  /* ═══════════════════════════════════════════════════════════
   * 11. BATCH — baca semua foto
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Baca semua gambar paralel dengan beberapa foto per slot semaphore.
   * Return `{ foto: [{nama, data}], dok: [{nama, teks}] }`.
   */
  async function bacaSemuaFoto(gambar, kabar, catatan) {
    const out = { foto: [], dok: [] };
    if (!gambar.length) return out;

    const cache = bacaCache();
    const resep = bacaResep();
    const resepBaru = {};
    const sudah = new Set();
    const unik = [];
    const kembar = [];

    // Dedup via hash isi.
    const sidik = await Zip.paralel(gambar, 8, async x => ({ x, kunci: await cap(x.blob) }));
    for (const { x, kunci } of sidik) {
      if (sudah.has(kunci)) { kembar.push(x.nama); continue; }
      sudah.add(kunci);
      unik.push({ x, kunci, nama: x.nama.split('/').pop() });
    }
    if (kembar.length <= 3) kembar.forEach(n => catatan.push(n + ' sama persis dengan foto lain, tidak dihitung dua kali.'));
    else catatan.push(kembar.length + ' foto sama persis dengan foto lain, tidak dihitung dua kali: ' + kembar.slice(0, 5).join(', ') + ', …');

    const perlu = unik.filter(u => !(cache[u.kunci] && cache[u.kunci].data)).length;
    if (perlu) panaskan(perlu);

    let selesai = 0, dibaca = 0, mesinGagal = null;
    const mulai = Date.now();
    const gerbang = semafor(maksKolam() + 1);

    const lapor = () => {
      let t = 'Membaca foto ' + selesai + ' dari ' + unik.length + '…';
      if (dibaca >= 3 && dibaca < perlu) {
        const sisa = (Date.now() - mulai) / dibaca * (perlu - dibaca) / 1000;
        t += ' (sisa sekitar ' + (sisa >= 90
          ? Math.ceil(sisa / 60) + ' menit'
          : Math.max(1, Math.round(sisa)) + ' detik') + ')';
      }
      kabar(t);
    };
    kabar('Membaca ' + unik.length + ' foto…');

    const hasil = await Promise.all(unik.map(async ({ x, kunci, nama }) => {
      const c = cache[kunci] && cache[kunci].data;
      if (c) { selesai++; return { nama, data: c }; }

      await gerbang.ambil();
      let img = null, slot = null;
      try {
        if (mesinGagal) return { nama, mesin: mesinGagal };
        try { img = await api.buka(x.blob); }
        catch (e) { return { nama, gagal: true }; }
        try { slot = await pinjam(); }
        catch (e) { mesinGagal = e.message; return { nama, mesin: e.message }; }
        try {
          const r = await prosesFoto(slot, img, resep[img.width + 'x' + img.height]);
          if (r.resep) { resepBaru[r.ukuran] = r.resep; resep[r.ukuran] = r.resep; }
          return { nama, kunci, ...r };
        } catch (e) { return { nama, gagal: true }; }
      } finally {
        if (slot) lepas(slot);
        if (img && img.close) img.close();
        gerbang.lepas(); selesai++; dibaca++; lapor();
      }
    }));

    const simpan = {}, pesanMesin = new Set(), gagal = [], kosong = [];
    for (const h of hasil) {
      if (h.mesin) {
        if (!pesanMesin.has(h.mesin)) {
          pesanMesin.add(h.mesin);
          catatan.push('Pembaca foto belum bisa dipakai (' + h.mesin + '). Foto yang terkena tidak dihitung.');
        }
      } else if (h.gagal) {
        gagal.push(h.nama);
      } else if (h.data && Object.keys(h.data).length >= 2) {
        out.foto.push({ nama: h.nama, data: h.data });
        if (h.kunci && lengkap(h.data)) simpan[h.kunci] = h.data;
      } else if (h.teks && h.teks.length >= 30) {
        out.dok.push({ nama: h.nama.replace(/\.\w+$/, '') + ' (foto).txt', teks: h.teks });
      } else {
        kosong.push(h.nama);
      }
    }

    const rangkum = (daftar, akhir) => daftar.length <= 3
      ? daftar.forEach(n => catatan.push(n + akhir))
      : catatan.push(daftar.length + ' foto' + akhir + ' (' + daftar.slice(0, 5).join(', ') + ', …)');
    rangkum(gagal, ': gagal dibuka, tidak dihitung.');
    rangkum(kosong, ': tidak ada tabel sumber daya atau tulisan yang terbaca, tidak dihitung.');

    simpanCache(simpan);
    simpanResep(resepBaru);
    return out;
  }

  /** Ringkasan isi ZIP satu baris (supaya ZIP berisi ratusan file tidak memenuhi layar). */
  function ringkasZip(nama, z) {
    const pakai = z.filter(x => !x.lewati && !x.abaikan);
    const g = pakai.filter(x => GAMBAR.test(x.nama)).length;
    const d = pakai.filter(x => TEKS.test(x.nama)).length;
    const b = pakai.filter(x => BELUM.test(x.nama)).length;
    const lain = z.filter(x => x.abaikan).length;
    const lewat = z.filter(x => x.lewati);

    const bagian = [
      g && g + ' foto',
      d && d + ' dokumen',
      b && b + ' format yang belum didukung',
      lain && lain + ' file lain diabaikan'
    ].filter(Boolean);

    return 'ZIP ' + nama + ' berisi ' + z.length + ' file' + (bagian.length ? ': ' + bagian.join(', ') : '') + '.'
      + (lewat.length
        ? ' Dilewati (password, terlalu besar, melewati batas jumlah, atau rusak): '
          + lewat.slice(0, 5).map(x => x.nama).join(', ')
          + (lewat.length > 5 ? ', …' : '') + '.'
        : '');
  }

  /* ═══════════════════════════════════════════════════════════
   * 12. MUAT — entry point upload
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Proses upload file(s). Bisa foto, ZIP, dokumen, atau kombinasi.
   * @param {File[]} files
   * @param {function(string):void} kabar - callback status
   * @returns {Promise<string>} teks laporan
   */
  async function muat(files, kabar) {
    const mulai = Date.now();
    const isi = [], catatan = [];
    const saring = n => GAMBAR.test(n) || TEKS.test(n) || BELUM.test(n);

    if (files.some(f => /^image\//.test(f.type || '') || GAMBAR.test(f.name))) {
      panaskan(Math.min(files.length, maksKolam()));
    }

    // ── Bongkar ZIP kalau ada ──
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        kabar('Membuka ' + f.name + '…');
        try {
          const z = await Zip.buka(f, { saring, urut: true });
          catatan.push(ringkasZip(f.name, z));
          isi.push(...z.filter(x => !x.lewati && !x.abaikan));
        } catch (e) {
          catatan.push(f.name + ': gagal dibuka (' + e.message + ').');
        }
      } else {
        isi.push({ nama: f.name, blob: f });
      }
    }

    // ── Klasifikasi file ──
    const gambar = isi.filter(x => x.blob && GAMBAR.test(x.nama))
      .sort((a, b) => Zip.urutAlami(a.nama, b.nama));
    const dokumen = isi.filter(x => x.blob && TEKS.test(x.nama));
    const belum = isi.filter(x => BELUM.test(x.nama));

    if (belum.length <= 3) {
      for (const x of belum) catatan.push(x.nama + ': format ini belum bisa aku baca. Simpan dulu sebagai .xlsx, .docx, .csv, atau .txt ya 🌷');
    } else {
      catatan.push(belum.length + ' file (' + belum.slice(0, 3).map(x => x.nama).join(', ') + ', …) formatnya belum bisa aku baca. Simpan dulu sebagai .xlsx, .docx, .csv, atau .txt ya 🌷');
    }

    if (gambar.length) panaskan(Math.min(gambar.length, maksKolam()));

    // ── Baca dokumen + foto paralel ──
    const [dokHasil, fotoHasil] = await Promise.all([
      Promise.all(dokumen.map(async x => {
        kabar('Membaca ' + x.nama + '…');
        try {
          if (!dokTersedia()) return null;
          return await Dokumen.baca(x.nama.split('/').pop(), x.blob);
        } catch (e) {
          catatan.push(x.nama + ': gagal dibaca (' + e.message + ').');
          return null;
        }
      })),
      bacaSemuaFoto(gambar, kabar, catatan)
    ]);

    const baru = dokHasil.filter(Boolean).map(d => Dokumen.tambah(d));
    for (const d of fotoHasil.dok) {
      if (dokTersedia()) baru.push(Dokumen.tambah(Dokumen.dariTeks(d.nama, d.teks)));
    }

    const laporanFoto = [];
    if (gambar.length) {
      foto = fotoHasil.foto;
      if (foto.length) laporanFoto.push(laporan(foto));
    }
    ubah();
    konteks = null;
    if (laporanFoto.length) ingat('laporan');

    const out = [...catatan];
    baru.slice(0, 3).forEach(d => out.push(Dokumen.laporan(d)));
    if (baru.length > 3) {
      out.push('Dokumen lain sudah tersimpan: ' + baru.slice(3).map(d => d.nama).join(', ') + '. Ketik "laporan <nama file>" untuk melihatnya.');
    }
    out.push(...laporanFoto);

    if (laporanFoto.length || baru.length) {
      out.push(
        'Kamu boleh tanya-tanya soal '
        + (laporanFoto.length && baru.length ? 'foto dan dokumennya'
          : laporanFoto.length ? 'fotonya, misalnya "berapa food di foto 1?", "persentase rss", atau "foto mana yang emasnya terbanyak?"'
          : 'dokumennya')
        + '. Data tersimpan di riwayat chat ini 🌸'
      );
      out.push('Selesai dalam ' + ((Date.now() - mulai) / 1000).toFixed(1).replace('.', ',') + ' detik.');
    }

    return out.join('\n\n')
      || 'File ini belum bisa aku baca. Kirim foto, ZIP, atau file CSV, Excel, Word, JSON, dan teks ya 🌷';
  }

  /* ═══════════════════════════════════════════════════════════
   * 13. EKSPOR/IMPOR STATE
   * ═══════════════════════════════════════════════════════════ */

  const ekspor = () => ({
    foto: foto.map(f => ({ nama: f.nama, data: f.data })),
    dokumen: dokTersedia() ? Dokumen.ekspor() : null
  });

  const impor = o => {
    foto = Array.isArray(o && o.foto)
      ? o.foto.filter(f => f && f.data && typeof f.data === 'object')
      : [];
    if (dokTersedia() && Dokumen.impor) Dokumen.impor(o && o.dokumen);
    konteks = null;
    if (foto.length) ingat('laporan');
  };

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return Object.assign(api, {
    muat, jawab, parse, laporan, koreksi, ekspor, impor,
    panaskan, bersihkanCache, tutupKolam,
    ada: () => foto.length > 0 || (dokTersedia() && Dokumen.daftar().length > 0)
  });
})();
