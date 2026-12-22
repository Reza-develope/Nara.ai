/* PELAKSANA (Nara 2.5+) — modul lokal untuk instruksi, tindak lanjut, & obrolan ringan.
 *
 * Tanggung jawab:
 *   • Normalisasi bahasa gaul & perbaikan salah ketik (Damerau-Levenshtein).
 *   • Operasi teks (ringkas, hitung, urut, poin, rapi, besar/kecil, duplikat, balik).
 *   • Tugas pengetahuan: menjelaskan / menyusun daftar dari bank PENGETAHUAN.
 *   • Tindak lanjut: ringkas ulang, poin-poin, lanjut, ulangi, contoh lain, keberatan.
 *   • Obrolan ringan & pertanyaan pilihan.
 *   • Frasa harian bahasa Jepang dari tabel internal.
 *
 * Prinsip: TIDAK mengarang fakta. Jawaban hanya dari PENGETAHUAN,
 * teks yang diberikan pengguna, atau jawaban Nara sebelumnya.
 *
 * API publik: awal, sesudah, kerjakan, reset,
 *             normal, perbaikiKetik, bahasaBaku, kalimat, ringkasan, kendala, tugas
 */
const Pelaksana = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. UTILITAS DASAR
   * ═══════════════════════════════════════════════════════════ */

  const ANGKA = Object.freeze({
    satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5,
    enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10
  });

  /** "3" → 3, "tiga" → 3, selain itu → null. */
  const toAngka = x => {
    if (!x) return null;
    if (/^\d+$/.test(x)) return +x;
    return Object.prototype.hasOwnProperty.call(ANGKA, x) ? ANGKA[x] : null;
  };

  const NUM = '\\d+|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh';
  const UNIT = 'tips?|poin|langkah|cara|alasan|manfaat|ciri|contoh|jenis|faktor|hal|ide|kiat|fakta|kelebihan|kekurangan|saran|strategi|metode|trik';

  const huruf1 = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

  /** Normalisasi keras: huruf kecil, kurangi pengulangan (aaa→a), buang tanda aneh. */
  const norma = s => String(s || '')
    .toLowerCase()
    .replace(/(\p{L})\1{2,}/gu, '$1')
    .replace(/[^\p{L}\p{N}\s%+\-*/.,]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  /** Pecah teks jadi kalimat (. ! ?). */
  const kalimat = s => (String(s || '')
    .replace(/\s+/g, ' ').trim()
    .match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [])
    .map(x => x.trim()).filter(Boolean);

  /** Format array jadi daftar poin / bernomor. */
  const poin = (arr, nomor) => arr
    .map((x, i) => (nomor ? (i + 1) + '. ' : '• ') + x.replace(/^[•\-*\d.)\s]+/, ''))
    .join('\n');

  /** Bungkus hasil standar. */
  const hasil = (jawab, via, jejak, fokus) => ({
    jawab,
    via: via || 'obrolan',
    jejak: jejak || [],
    fokus: fokus || null
  });

  /* ═══════════════════════════════════════════════════════════
   * 1. STATE (bisa di-reset untuk sesi baru)
   * ═══════════════════════════════════════════════════════════ */

  const S = {
    lelucon: 0,
    fakta: 0,
    laluLelucon: false,
    dipakai: new Set()
  };

  /** Kosongkan state & cache — panggil saat mulai sesi percakapan baru. */
  const reset = () => {
    S.lelucon = 0;
    S.fakta = 0;
    S.laluLelucon = false;
    S.dipakai.clear();
    VOK_CACHE.clear();
    VOK_UKURAN = -1;
  };

  /* ═══════════════════════════════════════════════════════════
   * 2. BAHASA GAUL & PERBAIKAN SALAH KETIK
   * ═══════════════════════════════════════════════════════════ */

  const GAUL = Object.freeze({
    gw: 'aku', gue: 'aku', gua: 'aku', ane: 'aku', lu: 'kamu', lo: 'kamu', elu: 'kamu', loe: 'kamu',
    ga: 'tidak', gak: 'tidak', nggak: 'tidak', ngga: 'tidak', enggak: 'tidak', engga: 'tidak', tdk: 'tidak', gk: 'tidak', gag: 'tidak',
    bgt: 'banget', bngt: 'banget', udh: 'sudah', udah: 'sudah', sdh: 'sudah', blm: 'belum', belom: 'belum',
    tp: 'tapi', yg: 'yang', dgn: 'dengan', dg: 'dengan', utk: 'untuk', untk: 'untuk', krn: 'karena', karna: 'karena',
    tntg: 'tentang', tentg: 'tentang', gmn: 'bagaimana', gimana: 'bagaimana', gmna: 'bagaimana', gmana: 'bagaimana',
    knp: 'mengapa', kenapa: 'mengapa', kpn: 'kapan', dmn: 'di mana', sm: 'sama', jg: 'juga', jgn: 'jangan',
    bs: 'bisa', bsa: 'bisa', pengen: 'ingin', pgn: 'ingin', males: 'malas', malesan: 'malas',
    bikin: 'membuat', bikinin: 'buatkan', buatin: 'buatkan', jelasin: 'jelaskan', ceritain: 'ceritakan', sebutin: 'sebutkan',
    kasih: 'beri', kasi: 'beri', ngoding: 'pemrograman', coding: 'pemrograman', ngerti: 'mengerti', ngerjain: 'mengerjakan',
    makasih: 'terima kasih', thx: 'terima kasih', thanks: 'terima kasih', trims: 'terima kasih', mksh: 'terima kasih',
    emg: 'memang', emang: 'memang', kyk: 'seperti', kayak: 'seperti', kaya: 'seperti', aja: 'saja', doang: 'saja',
    lg: 'lagi', trs: 'terus', trus: 'terus', skrg: 'sekarang', hrs: 'harus', klo: 'kalau', kalo: 'kalau', kl: 'kalau',
    org: 'orang', orng: 'orang', brp: 'berapa', bkn: 'bukan', sy: 'saya', dr: 'dari', pd: 'pada', spy: 'supaya',
    dong: '', deh: '', sih: '', nih: '', tuh: '', lah: '', kok: '', ya: '', yaa: ''
  });

  /** Ubah kata slang ke baku; partikel (dong, deh, dst.) dibuang. */
  const bahasaBaku = s => String(s || '')
    .replace(/(\p{L})\1{2,}/gu, '$1$1')
    .replace(/\p{L}+/gu, w => {
      const l = w.toLowerCase();
      return Object.prototype.hasOwnProperty.call(GAUL, l) ? GAUL[l] : w;
    })
    .replace(/\s+/g, ' ')
    .trim();

  /* Cache vokabulari — dibangun ulang kalau ukuran PENGETAHUAN berubah. */
  const VOK_CACHE = new Map();
  let VOK_UKURAN = -1;

  function vokabulari() {
    const bank = typeof PENGETAHUAN !== 'undefined' ? PENGETAHUAN : [];
    if (VOK_UKURAN === bank.length) return VOK_CACHE;
    VOK_CACHE.clear();
    for (const e of bank) {
      const teks = ((e.q || '') + ' ' + (e.k || '') + ' ' + (e.a || '')).toLowerCase();
      teks.split(/[^\p{L}]+/u).forEach(w => {
        if (w.length >= 4) VOK_CACHE.set(w, (VOK_CACHE.get(w) || 0) + 1);
      });
    }
    VOK_UKURAN = bank.length;
    return VOK_CACHE;
  }

  /** Damerau-Levenshtein distance dengan cutoff. */
  function jarak(a, b, maks) {
    const m = a.length, n = b.length;
    if (Math.abs(m - n) > maks) return maks + 1;
    const d = Array.from({ length: m + 1 }, (_, i) => {
      const row = new Array(n + 1).fill(0);
      row[0] = i;
      return row;
    });
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
          v = Math.min(v, d[i - 2][j - 2] + 1);
        d[i][j] = v;
      }
    }
    return d[m][n];
  }

  const MAX_KOREKSI = 40; // batasi jumlah kata yang dicek agar tak lambat di teks panjang

  /** Perbaiki salah ketik ringan berdasarkan kosakata PENGETAHUAN. */
  function perbaikiKetik(s) {
    const V = vokabulari();
    const ubah = [];
    let dicek = 0;
    const teks = String(s || '').replace(/\p{L}+/gu, w => {
      if (dicek >= MAX_KOREKSI) return w;
      const l = w.toLowerCase();
      if (l.length < 5 || V.has(l) || Object.prototype.hasOwnProperty.call(GAUL, l)) return w;
      dicek++;
      const maks = l.length >= 9 ? 2 : 1;
      let best = null, bj = maks + 1, bf = 0;
      for (const [k, f] of V) {
        if (k[0] !== l[0] || Math.abs(k.length - l.length) > maks) continue;
        const d = jarak(l, k, maks);
        if (d < bj || (d === bj && f > bf)) { best = k; bj = d; bf = f; }
      }
      if (best && bj <= maks) { ubah.push([w, best]); return best; }
      return w;
    });
    return { teks, ubah };
  }

  /** Normalisasi penuh: slang → baku → perbaiki salah ketik. */
  function normal(raw) {
    const k = perbaikiKetik(bahasaBaku(raw));
    return { teks: k.teks, ubah: k.ubah };
  }

