/* HITUNG LANJUT (Nara 2.2) — persen, pangkat, akar, angka ribuan Indonesia (15.000),
 * x sebagai kali, notasi ilmiah, dan persamaan linear satu variabel (2x + 3 = 11).
 *
 * Dipanggil dari brain.js sebelum hitungan dasar. Tanpa eval.
 * Kalau tidak cocok atau tidak bisa dihitung, hasilnya null dan jalur lama yang bekerja.
 *
 * API publik: coba(teks) → { jawab, langkah } | null
 */
const Hitung = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. FORMAT ANGKA
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Notasi ilmiah ramah Indonesia: 1e-7 → "1,0000 × 10^-7".
   * Dipakai untuk hasil yang sangat kecil atau sangat besar.
   */
  const ilmiah = v => v
    .toExponential(4)
    .replace('.', ',')
    .replace('e', ' × 10^')
    .replace(/\+/, '');

  /**
   * Tampilkan angka dengan format Indonesia.
   *  - -0 → 0
   *  - NaN/Infinity → teks biasa
   *  - |v| ≥ 1e21 → notasi ilmiah (hindari string super panjang)
   *  - v nonzero tapi toLocaleString → "0" (pembulatan) → notasi ilmiah
   *  - selain itu → "1.234,567" (id-ID, maks 6 digit desimal)
   */
  const tampil = v => {
    if (Object.is(v, -0)) v = 0;
    if (!Number.isFinite(v)) return String(v);
    if (Math.abs(v) >= 1e21) return ilmiah(v);
    const s = v.toLocaleString('id-ID', { maximumFractionDigits: 6 });
    // Nilai kecil (mis. 1e-7) bisa collapse jadi "0" — jangan biarkan menyesatkan.
    if (v !== 0 && /^-?0(?:[.,]0+)?$/.test(s)) return ilmiah(v);
    return s;
  };

  /* ═══════════════════════════════════════════════════════════
   * 1. TOKENIZER
   * ═══════════════════════════════════════════════════════════ */

  // Regex global TIDAK boleh di-freeze: String.match(/g) menulis lastIndex dan akan melempar TypeError.
  const TANDA = /\d+(?:\.\d+)?|[a-z]|[()+\-*/^=]/g;

  /**
   * Pecah teks jadi token. Return null kalau ada karakter yang tidak
   * dikenali (supaya "3 2" tidak dianggap "32").
   */
  function tokenkan(s) {
    const tok = s.match(TANDA) || [];
    return tok.length && tok.join('') === s.replace(/\s+/g, '') ? tok : null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 2. PARSER — bentuk linear a·x + b
   * ═══════════════════════════════════════════════════════════ */

  const DEPTH_MAKS = 100;

  /**
   * Urai token jadi `{ a, b }` — bentuk linear.
   * Semua operasi aman untuk linier: kali hanya jika salah satu konstanta,
   * bagi hanya dengan konstanta, pangkat hanya konstanta^konstanta.
   */
  function urai(tok) {
    let i = 0;
    let depth = 0;

    const kali = (p, q) => {
      if (p.a && q.a) throw new Error('bukan linear');
      return { a: p.a * q.b + q.a * p.b, b: p.b * q.b };
    };
    const bagi = (p, q) => {
      if (q.a || !q.b) throw new Error('bagi nol atau variabel');
      return { a: p.a / q.b, b: p.b / q.b };
    };
    const pangkat = (p, q) => {
      if (p.a || q.a) throw new Error('bukan linear');
      const v = Math.pow(p.b, q.b);
      if (!Number.isFinite(v)) throw new Error('tidak valid');
      return { a: 0, b: v };
    };

    function atom() {
      const t = tok[i++];
      if (t === '(') {
        depth++;
        if (depth > DEPTH_MAKS) throw new Error('kurung terlalu dalam');
        const v = ekspresi();
        depth--;
        if (tok[i++] !== ')') throw new Error('kurung');
        return v;
      }
      if (t !== undefined && /^\d/.test(t)) return { a: 0, b: Number(t) };
      if (t !== undefined && /^[a-z]$/.test(t)) return { a: 1, b: 0 };
      throw new Error('token tidak dikenal');
    }

    /**
     * Unary minus & pangkat (right-associative).
     * `-2^2` → `-(2^2) = -4`, bukan `(-2)^2 = 4`.
     * `2^3^2` → `2^(3^2) = 512`.
     */
    function unari() {
      if (tok[i] === '-') { i++; const v = unari(); return { a: -v.a, b: -v.b }; }
      if (tok[i] === '+') { i++; return unari(); }
      const p = atom();
      if (tok[i] === '^') { i++; return pangkat(p, unari()); }
      return p;
    }

    function suku() {
      let v = unari();
      for (;;) {
        const t = tok[i];
        if (t === '*') { i++; v = kali(v, unari()); }
        else if (t === '/') { i++; v = bagi(v, unari()); }
        // Implicit multiplication: 2(x+1) atau 2x
        else if (t === '(' || (t !== undefined && /^[a-z]$/.test(t))) v = kali(v, unari());
        else return v;
      }
    }

    function ekspresi() {
      let v = suku();
      for (;;) {
        const t = tok[i];
        if (t === '+') { i++; const q = suku(); v = { a: v.a + q.a, b: v.b + q.b }; }
        else if (t === '-') { i++; const q = suku(); v = { a: v.a - q.a, b: v.b - q.b }; }
        else return v;
      }
    }

    const hasil = ekspresi();
    if (i !== tok.length) throw new Error('sisa token');
    return hasil;
  }

  /* ═══════════════════════════════════════════════════════════
   * 3. PERSAMAAN LINEAR SATU VARIABEL
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Selesaikan persamaan linear satu variabel.
   * Contoh: "2x + 3 = 11", "-x = 5", "2(3 + x) = 14".
   *
   * Guard: kalau tidak ada operator atau pola `\d\s*[a-z]` di teks,
   * return null — biar `x = 5` (tanpa operasi) atau `x = 5` diteruskan
   * ke logika.js sebagai pernyataan, bukan persamaan yang dipecahkan.
   */
  function persamaan(t, asli) {
    const bagian = t.split('=');
    const huruf = [...new Set(t.match(/[a-z]/g) || [])];

    if (bagian.length !== 2
        || !bagian[0].trim()
        || !bagian[1].trim()
        || huruf.length !== 1) return null;
    if (!/[+\-*/^(]|\d\s*[a-z]/.test(t)) return null;

    const kiriTok = tokenkan(bagian[0]);
    const kananTok = tokenkan(bagian[1]);
    if (!kiriTok || !kananTok) return null;

    const kiri = urai(kiriTok);
    const kanan = urai(kananTok);
    const v = huruf[0];
    const A = kiri.a - kanan.a;
    const B = kanan.b - kiri.b;
    const rumus = bagian[0].trim() + ' = ' + bagian[1].trim();

    // A = 0: tidak ada solusi atau semua nilai memenuhi
    if (A === 0) {
      if (B === 0) {
        return {
          jawab: 'Persamaan ini berlaku untuk semua nilai ' + v + '.',
          langkah: ['Persamaan: ' + rumus, 'Kedua ruas ekuivalen untuk semua nilai ' + v + '.']
        };
      }
      return {
        jawab: 'Tidak ada nilai ' + v + ' yang memenuhi persamaan ini.',
        langkah: ['Persamaan: ' + rumus, 'Kedua ruas tidak mungkin sama untuk nilai ' + v + ' apa pun.']
      };
    }

    const x = B / A;
    if (!Number.isFinite(x)) return null;

    const koef = A === 1 ? '' : A === -1 ? '-' : tampil(A);
    const sisi = koef + v + ' = ' + tampil(B);

    // Susun penjelasan langkah — hindari kalimat redundan saat |A| = 1.
    let caranya;
    if (A === 1) {
      caranya = 'Caranya: ' + sisi + '.';
    } else if (A === -1) {
      caranya = 'Caranya: ' + sisi + ', jadi ' + v + ' = ' + tampil(-B) + '.';
    } else {
      caranya = 'Caranya: ' + sisi + ', jadi ' + v + ' = ' + tampil(B)
        + ' : ' + tampil(A) + ' = ' + tampil(x) + '.';
    }

    return {
      jawab: 'Hasilnya: ' + v + ' = ' + tampil(x) + ' ✨\n' + caranya,
      langkah: ['Persamaan: ' + rumus, 'Pindahkan suku: ' + sisi, v + ' = ' + tampil(x)]
    };
  }

  /* ═══════════════════════════════════════════════════════════
   * 4. NORMALISASI INPUT
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Ubah kalimat menjadi bentuk hitungan siap-parse.
   * Urutan langkah:
   *   1. Lowercase, buang ?!, ganti "sama dengan" → "=", "persen" → "%"
   *   2. Buang pembungkus: "berapakah x", "nilai x dari", "= ?", "x = ?", titik akhir
   *   3. Format angka: ribuan Inggris/Indonesia, desimal koma
   *   4. Persen: "X ± Y%", "X%", "X% dari Y"
   *   5. Akar & pangkat
   *   6. Operator: Unicode (×, ÷, −), kata kerja (kali, dibagi, dst.)
   *   7. Kata umum yang tidak perlu
   *   8. Koma pemisah
   */
  function normal(s) {
    let t = String(s || '').toLowerCase();

    // 1. Dasar
    t = t.replace(/[?!]/g, ' ')
         .replace(/\bsama\s+(?:dengan|dgn)\b/g, '=')
         .replace(/\bpersen\b/g, '%');

    // 2. Pembungkus
    t = t.replace(/[,.]?\s*\b(?:berapakah|berapa|nilai|cari|tentukan)\s+(?:nilai\s+)?[a-z]\s*$/, ' ')
         .replace(/^\s*(?:berapakah|berapa|nilai|cari|tentukan)\s+(?:nilai\s+)?[a-z]\b/, ' ')
         .replace(/\s[a-z]\s+berapa\s*$/, ' ');
    t = t.replace(/(?:[,;]\s*[a-z]\s*)?=\s*$/, '')
         .replace(/\.\s*$/, '')
         .replace(/[,;]+\s*$/, '');

    // 3. Format angka: ribuan Inggris → ribuan Indonesia → desimal koma
    //    Urutan penting: "15,000" harus jadi 15000, bukan 15.0.
    t = t.replace(/\d{1,3}(?:,\d{3})+(?!\d)/g, m => m.replace(/,/g, ''))
         .replace(/\d{1,3}(?:\.\d{3})+(?!\d)/g, m => m.replace(/\./g, ''))
         .replace(/(\d),(\d{1,6})(?!\d)/g, '$1.$2');

    // 4. Persen
    t = t.replace(
      /(\d+(?:\.\d+)?)\s*(\+|-|tambah|ditambah|plus|naik|bertambah|kurang|dikurangi|minus|turun|berkurang)\s*(\d+(?:\.\d+)?)\s*%/g,
      (m, a, op, p) => a + '*(1' + (/^(?:\+|tambah|ditambah|plus|naik|bertambah)$/.test(op) ? '+' : '-') + p + '/100)'
    );
    t = t.replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)');
    t = t.replace(/(\(\d+(?:\.\d+)?\/100\))\s*dari\s*(?=[\d(])/g, '$1*');

    // 5. Akar & pangkat
    t = t.replace(/(?:\bakar(?:\s+dari)?|√)\s*\(?\s*(\d+(?:\.\d+)?)\s*\)?/g,
      (m, n) => '(' + Math.sqrt(Number(n)) + ')');
    t = t.replace(/\bpangkat\b/g, '^')
         .replace(/\bkuadrat\b/g, '^2')
         .replace(/\bkubik\b/g, '^3');

    // 6. Operator: Unicode + kata kerja
    t = t.replace(/[×✕✖]/g, '*')
         .replace(/÷/g, '/')
         .replace(/[−–—]/g, '-');
    t = t.replace(/\b(?:dikali|di\s*kali|kali)\b/g, '*')
         .replace(/(\d|\))\s*x\s*(?=[\d(])/g, '$1*')
         .replace(/\b(?:dibagi(?:\s+dengan)?|bagi(?:\s+dengan)?)\b/g, '/')
         .replace(/\b(?:ditambah|tambah|plus)\b/g, '+')
         .replace(/\b(?:dikurangi|kurang|minus|turun)\b/g, '-');

    // 7. Kata umum yang tidak perlu (termasuk partikel & sisa obrolan)
    t = t.replace(/\b(?:berapakah|berapa|hitunglah|hitung|tolong|coba|jika|maka|apa|adalah|ialah|nilai|cari|tentukan|hasil|jawab|jawaban|jawabannya|kalkulasi|kalkulasikan|kerjakan|ya|yah|dong|deh|sih|nih|kok|kan|please|plis)\b/g, ' ');

    // Sapaan/partikel yang aman dibuang. Kata lain SENGAJA dibiarkan: kalau masih ada
    // kata asing di kalimat (mis. "3 apel + 2 apel", "prinsip cadangan data 3-2-1"),
    // coba() akan menolaknya dan soal diteruskan ke Logika / pengetahuan.
    t = t.replace(/\b(?:kak|kakak|min|admin|bantu|bantuin|nara|hai|halo|permisi|mohon|ayo)\b/g, ' ');

    // 8. Koma pemisah → anggap daftar (tidak dihitung)
    t = t.replace(/,\s*/g, ' ; ');

    return t.replace(/\s+/g, ' ').trim();
  }

  /* ═══════════════════════════════════════════════════════════
   * 5. ENTRY POINT
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Coba hitung `asli`. Return `{ jawab, langkah }` atau `null`.
   *
   * Alur:
   *  1. Normalisasi.
   *  2. Kalau ada `=`, coba `persamaan` — kalau gagal, return null
   *     (jangan fall-through ke hitungan biasa, karena `=` tidak valid untuk ekspresi).
   *  3. Kalau tidak ada `=`, tokenkan + pastikan tidak ada huruf (variabel).
   *  4. Pastikan ada operator/akar/persen (kalau cuma angka, bukan hitungan).
   *  5. Urai dan kembalikan.
   */
  function coba(asli) {
    if (typeof asli !== 'string' || !/\d/.test(asli)) return null;

    try {
      const t = normal(asli);
      if (!t) return null;

      // Persamaan atau bukan?
      if (t.includes('=')) {
        return persamaan(t, asli); // null jika persamaan tidak valid
      }

      // Bukan persamaan: harus murni angka + operator.
      const tok = tokenkan(t);
      if (!tok || /[a-z]/.test(t)) return null;

      // Butuh setidaknya satu operator atau kata operasi.
      const ada = /[+\-*/^]/.test(t)
        || /\bakar|√|persen|%|pangkat|kuadrat|kubik/.test(asli.toLowerCase());
      if (!ada) return null;

      const v = urai(tok).b;
      if (!Number.isFinite(v)) return null;

      return {
        jawab: 'Hasilnya: ' + tampil(v) + ' ✨',
        langkah: ['Hitung: ' + t.replace(/\s+/g, '') + ' = ' + tampil(v) + '.']
      };
    } catch (e) {
      return null;
    }
  }

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return { coba };
})();
