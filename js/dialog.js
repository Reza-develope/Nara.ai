/* DIALOG (Nara 2.1) — konteks percakapan lintas giliran.
 * Menyimpan satu topik terakhir di perangkat lokal (localStorage).
 *
 * Modul ini ringan dan defensif: kalau storage tidak tersedia, modul tetap
 * jalan (tapi tanpa persistensi lintas sesi). Kalau Pengetahuan tidak
 * ke-load, `proses` memakai normalisasi/tokenisasi fallback.
 *
 * API publik: setFokus, getFokus, hapusFokus, proses, reset
 */
const Dialog = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA
   * ═══════════════════════════════════════════════════════════ */

  const KEY = 'nara-dialog-v1';
  const BATAS_PERTANYAAN = 300;
  const BATAS_JAWABAN = 3000;

  /** Sumber yang sah untuk `setFokus` — di luar ini di-fallback ke 'pengetahuan'. */
  const SUMBER_SAH = Object.freeze([
    'pengetahuan',
    'konteks percakapan',
    'konteks + pengetahuan',
    'instruksi'
  ]);

  /* ═══════════════════════════════════════════════════════════
   * 1. STORAGE (validasi + read/write)
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Validasi objek fokus: harus punya pertanyaan & jawaban (string non-empty).
   * Return null kalau tidak valid → caller memperlakukan sebagai "tidak ada fokus".
   */
  function _validasiFokus(f) {
    if (!f || typeof f !== 'object') return null;
    if (typeof f.pertanyaan !== 'string' || !f.pertanyaan.trim()) return null;
    if (typeof f.jawaban !== 'string' || !f.jawaban.trim()) return null;
    return {
      pertanyaan: f.pertanyaan,
      jawaban: f.jawaban,
      sumber: typeof f.sumber === 'string' ? f.sumber : 'pengetahuan',
      waktu: typeof f.waktu === 'string' ? f.waktu : ''
    };
  }

  function _baca() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!v || typeof v !== 'object') return { fokus: null };
      return { fokus: _validasiFokus(v.fokus) };
    } catch (e) {
      return { fokus: null };
    }
  }

  let state = _baca();

  function _simpan() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      /* penyimpanan lokal dapat dinonaktifkan */
    }
  }

  /* ═══════════════════════════════════════════════════════════
   * 2. API STATE
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Simpan fokus percakapan (topik + jawaban terakhir).
   * @param {string} pertanyaan
   * @param {string} jawaban
   * @param {string} [sumber='pengetahuan'] - harus salah satu SUMBER_SAH
   * @returns {boolean} true kalau berhasil disimpan; false kalau input kosong
   */
  function setFokus(pertanyaan, jawaban, sumber = 'pengetahuan') {
    const p = String(pertanyaan || '').trim();
    const j = String(jawaban || '').trim();
    if (!p || !j) return false;

    state.fokus = {
      pertanyaan: p.slice(0, BATAS_PERTANYAAN),
      jawaban: j.slice(0, BATAS_JAWABAN),
      sumber: SUMBER_SAH.includes(sumber) ? sumber : 'pengetahuan',
      waktu: new Date().toISOString()
    };
    _simpan();
    return true;
  }

  /** Ambil fokus saat ini (atau null). */
  function getFokus() {
    return state.fokus;
  }

  /**
   * Hapus fokus.
   * @returns {boolean} true kalau memang ada yang dihapus.
   */
  function hapusFokus() {
    if (!state.fokus) return false;
    state.fokus = null;
    _simpan();
    return true;
  }

  /** Kosongkan total (fokus + storage). Berguna untuk sesi baru. */
  function reset() {
    state = { fokus: null };
    _simpan();
  }

  /* ═══════════════════════════════════════════════════════════
   * 3. NORMALISASI & TOKENISASI (defensif terhadap Pengetahuan)
   * ═══════════════════════════════════════════════════════════ */

  /** Normalisasi via Pengetahuan.norm; fallback kalau tidak tersedia. */
  function _norm(s) {
    if (typeof Pengetahuan !== 'undefined' && Pengetahuan && typeof Pengetahuan.norm === 'function') {
      return Pengetahuan.norm(String(s || '')).trim().replace(/\s+/g, ' ');
    }
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  /** Tokenisasi via Pengetahuan.tokens; fallback split sederhana. */
  function _tokens(s) {
    if (typeof Pengetahuan !== 'undefined' && Pengetahuan && typeof Pengetahuan.tokens === 'function') {
      return Pengetahuan.tokens(s);
    }
    return s.split(/\s+/).filter(Boolean);
  }

  /* ═══════════════════════════════════════════════════════════
   * 4. POLA (precompiled regex)
   * ═══════════════════════════════════════════════════════════ */

  /** Permintaan mengulang jawaban terakhir. */
  const RE_ULANG = /^(?:ulang|ulangi|ulangin)(?:\s+jawaban(?:\s+tadi)?)?$|^baca\s+ulang(?:\s+jawaban)?(?:\s+tadi)?$|^apa\s+tadi$/;

  /** Permintaan contoh — termasuk "contoh lain", "kasih contoh", dll. */
  const RE_CONTOH = /^(?:contoh(?:nya)?|contoh\s+lain|misalnya|kasih\s+contoh(?:nya)?|beri\s+contoh(?:nya)?)(?:\s+dong)?$/;

  /** Permintaan yang jelas-jelas melanjutkan topik sebelumnya. */
  const RE_LANGSUNG = /^(?:itu\s+apa|itu\s+maksudnya(?:\s+apa|\s+gimana)?|apa\s+maksudnya|maksudnya(?:\s+apa|\s+gimana)?|maksud(?:\s+dari)?\s+yang\s+tadi|yang\s+tadi|hal\s+tadi|topik\s+tadi|kenapa(?:\s+begitu)?|mengapa(?:\s+demikian)?|jelasin(?:\s+lagi|\s+lebih\s+lanjut|\s+lebih\s+detail)?|jelaskan(?:\s+lagi|\s+lebih\s+lanjut|\s+lebih\s+detail)?|terangkan\s+lagi|lanjut(?:\s+dong)?|lebih\s+detail|lebih\s+lanjut)$/;

  /** Pembuka pertanyaan baru — bukan follow-up meskipun pendek. */
  const RE_PERTANYAAN_BARU = /^(?:apa\s+itu|apa\s+arti|apa\s+pengertian|apa\s+perbedaan|bagaimana|gimana|mengapa|kenapa|siapa|kapan|di\s+mana|dimana|jelaskan|sebutkan)\s+\S+/;

  /** Rujukan singkat di awal kalimat: "itu apa", "tersebut gimana", dst. */
  const RE_RUJUKAN_AWAL = /^(?:itu|tersebut|yang\s+tadi|hal\s+tadi|topik\s+tadi|yang\s+barusan|begitu|demikian|apa\s+tadi)(?:\s|$)/;

  /** "apanya?", "gimana caranya?" — rujukan di akhir kalimat. */
  const RE_RUJUKAN_AKHIR = /^(?:apa|bagaimana|gimana)\b.*\b[\p{L}]+nya$/u;

  /* ═══════════════════════════════════════════════════════════
   * 5. PROSES — tangani pesan tindak lanjut
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Proses `raw` sebagai pesan tindak lanjut dari fokus terakhir.
   * Return `{ jawab, via, jejak }` atau `null` kalau tidak bisa ditangani.
   *
   * Alur:
   *  1. Ambil fokus. Kalau kosong → null.
   *  2. Normalisasi + tokenisasi (fallback kalau Pengetahuan tidak ada).
   *  3. "ulang" / "apa tadi" → ulang jawaban terakhir.
   *  4. "contoh" → cari contoh di jawaban; kalau tidak ada, jelaskan keterbatasan.
   *  5. Deteksi "langsung" (follow-up eksplisit) atau "rujukan" (singkat, pakai kata tunjuk).
   *  6. Kalau bukan keduanya → null (biar alur lain yang tangani).
   *  7. Cari entri lanjutan di Pengetahuan dengan konteks topik + pesan baru.
   *     Kalau ketemu entri berbeda → jadikan fokus baru.
   *  8. Kalau tidak → jawab dengan konteks eksplisit sesuai jenis permintaan.
   */
  function proses(raw) {
    const fokus = state.fokus;
    if (!fokus) return null;

    const t = _norm(raw).replace(/[?!.,]+$/g, '');
    if (!t) return null;

    const kata = _tokens(t);

    /* ── 3. Permintaan mengulang ── */
    if (RE_ULANG.test(t)) {
      return {
        jawab: 'ini jawaban terakhir yang tadi kita bahas:\n' + fokus.jawaban,
        via: 'konteks percakapan',
        jejak: [
          'Menemukan jawaban terakhir di konteks lokal.',
          'Topik: ' + fokus.pertanyaan
        ]
      };
    }

    /* ── 4. Permintaan contoh ── */
    if (RE_CONTOH.test(t)) {
      // Cari contoh di dalam jawaban tersimpan. Nara tidak mengarang.
      const m = fokus.jawaban.match(/(?:contoh(?:nya)?|misalnya)\s*[:,-]\s*([^.!?]+(?:[.!?][^.!?]+)?)/i);
      const isi = m ? m[1].trim() : '';
      return {
        jawab: isi
          ? 'contoh untuk topik tadi: ' + isi
          : 'topik kita tadi adalah “' + fokus.pertanyaan + '”. aku belum menyimpan contoh khusus untuk topik ini. yang tersedia di materi adalah:\n' + fokus.jawaban
            + '\n\naku nggak mau membuat contoh seolah-olah berasal dari materi yang sudah tersimpan.',
        via: 'konteks percakapan',
        jejak: [
          'Mengenali permintaan contoh sebagai lanjutan topik sebelumnya.',
          'Memeriksa apakah contoh tersedia di jawaban tersimpan.'
        ]
      };
    }

    /* ── 5. Deteksi follow-up ── */
    const langsung = RE_LANGSUNG.test(t);
    const pertanyaanBaru = RE_PERTANYAAN_BARU.test(t);
    const rujukan = !pertanyaanBaru && kata.length <= 4 && (
      RE_RUJUKAN_AWAL.test(t) || RE_RUJUKAN_AKHIR.test(t)
    );

    if (!langsung && !rujukan) return null;

    /* ── 7. Coba cari entri lanjutan di bank pengetahuan ── */
    // Gabungkan topik sebelumnya + pesan baru sebagai query. Kalau ketemu entri
    // yang berbeda dari topik lama, jadikan itu fokus baru.
    const hasil = Pengetahuan.cari(fokus.pertanyaan + ' ' + t);
    const h = hasil.hit;
    if (h && h.jenis === 'tanya' && h.q !== fokus.pertanyaan) {
      const jawab = typeof h.a === 'function' ? h.a() : h.a;
      setFokus(h.q, jawab, 'pengetahuan');
      return {
        jawab,
        via: 'konteks + pengetahuan',
        jejak: [
          'Menghubungkan pertanyaan singkat dengan topik sebelumnya.',
          'Menemukan entri lanjutan: ' + h.q
        ]
      };
    }

    /* ── 8. Tidak ada entri lanjutan → jelaskan berdasarkan fokus ── */
    let jawab;
    if (/^(?:kenapa|mengapa)/.test(t)) {
      jawab = 'pertanyaan “' + t + '” merujuk pada topik “' + fokus.pertanyaan + '”. jawaban yang tersimpan adalah:\n'
        + fokus.jawaban
        + '\n\naku belum punya alasan tambahan yang terpisah di bank pengetahuan. bagian mana dari penjelasan tadi yang ingin kamu telusuri?';
    } else if (/^(?:jelasin|jelaskan|terangkan|lanjut|lebih\s+detail|lebih\s+lanjut)/.test(t)) {
      jawab = 'kita masih membahas “' + fokus.pertanyaan + '”. penjelasan yang tersedia saat ini:\n'
        + fokus.jawaban
        + '\n\naku belum menyimpan uraian tambahan di luar materi tersebut.';
    } else {
      jawab = 'yang sedang kita bahas tadi adalah “' + fokus.pertanyaan + '”. maksudnya berdasarkan materi yang tersimpan:\n'
        + fokus.jawaban;
    }
    return {
      jawab,
      via: 'konteks percakapan',
      jejak: [
        'Mengenali kata rujukan pada pesan baru.',
        'Mengambil topik terakhir dari konteks lokal.',
        'Tidak menambahkan fakta di luar jawaban yang tersimpan.'
      ]
    };
  }

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return { setFokus, getFokus, hapusFokus, proses, reset };
})();