/* ═══════════════════════════════════════════════════════════
 * 3. KENDALA FORMAT & DETEKSI TUGAS
 * ═══════════════════════════════════════════════════════════ */

/** Baca batasan format dari teks perintah: maks kalimat, paragraf, poin, rinci, dll. */
function kendala(t) {
  const o = {};

  const mKal = t.match(new RegExp('\\b(' + NUM + ')\\s+kalimat\\b'));
  const adaMaks = mKal != null;
  if (adaMaks) o.maks = toAngka(mKal[1]);

  if (!adaMaks && /\b(singkat|ringkas|pendek|padat|secukupnya|intinya|inti saja|simpel)\b/.test(t))
    o.maks = 2;

  if (/\b(rinci|detail|lengkap|mendalam|panjang|selengkap)\b/.test(t)) {
    o.rinci = true;
    if (!adaMaks) delete o.maks; // jangan hapus maks eksplisit dari user
  }

  if (/\bparagraf\b|\btanpa (?:poin|bullet|daftar|list)\b|\bjangan (?:pakai|pake|gunakan) (?:poin|bullet|daftar|list|penomoran)\b/.test(t))
    o.paragraf = true;
  else if (/\b(poin|poin-poin|bullet|butir|berbentuk daftar|dalam daftar|list)\b/.test(t))
    o.poin = true;

  if (/\b(bernomor|penomoran|urut|berurutan|langkah demi langkah)\b/.test(t))
    o.nomor = true;

  const mUnit = t.match(new RegExp('\\b(' + NUM + ')\\s+(?:buah\\s+)?(' + UNIT + ')\\b'));
  if (mUnit) { o.n = toAngka(mUnit[1]); o.unit = mUnit[2]; }

  if (/\bcontoh\b/.test(t)) o.contoh = true;

  return o;
}

/** Kata kerja perintah yang memicu tugas. */
const AKSI_G = /\b(?:daftar|jelaskan|terangkan|uraikan|paparkan|deskripsikan|definisikan|ceritakan|jabarkan|bahas|kupas|sebutkan|buatkan|buat|membuat|susun(?:kan)?|tuliskan|tulis|berikan|beri|rekomendasikan|usulkan|daftarkan|meringkas|merangkum|menyimpulkan|mempersingkat)\b/;

const SAMPAH = new Set('lebih itu ini tadi lagi sekali lanjut tersebut di atas yang dan dengan atau untuk tepat maksimal minimal'.split(' '));

/** Baca tugas dari teks: jenis (jelas/daftar), topik, dan batasan format. */
function tugas(raw) {
  const t = bahasaBaku(norma(raw));
  const klausa = t.split(/\s*(?:,|;|\.\s|\blalu\b|\bkemudian\b|\bsetelah itu\b|\bterus\b|\bserta\b)\s*/).filter(Boolean);
  const iu = klausa.findIndex(k => AKSI_G.test(k) || /^(?:apa itu|apa yang dimaksud|pengertian)\b/.test(k));
  if (iu < 0) return null;

  const k = klausa[iu];
  const jelas = /\b(?:jelaskan|terangkan|uraikan|paparkan|deskripsikan|definisikan|ceritakan|jabarkan|bahas|kupas)\b|^(?:apa itu|apa yang dimaksud|pengertian)\b/.test(k);

  let tp = k
    .replace(new RegExp(AKSI_G.source, 'g'), ' ')
    .replace(/\b(?:tolong|coba|mohon|bisa|bisakah|saja|nara|kamu|aku|saya|minta|bantu|please)\b/g, ' ')
    .replace(new RegExp('\\b(?:dalam|dengan|secara|maksimal|maks|cukup|hanya)?\\s*(?:' + NUM + ')?\\s*(?:paragraf|kalimat)\\b', 'g'), ' ')
    .replace(/\b(?:jawab(?:an)?|penjelasan)?\s*(?:singkat|ringkas|padat|simpel|sederhana|rinci|detail|lengkap|mendalam|panjang)(?:nya)?\b/g, ' ')
    .replace(/\b(?:tanpa|jangan pakai|jangan gunakan)\s+(?:poin|bullet|daftar|list|penomoran)\b/g, ' ')
    .replace(/\burut(?:kan|an)?(?: dari)?(?: yang)?(?: paling)?(?: [a-z]+)?\b/g, ' ')
    .replace(/\b(?:dengan|beserta|disertai|plus|sertakan|dan)\s+contoh(?:nya)?\b/g, ' ')
    .replace(new RegExp('\\b(?:' + NUM + ')\\s+(?=(?:' + UNIT + ')\\b)', 'g'), ' ')
    .replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:lebih|lagi|sekali|banget)\s+)+/, '')
    .replace(/^(?:tentang|mengenai|soal|perihal|seputar|terkait)\s+/, '').trim();

  tp = tp.replace(/\bai\b/g, 'kecerdasan buatan').replace(/\bml\b/g, 'pembelajaran mesin');

  if (!tp || tp.split(' ').every(w => w.length < 2 || SAMPAH.has(w)) || /^(?:itu|ini|tadi|tersebut)\b/.test(tp))
    return null;

  return {
    jelas,
    daftar: /\b(?:sebutkan|daftar|daftarkan)\b/.test(k),
    topik: tp,
    o: kendala(t)
  };
}

/* ═══════════════════════════════════════════════════════════
 * 4. OPERASI TEKS
 * ═══════════════════════════════════════════════════════════ */

const OPS = [
  ['hitung', /\bhitung(?:kan)?\b.*\b(kata|huruf|karakter|kalimat|baris)\b|\bberapa (?:jumlah |banyak )?(kata|huruf|karakter|kalimat|baris)\b/],
  ['ringkas', /\b(?:me(?:n|ng)?)?(?:ringkas(?:kan)?|rangkum(?:kan)?|simpulkan|singkatkan|persingkat)\b|\b(?:ringkasan|rangkuman|resume)\b/],
  ['besar', /\b(?:huruf (?:besar|kapital)|kapitalkan|uppercase)\b/],
  ['kecil', /\b(?:huruf kecil|lowercase)\b/],
  ['duplikat', /\b(?:hapus|buang|hilangkan|singkirkan)\b.*\b(?:duplikat|ganda|yang sama|pengulangan)\b/],
  ['urut', /\burut(?:kan)?\b/],
  ['poin', /\b(?:jadikan|jadiin|ubah|buatkan|buat|bikin)\b.*\b(?:poin|bullet|butir|daftar|list)\b/],
  ['paragraf', /\b(?:jadikan|jadiin|ubah|gabungkan|gabung|buatkan|buat)\b.*\bparagraf\b/],
  ['balik', /\bbalik(?:kan)?\b/],
  ['rapi', /\b(?:rapikan|perbaiki|koreksi|edit)\b.*\b(?:teks|kalimat|ejaan|tulisan|tanda baca|kapitalisasi|paragraf)\b/]
];

const STOPR = new Set('yang dan atau di ke dari itu ini adalah untuk dengan pada juga dalam sebagai oleh akan dapat bisa lebih sangat karena sehingga agar saat ketika jika bila serta para sebuah suatu tersebut mereka kami kita saya anda ada tidak belum telah sudah sedang masih hanya'.split(' '));

/** Ringkas teks jadi n kalimat — pilih kalimat paling "padat informasi". */
function ringkasan(txt, n) {
  const k = kalimat(txt);
  if (k.length <= n) return k.join(' ');
  const tok = s => (s.toLowerCase().match(/\p{L}{3,}/gu) || []).filter(w => !STOPR.has(w));
  const bobot = new Map();
  k.forEach(s => tok(s).forEach(w => bobot.set(w, (bobot.get(w) || 0) + 1)));
  const skor = k.map((s, i) => {
    const ws = tok(s);
    const sum = ws.reduce((a, w) => a + bobot.get(w), 0);
    return { i, v: (ws.length ? sum / Math.sqrt(ws.length) : 0) + (i === 0 ? 1.5 : 0) };
  });
  return skor.sort((a, b) => b.v - a.v).slice(0, n)
    .sort((a, b) => a.i - b.i).map(x => k[x.i]).join(' ');
}

/** Ambil teks target operasi: dari kutipan, setelah titik dua, baris lanjutan, atau jawaban bot terakhir. */
function bahan(raw, t, env, eksplisitSaja) {
  let m = raw.match(/["“”«]([^"“”»]{12,})["“”»]/) || raw.match(/'([^']{12,})'/);
  if (m) return m[1].trim();
  m = raw.match(/[:：]\s*([\s\S]{12,})$/);
  if (m) return m[1].trim();
  const baris = raw.split('\n');
  if (baris.length > 1 && baris.slice(1).join('\n').trim().length >= 12)
    return baris.slice(1).join('\n').trim();
  if (!eksplisitSaja && /\b(?:ini|itu|tadi|barusan|di atas|jawabanmu|jawaban tadi)\b/.test(t)) {
    const b = botTerakhir(env);
    if (b && b.t) return b.t;
  }
  return null;
}

/** Jalankan satu operasi teks berdasarkan nama. */
function jalankanOp(nama, txt, o, t) {
  switch (nama) {
    case 'ringkas': {
      const k = kalimat(txt);
      if (k.length <= 1)
        return 'Teksnya cuma satu kalimat, jadi sudah sependek yang masuk akal: ' + txt;
      return 'Ringkasannya:\n' + ringkasan(txt, o.maks || Math.max(1, Math.min(3, Math.round(k.length / 3))));
    }
    case 'besar':
      return txt.toUpperCase();
    case 'kecil':
      return txt.toLowerCase();
    case 'hitung': {
      const kata = (txt.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
      return 'Hasil hitungan teks itu:\n'
        + '• ' + kata + ' kata\n'
        + '• ' + txt.length + ' karakter (' + txt.replace(/\s/g, '').length + ' tanpa spasi)\n'
        + '• ' + kalimat(txt).length + ' kalimat\n'
        + '• ' + txt.split('\n').filter(x => x.trim()).length + ' baris';
    }
    case 'urut': {
      const item = txt.split(/\n|,|;/).map(x => x.trim()).filter(Boolean);
      if (item.length < 2) return null;
      const num = item.every(x => /^-?\d+([.,]\d+)?$/.test(x));
      const turun = /\b(z-a|turun|terbesar|menurun)\b/.test(t);
      const cmp = num
        ? (a, b) => parseFloat(a.replace(',', '.')) - parseFloat(b.replace(',', '.'))
        : (a, b) => a.localeCompare(b, 'id');
      item.sort(cmp);
      if (turun) item.reverse();
      return 'Setelah diurutkan' + (turun ? ' (turun)' : ' (naik)') + ':\n'
        + item.map((x, i) => (i + 1) + '. ' + x).join('\n');
    }
    case 'duplikat': {
      const item = txt.split(/\n|,|;/).map(x => x.trim()).filter(Boolean);
      const lihat = new Set(), baru = [];
      item.forEach(x => { const c = x.toLowerCase(); if (!lihat.has(c)) { lihat.add(c); baru.push(x); } });
      return 'Setelah duplikat dibuang (' + (item.length - baru.length) + ' dibuang):\n' + baru.join('\n');
    }
    case 'poin': {
      const k = txt.includes('\n')
        ? txt.split('\n').map(x => x.trim()).filter(Boolean)
        : kalimat(txt);
      return poin(k, o.nomor);
    }
    case 'paragraf':
      return txt.replace(/\s*\n+\s*/g, ' ').replace(/(?:^|\s)[•\-*]\s+/g, ' ').replace(/\s+/g, ' ').trim();
    case 'balik':
      return Array.from(txt).reverse().join('');
    case 'rapi': {
      const b = bahasaBaku(txt).replace(/\s+([,.!?;:])/g, '$1').replace(/([,.!?;:])(?=[^\s\d"')\]])/g, '$1 ');
      return kalimat(b).map(x => huruf1(x) + (/[.!?]$/.test(x) ? '' : '.')).join(' ')
        + '\n\n(Perapian dasar: spasi, huruf awal kalimat, tanda baca akhir, dan singkatan gaul umum. Ejaan tiap kata tidak kuperiksa satu per satu.)';
    }
  }
  return null;
}

/** Deteksi & jalankan operasi teks. */
function operasiTeks(raw, env, eksplisitSaja) {
  const t = norma(raw);
  const awalT = t.split(' ').slice(0, 8).join(' '); // 8 kata pertama cukup untuk deteksi op
  const op = OPS.find(p => p[1].test(awalT));
  if (!op) return null;
  const txt = bahan(raw, t, env, eksplisitSaja);
  if (!txt) return null;
  const out = jalankanOp(op[0], txt, kendala(t), t);
  if (!out) return null;
  return hasil(out, 'instruksi', [
    'Mengenali operasi teks: ' + op[0] + '.',
    'Mengerjakan langsung pada teks yang diberikan (' + txt.length + ' karakter), tanpa menambah fakta baru.'
  ]);
}

/* ═══════════════════════════════════════════════════════════
 * 5. TUGAS PENGETAHUAN (jelaskan / daftar)
 * ═══════════════════════════════════════════════════════════ */

/** Pecah jawaban jadi butir-butir (untuk disusun sebagai daftar). */
function pecahButir(a) {
  const bagi = String(a).split(/\n+|;\s+|\s*\b\d{1,2}[.)]\s+/).map(x => x.trim()).filter(x => x.length > 8);
  return bagi.length >= 3 ? bagi : kalimat(a);
}

/** Kerjakan tugas pengetahuan dari bank. */
function kerjakan(raw, env) {
  const op = operasiTeks(raw, env, false);
  if (op) return op;

  const tg = tugas(raw);
  if (!tg) return null;
  const { o } = tg, jejak = [];

  // Topik yang bukan "pengetahuan" murni (dokumen, rencana, dsb.) — biarkan alur lain.
  if (/\b(?:rencana|jadwal|program|kurikulum|roadmap|laporan|esai|essay|artikel|surat|email|cerita|puisi|presentasi|proposal|tabel|grafik|kode|soal|rancangan|anggaran|resume|cv|jurnal|naskah|skrip|ringkasan|rangkuman|dokumen|berkas|berikut|terlampir)\b/.test(tg.topik))
    return null;

  // Harus jelas tujuannya: "jelaskan" atau menyebut unit/daftar.
  if (!tg.jelas && !(o.unit || tg.daftar
    || /^(?:tips?|poin|langkah|cara|alasan|manfaat|ciri|contoh|jenis|faktor|ide|kiat|fakta|kelebihan|kekurangan|saran|strategi|metode|trik)\b/.test(tg.topik)))
    return null;

  const batas = [
    o.maks ? 'maks. ' + o.maks + ' kalimat' : '',
    o.paragraf ? 'satu paragraf tanpa poin' : '',
    o.poin ? 'bentuk poin' : '',
    o.rinci ? 'rinci' : '',
    o.contoh ? 'dengan contoh' : ''
  ].filter(Boolean);

  jejak.push('Mengenali tugas: ' + (tg.jelas ? 'menjelaskan' : 'menyusun daftar')
    + ' “' + tg.topik + '”' + (batas.length ? '; batasan: ' + batas.join(', ') : '') + '.');

  let jawab, fokusQ = tg.topik;

  if (tg.jelas) {
    const q = /^(?:apa|siapa|bagaimana|mengapa|kapan|di mana|berapa|apakah)\b/.test(tg.topik)
      ? tg.topik : 'apa itu ' + tg.topik;
    const r = env.cari(q);
    if (!r || r.kosong || r.langsung || r.via === 'belum tahu' || !r.jawab) return null;
    if (r.cara === 'perkiraan terdekat' || (typeof r.yakin === 'number' && r.yakin < 0.5))
      return hasil('Aku paham tugasnya: menjelaskan “' + tg.topik + '”. Tapi entri yang paling mendekati di materiku kelihatannya kurang pas dengan topik itu, jadi tidak kujadikan jawaban supaya aku tidak menyesatkan. Coba sebut topiknya dengan kata lain, atau tempel bahan yang ingin kujelaskan atau kuringkas 🌷',
        'instruksi', jejak.concat('Entri terdekat kurang cocok, jadi tidak dipakai sebagai jawaban.'));

    jejak.push('Mencari jawaban di bank pengetahuan untuk “' + q + '”.');
    jawab = r.jawab;

    if (o.rinci) {
      const lain = env.peringkat(q, 3, 0.4)
        .filter(c => c.jenis === 'tanya' && c.a && !jawab.includes(String(c.a).slice(0, 40)))[0];
      if (lain) jawab += '\n\nSelain itu, terkait “' + lain.q + '”: ' + kalimat(lain.a).slice(0, 2).join(' ');
    } else if (o.maks) {
      jawab = kalimat(jawab).slice(0, o.maks).join(' ');
    }

    if (o.paragraf) jawab = jawab.replace(/\s*\n+\s*/g, ' ').replace(/(?:^|\s)[•\-*]\s+/g, ' ').replace(/\s+/g, ' ').trim();
    else if (o.poin) jawab = poin(kalimat(jawab), o.nomor);

    if (o.contoh && !/\bcontoh\b/i.test(jawab)) {
      const ct = env.peringkat('contoh ' + tg.topik, 4, 0.45).filter(c => c.a && /contoh/i.test(c.q))[0];
      jawab += ct
        ? '\n\nContoh dari materiku (“' + ct.q + '”): ' + kalimat(ct.a).slice(0, 2).join(' ')
        : '\n\nSoal contoh: materiku belum memuat contoh khusus untuk topik ini, jadi aku tidak mengarang contoh seolah-olah dari materi.';
    }

    if (o.sederhana)
      jawab += '\n\nCatatan: aku belum punya versi bahasa sederhana khusus, jadi ini penjelasan dari materiku apa adanya.';

  } else {
    // Mode daftar
    const N = o.n && o.unit ? Math.min(o.n, 12) : 5;
    const cal = env.peringkat(tg.topik, 8, 0.2).filter(c => c.a);
    if (!cal.length) return null;

    const semua = [];
    pecahButir(cal[0].a).forEach(b => semua.push(b));
    for (const c of cal.slice(1)) {
      const s1 = kalimat(c.a)[0];
      if (s1) semua.push(s1);
    }

    const lihat = new Set(), pilih = [];
    for (const b of semua) {
      const c = b.slice(0, 40).toLowerCase();
      if (!lihat.has(c)) { lihat.add(c); pilih.push(b); }
      if (pilih.length >= N) break;
    }
    if (!pilih.length) return null;

    jejak.push('Menyusun ' + pilih.length + ' butir dari ' + cal.length + ' entri yang paling cocok dengan topik.');
    jawab = 'Ini ' + pilih.length + ' butir tentang “' + tg.topik + '”:\n'
      + poin(pilih, o.nomor || /\burut/.test(norma(raw)));

    if (pilih.length < N)
      jawab += '\n\nMateriku baru memuat ' + pilih.length + ' butir yang relevan, jadi aku tidak menambah-nambah.';
    if (/\burut/.test(norma(raw)))
      jawab += '\n\nUrutan mengikuti kecocokan dengan topik di materiku, bukan penilaian pasti mana yang terpenting.';
    else
      jawab += '\n\nButir-butir ini kususun dari entri materi yang paling cocok, bukan dari daftar baku.';
  }

  return hasil(jawab, 'pengetahuan', jejak, { q: fokusQ, a: jawab });
}

/* ═══════════════════════════════════════════════════════════
 * 6. TINDAK LANJUT & OBROLAN RINGAN
 * ═══════════════════════════════════════════════════════════ */

const botTerakhir = env => {
  const p = (env && env.pesan) || [];
  for (let i = p.length - 1; i >= 0; i--)
    if (p[i].r === 'bot') return p[i];
  return null;
};

const SUMBER = /^(pengetahuan|konteks percakapan|konteks \+ pengetahuan|instruksi)$/;

/** Cari jawaban bot terakhir yang substansial (dari sumber pengetahuan/instruksi). */
function jawabanTerakhir(env) {
  const p = (env && env.pesan) || [];
  let n = 0;
  for (let i = p.length - 1; i >= 0 && n < 8; i--) {
    if (p[i].r !== 'bot') continue;
    n++;
    if (SUMBER.test(p[i].via || '') && p[i].t && p[i].t.length > 40) return p[i];
  }
  return null;
}

const sudah = (env, c) => ((env && env.pesan) || [])
  .some(m => m.r === 'bot' && m.t && m.t.includes(String(c.a).slice(0, 50)));

const semua = (tok, kunci, isi) =>
  tok.length && tok.every(w => kunci.has(w) || isi.has(w)) && tok.some(w => kunci.has(w));

const set = s => new Set(s.split(' '));

const K_RINGKAS = set('singkat ringkas pendek padat simpel inti intinya persingkat singkatkan ringkaskan ringkasnya singkatnya');
const K_POIN = set('poin bullet butir daftar list poin-poin');
const K_LANJUT = set('lanjut lanjutkan lanjutin teruskan selanjutnya berikutnya next sisanya sambung sambungkan tambahan tambahkan terus');
const FILL = set('oke ok yuk ayo sip siap boleh silakan yang buat buatkan jadikan jadiin bikin ubah tolong coba dong saja aja ya deh nih banget lagi versi lebih jawabannya jawaban tadi itu ini dalam bentuk berbentuk pakai pake gunakan jadi ke dan gimana bagaimana ada apalagi lain kemudian lalu satu dua kalimat 1 2 aja');

const LELUCON = [
  'Kenapa buku matematika sedih? Karena punya terlalu banyak masalah. 😄',
  'Kenapa programmer susah tidur? Soalnya masih banyak bug yang belum ketemu. 😄',
  'Kenapa laptop nggak cocok jadi pemimpin? Karena baru jalan kalau sudah di-charge dulu. 😄',
  'Ikan apa yang paling sopan? Ikan paus… soalnya selalu bilang “pause” dulu sebelum lanjut. 😄',
  'Kenapa jam dinding nggak pernah stres? Karena dia santai, tinggal muter aja. 😄'
];

const FAKTA = [
  'Gurita punya tiga jantung: dua memompa darah ke insang, satu ke seluruh tubuh.',
  'Satu hari di Venus (sekali berputar pada porosnya) lebih lama daripada satu tahunnya mengelilingi Matahari.',
  'Secara botani, pisang termasuk buah beri (berry), sedangkan stroberi bukan.',
  'Cahaya Matahari butuh sekitar 8 menit 20 detik untuk sampai ke Bumi.',
  'Kupu-kupu bisa mencicipi rasa lewat kakinya.',
  'Wombat membuang kotoran berbentuk kubus.',
  'Hiu sudah ada di Bumi lebih lama daripada pohon.',
  'Otak manusia hanya sekitar 2% berat tubuh, tetapi memakai sekitar 20% energinya.'
];

const LEPAS = set('kamu menurut menurutmu lebih suka pilih enakan bagusan mending yang mau ingin kalau buat untuk aku saya nih dong ya sih favorit paling antara apakah apa');
const AKHIR = set('lebih yang itu enak bagus baik cocok seru asik asyik mana banget sekali bagi buat untuk menurutmu kamu nih dong sih ya');

/** Handle pertanyaan pilihan: "A atau B, enakan mana?" */
function pilihan(t, env) {
  if (!/\b(?:menurut(?:mu| kamu)|enakan|bagusan|mending|lebih (?:suka|enak|baik|bagus|cocok|seru|asik|asyik)|pilih|favorit)\b/.test(t)) return null;
  const m = t.match(/([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)?) atau ([\p{L}\p{N}]+(?: [\p{L}\p{N}]+)?)/u);
  if (!m) return null;

  const a = m[1].split(' '), b = m[2].split(' ');
  while (a.length && LEPAS.has(a[0])) a.shift();
  const bb = [];
  for (const w of b) { if (AKHIR.has(w)) break; bb.push(w); }
  if (!a.length || !bb.length) return null;

  const A = a.join(' '), B = bb.join(' ');
  const def = x => {
    const c = env.peringkat(x, 1, 0.6)[0];
    return c && c.jenis === 'tanya' && c.a ? kalimat(c.a)[0] : null;
  };
  const da = def(A), db = def(B);

  let j = 'Aku AI, jadi nggak punya lidah atau selera pribadi—ini bukan soal “enak mana” dari pengalaman 😄 Tapi biar milihnya gampang: tulis 2–3 hal yang paling kamu pentingkan (misalnya biaya, waktu, manfaat, atau rasa), lalu nilai ' + A + ' dan ' + B + ' per hal.';
  if (da && db)
    j += '\n\nDari materiku:\n• ' + huruf1(A) + ': ' + da + '\n• ' + huruf1(B) + ': ' + db;
  return hasil(j + '\n\nKamu sendiri sekarang condong ke mana, dan apa yang paling kamu butuhkan?',
    'obrolan', [
      'Mengenali pertanyaan pilihan antara “' + A + '” dan “' + B + '”.',
      'Tidak berpura-pura punya selera pribadi; memberi cara menimbang dan mengembalikan pilihan ke pengguna.'
    ]);
}

/** Obrolan ringan: salam, tawa, lelucon, fakta, pertanyaan kemampuan, dsb. */
function obrolan(t, raw, env, bot, habisLelucon) {
  const ob = (j, a) => hasil(j, 'obrolan', [
    'Mengenali maksud pesan: ' + a + '.',
    'Membalas proporsional dan memberi ruang untuk giliran berikutnya.'
  ]);

  if (/^(?:halo |hai |hei |hi |hey )?(?:nara )?(?:apa kabar|gimana kabar(?:mu| kamu)?|bagaimana kabar(?:mu| kamu)?|kabar(?:mu| kamu)? (?:gimana|bagaimana)|how are you)(?: hari ini| nih| sekarang| nara| ya)*$/.test(t))
    return ob('Kabarku baik, makasih sudah nanya 🌷 Aku AI jadi nggak capek atau ngantuk, tapi senang kalau ada yang diajak ngobrol. Kamu sendiri gimana hari ini?', 'menanyakan kabar');

  if (/^(?:kamu |nara )?(?:lagi |sedang )?(?:ngapain|apa|sedang apa)(?: nih| sekarang| nara| ya)*$/.test(t))
    return ob('Lagi siap nemenin kamu ngobrol hehe. Kamu sendiri lagi ngapain?', 'basa-basi yang mengundang percakapan');

  const tok = t.split(' ');
  if (tok.length <= 5 && /^(?:w?k(?:w?k)+w?|wk+|ha(?:ha)+h?|hi(?:hi)+|he(?:he)+|xi(?:xi)+|lol|lmao|rofl|ngakak|kocak|lucu|receh)$/.test(tok[0]))
    return ob(habisLelucon
      ? 'Hehe, syukurlah kena 😄 Mau satu lagi?'
      : 'Hehe, seneng kalau bikin kamu ketawa 😄 Ada yang lucu barusan? Ceritain dong.', 'tawa atau reaksi lucu');

  if (/\b(?:lelucon|jokes?|candaan|humor|lawak|receh)\b/.test(t)
    && /\b(?:beri|kasih|kasi|ceritakan|bikin|buat|mau|minta|dengar|dong|coba|ada|satu)\b/.test(t)) {
    S.laluLelucon = true;
    return ob(LELUCON[S.lelucon++ % LELUCON.length], 'meminta hiburan ringan');
  }

  if (/\b(?:fakta|trivia|tahukah)\b.*\b(?:unik|menarik|seru|aneh|random)\b|\b(?:ceritakan|ceritain|cerita)\b.*\b(?:menarik|seru|unik|aneh|baru)\b|\bsesuatu yang (?:menarik|seru|unik|baru)\b/.test(t))
    return ob('Satu fakta buat kamu: ' + FAKTA[S.fakta++ % FAKTA.length] + '\n\nMau fakta lain, atau mau bahas yang ini lebih dalam?', 'meminta cerita atau fakta menarik');

  if (/^(?:apakah |apa |nara |hai |halo )*(?:kamu |nara )?(?:bisa|dapat|sanggup|mau|bersedia)(?: kamu)? (?:bantu|membantu|tolong|menolong)(?: saya| aku| dong| ya| nih| tidak| nggak| ga| gak)*$/.test(t))
    return ob('Bisa banget 🌷 Aku bisa jawab dari materi yang kupunya, menjelaskan topik, menyusun daftar atau ringkasan, mengurutkan dan merapikan teks, menghitung, membaca dokumen/foto/ZIP yang kamu kirim, atau sekadar ngobrol. Mau mulai dari mana?', 'menanyakan kemampuan membantu');

  let m = t.match(/^(?:apakah |apa |nara )*(?:kamu |nara )?(?:bisa|paham|mengerti|menguasai|jago|lancar)(?: kamu)? (?:berbahasa |bahasa )(\p{L}+)(?: tidak| nggak| ga| gak| ya| dong| nih)*$/u);
  if (m) {
    const b = m[1];
    return ob(/^jepang$/.test(b)
      ? 'Aku punya materi bahasa Jepang dasar dan praktis: sapaan, kosakata, dan pola kalimat. Coba tanya, misalnya “cara bilang terima kasih dalam bahasa Jepang”. Kalau belum ada di materiku, aku bilang jujur, bukan menebak.'
      : /^indonesia$/.test(b)
        ? 'Bahasa Indonesia itu bahasa utamaku 🌷'
        : 'Materiku paling kuat di bahasa Indonesia. Untuk bahasa ' + b + ' aku belum punya materi khusus, jadi aku tidak mau mengaku bisa lalu salah. Kalau ada kalimat tertentu, tempel saja dan kita lihat bersama.',
      'menanyakan kemampuan bahasa');
  }

  if (/^(?:kamu |nara |menurutmu |menurut kamu )*(?:setuju|sependapat|sepakat)(?: nggak| tidak| ga| gak| kan| ya| dong| nih| sih| juga)*$/.test(t)
    || /^menurut(?:mu| kamu) (?:gimana|bagaimana)(?: nih| dong| ya)*$/.test(t))
    return ob('Aku nggak punya selera pribadi, jadi yang kusampaikan tadi itu pertimbangan, bukan vonis. Setuju atau enggaknya yang penting cocok sama kebutuhanmu. Kamu sendiri condong ke mana, dan apa alasannya?', 'meminta pendapat atau persetujuan');

  if (/^(?:kenapa|mengapa)(?: ya| sih)? (?:aku|saya|gw|gue)\b.*\b(?:gini|begini|begitu|terus|selalu|sering|susah|sulit)\b/.test(t))
    return ob('Pertanyaan itu wajar banget muncul kalau lagi berat. Dari sini aku nggak bisa menebak penyebabnya dengan pasti, tapi kita bisa urai bareng: kapan rasa ini paling sering muncul, dan biasanya lagi ngapain atau lagi mikirin apa?', 'pertanyaan reflektif yang bernuansa emosi');

  if (/^(?:kamu|nara)(?: itu)? (?:pinter|pintar|keren|hebat|baik|jago|mantap|cerdas|bagus|asik|asyik|lucu)(?: juga| banget| sekali| deh| ya| sih| nih)*$/.test(t))
    return ob('Makasih ya 🌷 Seneng kalau jawabanku bermanfaat. Tapi aku tetap bisa keliru, jadi kalau ada yang terasa janggal, bilang aja ya.', 'pujian ringan');

  if (/^(?:aku |saya |gw |gue )?(?:mau|ingin|pengen|boleh|bisa|izin)(?: aku| saya)? (?:tanya|nanya|bertanya)(?: sesuatu| dong| ya| nih| dulu| boleh| nggak| tidak| ga| gak)*$/.test(t))
    return ob('Boleh banget, silakan tanya 🌷 Aku jawab dari materi yang kupunya, dan kalau belum tahu aku bilang jujur, bukan menebak.', 'pembuka pertanyaan');

  if (/^(?:kenapa|mengapa|kok)(?: ya| sih)? (?:dia|mereka|doi)\b.*\b(?:gitu|begitu|gini|begini|cuek|berubah|marah|jahat|nyebelin|menyebalkan|diam)\b/.test(t))
    return ob('Aku nggak bisa memastikan isi kepala orang lain dari sini, dan tebakanku bisa meleset. Yang bisa kita lihat bareng: apa yang dia lakukan atau katakan tadi, dan bagian mana yang paling bikin kamu kepikiran? Atau mau cerita soal perasaanmu dulu?', 'pertanyaan tentang perilaku orang lain');

  if (/\?\s*$/.test(raw)
    && /^(?:apakah |apa )?(?:kamu |nara )?(?:bisa|dapat|mampu|sanggup)(?: kamu)? (?:bikin|membuat|buat|menulis|menyusun|merangkum|meringkas|menerjemahkan|menghitung|membaca|menjelaskan|mengurutkan|merapikan|menjawab|mengajar|mengajari)\b/.test(t)) {
    const K = [
      [/ringkas|rangkum/, 'Bisa. Tempel teksnya setelah titik dua (misalnya “ringkas teks ini: …”) dan aku pilih kalimat terpentingnya tanpa menambah isi baru. Dokumen, foto, dan ZIP juga bisa kamu kirim lewat tombol +.'],
      [/terjemah/, 'Aku bisa menerjemahkan frasa harian ke bahasa Jepang dari daftar yang kupunya. Terjemahan bebas untuk kalimat panjang belum bisa, karena aku tidak mau mengarang yang bisa salah.'],
      [/hitung/, 'Bisa. Aku bisa menghitung aritmetika, persen, dan soal bernilai bernama, juga menghitung jumlah kata atau karakter pada teks.'],
      [/urut|rapi/, 'Bisa. Beri daftar atau teksnya setelah titik dua, nanti kuurutkan atau kurapikan.'],
      [/baca/, 'Bisa membaca dokumen (CSV, Excel, Word, teks), foto tabel, dan ZIP yang kamu kirim lewat tombol +.'],
      [/jelas|jawab|ajar/, 'Bisa untuk topik yang ada di materiku. Kalau belum ada, aku bilang jujur, tidak menebak.'],
      [/./, 'Aku bisa menyusun daftar atau tips dari materi yang kupunya, serta meringkas dan merapikan teks yang kamu berikan. Menulis karangan bebas dari nol belum bisa, karena aku bekerja dari materi tersimpan.']
    ];
    return ob(K.find(x => x[0].test(t))[1], 'menanyakan kemampuan tertentu');
  }

  const p = pilihan(t, env);
  if (p) return p;
  return null;
}

  /* ═══════════════════════════════════════════════════════════
   * 7. BAHASA JEPANG (frasa harian)
   * ═══════════════════════════════════════════════════════════ */

  const JP = [
    ['selamat pagi', 'おはようございます', 'ohayou gozaimasu', 'versi santai: おはよう (ohayou)'],
    ['selamat siang|halo', 'こんにちは', 'konnichiwa', ''],
    ['selamat malam', 'こんばんは', 'konbanwa', 'sebagai salam bertemu; untuk pamit tidur pakai おやすみなさい (oyasuminasai)'],
    ['selamat tidur', 'おやすみなさい', 'oyasuminasai', 'versi santai: おやすみ (oyasumi)'],
    ['terima kasih', 'ありがとうございます', 'arigatou gozaimasu', 'versi santai: ありがとう (arigatou)'],
    ['sama-sama|sama sama', 'どういたしまして', 'dou itashimashite', ''],
    ['permisi|maaf mengganggu', 'すみません', 'sumimasen', 'juga dipakai untuk memanggil pelayan'],
    ['maaf|minta maaf', 'ごめんなさい', 'gomennasai', 'lebih sopan: 申し訳ありません (moushiwake arimasen)'],
    ['selamat tinggal', 'さようなら', 'sayounara', 'dipakai untuk perpisahan yang agak lama; sehari-hari sering またね (mata ne)'],
    ['sampai jumpa|sampai nanti', 'またね', 'mata ne', 'santai; lebih sopan: また後で (mata atode)'],
    ['apa kabar', 'お元気ですか', 'ogenki desu ka', ''],
    ['salam kenal|senang bertemu', 'はじめまして', 'hajimemashite', ''],
    ['mohon bantuannya|mohon kerja samanya', 'よろしくお願いします', 'yoroshiku onegaishimasu', ''],
    ['selamat makan', 'いただきます', 'itadakimasu', 'diucapkan sebelum makan'],
    ['terima kasih atas makanannya', 'ごちそうさまでした', 'gochisousama deshita', 'diucapkan setelah makan'],
    ['saya berangkat|aku berangkat', 'いってきます', 'ittekimasu', 'dijawab: いってらっしゃい (itterasshai)'],
    ['saya pulang|aku pulang', 'ただいま', 'tadaima', 'dijawab: おかえりなさい (okaerinasai)'],
    ['selamat datang kembali', 'おかえりなさい', 'okaerinasai', ''],
    ['selamat datang', 'いらっしゃいませ', 'irasshaimase', 'sapaan pegawai toko kepada pelanggan'],
    ['ya', 'はい', 'hai', ''],
    ['tidak', 'いいえ', 'iie', ''],
    ['tolong|mohon', 'お願いします', 'onegaishimasu', ''],
    ['saya tidak mengerti|aku tidak mengerti', 'わかりません', 'wakarimasen', ''],
    ['saya mengerti|aku mengerti|saya paham', 'わかりました', 'wakarimashita', ''],
    ['selamat ulang tahun', 'お誕生日おめでとうございます', 'otanjoubi omedetou gozaimasu', ''],
    ['semangat', 'がんばって', 'ganbatte', 'artinya kira-kira “berjuanglah, lakukan yang terbaik”'],
    ['enak', 'おいしい', 'oishii', 'untuk makanan']
  ];

  const roma = x => String(x || '').toLowerCase()
    .replace(/ou/g, 'o').replace(/uu/g, 'u').replace(/[^a-z]/g, '');

  function jepang(raw, t) {
    if (/\bjepang\b/.test(t)
      && /\b(?:terjemah(?:kan)?|artikan|bahasa jepangnya|cara (?:bilang|mengucapkan|ucapkan|mengatakan)|bagaimana (?:bilang|mengucapkan))\b/.test(t)) {
      const m = raw.match(/["“”'‘’«]([^"“”'‘’»]{2,80})["“”'‘’»]/) || raw.match(/[:：]\s*(.{2,80})$/);
      const c = m
        ? norma(m[1])
        : t.replace(/\b(?:tolong|coba|bisa|terjemahkan|terjemah|artikan|cara|bilang|mengucapkan|ucapkan|mengatakan|katakan|bagaimana|apa|ke|dalam|bahasa|jepangnya|jepang|ya|dong|kata|kalimat|frasa|ungkapan|itu|dari|untuk|nih|yang|berarti|jadi|dengan)\b/g, ' ')
            .replace(/\s+/g, ' ').trim();
      if (!c) return null;
      const e = JP.find(x => x[0].split('|').includes(c));
      if (!e && !m) return null;
      const jk = [
        'Mengenali permintaan menerjemahkan “' + c + '” ke bahasa Jepang.',
        'Mencari di daftar frasa harian yang kupunya, tanpa menebak.'
      ];
      if (e)
        return hasil('“' + c + '” dalam bahasa Jepang: ' + e[1] + ' (' + e[2] + ')' + (e[3] ? '\n\nCatatan: ' + e[3] + '.' : ''),
          'obrolan', jk);
      return hasil('Aku paham kamu minta menerjemahkan “' + c + '” ke bahasa Jepang. Frasa itu belum ada di daftar frasa harian yang kupunya, dan aku tidak mau mengarang terjemahan yang bisa salah. Yang sudah kupunya, misalnya: '
        + JP.slice(0, 8).map(x => x[0].split('|')[0]).join(', ') + '.', 'obrolan', jk);
    }

    const am = t.match(/^(?:apa )?(?:arti|artinya|makna|maknanya)(?: dari| kata| kalimat| frasa)? (.+?)(?: itu)?(?: apa)?$/)
      || t.match(/^(.+?) (?:itu )?(?:artinya|berarti|maksudnya) apa$/);
    if (am) {
      const q = roma(am[1]);
      const kana = /[\u3040-\u30ff\u4e00-\u9fff]/.test(am[1]);
      const e = kana
        ? JP.find(x => x[1].includes(am[1]))
        : (q.length >= 4 && (JP.find(x => roma(x[2]) === q) || JP.find(x => roma(x[2]).startsWith(q))));
      if (e)
        return hasil('“' + e[2] + '” (' + e[1] + ') artinya “' + e[0].split('|')[0] + '”.' + (e[3] ? ' ' + huruf1(e[3]) + '.' : ''),
          'obrolan', ['Mengenali pertanyaan arti kata Jepang.', 'Mencari di daftar frasa harian yang kupunya, tanpa menebak.']);
    }

    return null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 8. ENTRY POINT — awal (jalur cepat)
   * ═══════════════════════════════════════════════════════════ */

  function awal(raw, env) {
    const habisLelucon = S.laluLelucon;
    S.laluLelucon = false;

    const t = norma(raw);
    if (!t) return null;

    const op = operasiTeks(raw, env, true);
    if (op && !/\?\s*$/.test(raw.split('\n')[0])) return op;

    const jp = jepang(raw, t);
    if (jp) return jp;

    if (t.split(' ').length > 14) return null;

    const bot = jawabanTerakhir(env);
    let ja = bot ? bot.t : '';
    for (let i = 0; i < 3; i++)
      ja = ja.replace(/^(?:Versi ringkasnya|Ringkasannya|Dalam poin-poin|Oke, aku ulangi ya|Aku membacanya sebagai: “[^”]*”\.?|Lanjut ya\. Yang berkaitan: “[^”]*”)\s*:?\s*/i, '');

    const tok = t.split(' ');

    if (!ja && tok.length <= 6
      && (semua(tok, K_RINGKAS, FILL) || semua(tok, K_POIN, FILL) || semua(tok, K_LANJUT, FILL)
        || /^(?:ada )?contoh(?:nya)? (?:lain|lainnya|lagi|yang lain)$/.test(t)
        || /^(?:ulang(?:i|in)?|coba ulang(?:i)?)(?: dong| ya| lagi| saja| aja)*$/.test(t)))
      return hasil('Aku belum punya jawaban sebelumnya yang bisa kulanjutkan atau kuubah bentuknya. Sebut dulu topik atau pertanyaannya, nanti kujawab, lalu kamu bisa minta ringkas, poin-poin, atau lanjut 🌷',
        'obrolan', ['Mengenali permintaan tindak lanjut, tetapi belum ada jawaban pengetahuan sebelumnya di chat ini.']);

    if (ja && tok.length <= 6) {
      if (semua(tok, K_RINGKAS, FILL)) {
        const k = kalimat(ja);
        if (k.length <= 1)
          return hasil('Jawaban tadi sudah satu kalimat, jadi sudah paling ringkas.',
            'konteks percakapan', ['Mengenali permintaan meringkas jawaban sebelumnya; tidak ada yang bisa dipangkas.']);
        const n = Math.min(k.length - 1, /\b(?:satu|1)\b/.test(t) ? 1 : 2);
        return hasil('Versi ringkasnya: ' + ringkasan(ja, n),
          'konteks percakapan', [
            'Mengenali permintaan meringkas jawaban sebelumnya.',
            'Memilih ' + n + ' kalimat terpenting dari jawaban itu, tanpa menambah isi baru.'
          ]);
      }

      if (semua(tok, K_POIN, FILL))
        return hasil('Dalam poin-poin:\n' + poin(kalimat(ja), false),
          'konteks percakapan', ['Mengubah jawaban sebelumnya menjadi poin-poin.']);

      if (/^(?:jadikan |jadiin |buat |ubah )?(?:satu |1 )?paragraf(?: saja| aja| dong| ya)*$|^tanpa poin(?: saja| aja| dong| ya)*$/.test(t))
        return hasil(ja.replace(/\s*\n+\s*/g, ' ').replace(/(?:^|\s)[•\-*]\s+/g, ' ').replace(/\s+/g, ' ').trim(),
          'konteks percakapan', ['Menggabungkan jawaban sebelumnya menjadi satu paragraf.']);

      if (/^(?:ada )?contoh(?:nya)? (?:lain|lainnya|lagi|yang lain)(?: dong| ya)*$/.test(t)) {
        const f = env.fokus, kunci = (f && f.pertanyaan) || '';
        const ct = kunci
          ? env.peringkat('contoh ' + kunci, 6, 0.3)
              .find(c => c.a && /contoh|penerapan/i.test(c.q) && !S.dipakai.has(c.q) && !sudah(env, c))
          : null;
        if (ct) {
          S.dipakai.add(ct.q);
          return hasil('Contoh dari materiku (“' + ct.q + '”): ' + ct.a,
            'konteks percakapan',
            ['Mencari entri contoh lain yang berkaitan dengan topik sebelumnya.'],
            { q: ct.q, a: ct.a });
        }
        return hasil('Materiku belum memuat contoh lain untuk topik ini, dan aku tidak mau mengarang contoh seolah-olah dari materi. Kalau kamu punya contoh, kirim saja dan kita bahas bersama.',
          'konteks percakapan', ['Tidak ada entri contoh lain yang cocok, jadi tidak mengarang.']);
      }

      if (semua(tok, K_LANJUT, FILL)) {
        const f = env.fokus, kunci = (f && f.pertanyaan) || '';
        const cal = kunci ? env.peringkat(kunci, 6, 0.2).filter(c => c.a && c.jenis === 'tanya') : [];
        const next = cal.find(c => !sudah(env, c) && !S.dipakai.has(c.q));
        if (!next)
          return hasil('Itu sudah hampir semua yang kupunya untuk topik ini. Mau aku ringkas, jadikan poin-poin, atau pindah ke topik lain?',
            'konteks percakapan', ['Tidak ada entri terkait yang belum disampaikan.']);
        S.dipakai.add(next.q);
        return hasil('Lanjut ya. Yang berkaitan: “' + next.q + '”\n' + next.a,
          'konteks percakapan',
          ['Melanjutkan dari topik sebelumnya ke entri terkait: “' + next.q + '”.'],
          { q: next.q, a: next.a });
      }

      if (/^(?:ulang(?:i|in)?|coba ulang(?:i)?|bisa (?:di)?ulang(?:i)?|apa tadi|tadi apa|bilang apa tadi|sekali lagi|hah|maksudnya)(?: dong| ya| lagi| saja| aja)*$/.test(t))
        return hasil('Oke, aku ulangi ya:\n' + ja,
          'konteks percakapan', ['Mengulang jawaban terakhir.']);

      if (/^(?:kok (?:gitu|begitu|bisa|bisa gitu|bisa begitu)|mengapa (?:gitu|begitu|demikian)|alasannya apa|apa alasannya|dasarnya apa|sumbernya apa|masa(?: sih)?|yakin(?: nih| kamu| sih)?|beneran|serius|benarkah|benar tidak)(?: dong| ya| nih| tidak| deh)*$/.test(t)
        && /^(pengetahuan|konteks percakapan|instruksi)$/.test(bot.via || '')) {
        const f = env.fokus;
        return hasil((f && f.pertanyaan ? 'Jawaban tadi kuambil dari materi tentang “' + f.pertanyaan + '”. ' : '')
          + 'Aku menjawab dari bahan yang tersimpan di aku, tidak menebak: kalau entrinya cocok dengan pertanyaanmu aku jawab, kalau tidak aku bilang belum tahu. Kalau menurutmu ada yang janggal, sebutkan bagiannya dan sumber yang kamu pegang, nanti kita bandingkan.',
          'konteks percakapan', ['Menjelaskan dasar jawaban sebelumnya secara jujur, tanpa mengarang alasan baru.']);
      }
    }

    const o = obrolan(t, raw, env, bot, habisLelucon);
    if (o) return o;

    // Retry setelah koreksi ketik untuk pesan pendek.
    if (tok.length <= 10) {
      const t2 = norma(perbaikiKetik(raw).teks);
      if (t2 !== t) return obrolan(t2, raw, env, bot, habisLelucon);
    }
    return null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 9. SESUDAH ALUR DASAR
   * ═══════════════════════════════════════════════════════════ */

  const KATA_TANYA = /\b(?:apa|apakah|siapa|bagaimana|gimana|mengapa|kenapa|kapan|dimana|mana|berapa|kok|bisakah|adakah|tolong|bantu|bantuin|hitung|cari|tunjukkan|beri|berikan|kasih|ajari|bagikan)\b/;
  const IMPER = /^(?:(?:tolong|coba|bisa|mohon)\s+)*(bandingkan|bedakan|jelaskan|terangkan|uraikan|sebutkan|buatkan|susun(?:kan)?|tuliskan|berikan|ceritakan|ajarkan|analisis(?:lah)?|rekomendasikan|terjemahkan|carikan|rangkum(?:kan)?|ringkas(?:kan)?|simpulkan|definisikan|jabarkan)\s+(.+)$/;
  const ILMU = new Set(['pengetahuan', 'konteks + pengetahuan', 'konteks percakapan', 'hitung', 'logika']);
  const EMO = /\b(?:capek|lelah|sedih|stres|stress|cemas|takut|bingung|galau|sendiri|putus asa|marah|kesal|kecewa|bosan|sakit|nangis|menangis|depresi|khawatir|gelisah)\b/;

  function sesudah(raw, r, env, ulang) {
    const jej = r.jejak || [];

    if (r.via === 'instruksi' && jej.some(x => /^Mengurai instruksi:/.test(x)))
      return kerjakan(raw, env);

    const panduan = /\b(?:mulai dari mana|bagaimana cara|gimana cara|cara (?:me|ber)[a-z]+|tips|saran|rekomendasi|langkah)\b/;
    const rawn = norma(raw);

    if (r.via === 'belum tahu' || (r.via === 'obrolan' && panduan.test(rawn) && !EMO.test(rawn))) {
      if (r.via === 'belum tahu') {
        const k = kerjakan(raw, env);
        if (k) return k;
      }

      const n = normal(raw);
      if (n.teks && norma(n.teks) !== rawn) {
        const r2 = ulang(n.teks);
        if (r2 && ILMU.has(r2.via)) {
          const cat = n.ubah.length ? 'Aku membacanya sebagai: “' + n.teks + '”.\n\n' : '';
          return {
            jawab: cat + r2.jawab,
            via: r2.via,
            jejak: ['Merapikan bahasa gaul dan ketikan: “' + n.teks + '”.'].concat(r2.jejak || []),
            fokus: null
          };
        }
      }

      if (r.via === 'obrolan') {
        const dekat = env.peringkat(n.teks || raw, 3, 0.25)
          .filter(c => c.jenis === 'tanya' && c.q).slice(0, 2);
        if (!dekat.length) return null;
        return hasil('Aku belum punya panduan langkah demi langkah yang pas untuk itu, tapi yang paling dekat di materiku: '
          + dekat.map(d => '“' + d.q + '”').join(' atau ') + '. Mau kubahas salah satunya?',
          'obrolan',
          ['Pertanyaan meminta panduan, jadi dicarikan topik terdekat di bank pengetahuan, bukan dijawab dengan basa-basi.']);
      }

      const im = rawn.match(IMPER);
      if (im)
        return hasil('Aku paham tugasnya: ' + im[1] + ' ' + im[2] + '. Tapi materi tentang itu belum ada di bankku, jadi aku tidak mau menebak. Kalau kamu tempel bahan atau teksnya, aku bisa bantu meringkas, merapikan, mengurutkan, atau menyusunnya sesuai format yang kamu mau 🌷',
          'instruksi', [
            'Mengenali perintah “' + im[1] + '” dengan objek “' + im[2] + '”.',
            'Materi untuk objek itu tidak ditemukan, jadi tidak dijawab dengan menebak.'
          ]);

      if (!/\?/.test(raw) && !KATA_TANYA.test(rawn) && rawn.split(' ').length >= 3 && rawn.length <= 200)
        return hasil('Oh gitu ya, makasih sudah cerita. Itu di luar materi yang kupunya, tapi aku tetap mau dengerin. Apa yang paling berkesan buat kamu dari itu?',
          'obrolan', ['Pesan ini pernyataan, bukan pertanyaan faktual, jadi dibalas sebagai obrolan, bukan sebagai “belum tahu”.']);
    }
    return null;
  }

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return {
    awal, sesudah, kerjakan, reset,
    normal, perbaikiKetik, bahasaBaku, kalimat, ringkasan, kendala, tugas
  };
})();
