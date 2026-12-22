/* ZIP (Nara 2.1) — buka file ZIP (termasuk docx dan xlsx, yang sebenarnya ZIP)
 * langsung di browser tanpa pustaka luar.
 *
 * Hasil buka() = array dari:
 *   { nama, blob }         - entri berhasil dibuka
 *   { nama, lewati: true } - tidak bisa dibuka (password, terlalu besar, lewat batas jumlah, rusak)
 *   { nama, abaikan: true } - ditolak saringan (tidak diurai, hemat waktu)
 *
 * Cepat & hemat memori untuk ZIP besar berisi banyak foto:
 *   • ZIP tidak dimuat utuh; hanya daftar isi (di ujung file) & bagian terpakai
 *     yang dibaca lewat Blob.slice.
 *   • Entri tanpa kompresi (foto yang sudah dimampatkan biasanya disimpan begitu saja)
 *     dikembalikan sebagai irisan tanpa disalin.
 *   • Entri berkompresi diurai paralel sebanyak jumlah inti prosesor.
 *   • File sampah (._foto.jpg dari macOS, .DS_Store, Thumbs.db, __MACOSX, desktop.ini)
 *     dibuang supaya tidak ikut dibaca.
 *
 * API publik: buka, urutAlami, paralel
 */
const Zip = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA
   * ═══════════════════════════════════════════════════════════ */

  // Magic signature (little-endian uint32).
  const SIG_EOCD  = 0x06054b50;   // End of Central Directory
  const SIG_PUSAT = 0x02014b50;   // Central directory file header
  const SIG_LOKAL = 0x04034b50;   // Local file header

  // Ukuran minimum file ZIP yang valid: EOCD (22 byte) tanpa komentar.
  const MIN_ZIP = 22;

  // Panjang maksimum komentar ZIP (uint16 max).
  const MAKS_KOMENTAR = 65535;

  // Bit flag pada header entri.
  const FLAG_TERENKRIPSI = 0x1;     // entri dienkripsi
  const FLAG_UTF8        = 0x800;   // nama file di-encode UTF-8

  // Metode kompresi yang didukung: 0 = stored, 8 = deflate.
  const METODE_DIDUKUNG = [0, 8];

  // Nilai marker ZIP64 (uint32 max / uint16 max).
  const MAKS_U32 = 0xFFFFFFFF;

  /* ═══════════════════════════════════════════════════════════
   * 1. HELPER DASAR
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Jumlah core paralel (dibatasi 2..8).
   * Di-memoize karena `navigator.hardwareConcurrency` nilainya stabil per sesi.
   */
  let _inti = null;
  const inti = () => {
    if (_inti == null) {
      const n = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
      _inti = Math.max(2, Math.min(8, n));
    }
    return _inti;
  };

  /** Baca slice Blob sebagai DataView (little-endian friendly). */
  const baca = async (blob, a, b) =>
    new DataView(await blob.slice(a, b).arrayBuffer());

  /**
   * Deteksi file sampah dari OS / tool yang tidak relevan:
   *   - __MACOSX/*  : folder metadata macOS
   *   - ._*         : AppleDouble resource fork (macOS)
   *   - .DS_Store   : cache folder Finder
   *   - Thumbs.db   : cache thumbnail Windows
   *   - desktop.ini : metadata folder Windows
   */
  const sampah = nama => {
    const dasar = nama.split('/').pop();
    if (!dasar) return true;
    if (nama.startsWith('__MACOSX')) return true;
    if (dasar.startsWith('._')) return true;
    const l = dasar.toLowerCase();
    return l === '.ds_store' || l === 'thumbs.db' || l === 'desktop.ini';
  };

  /* ═══════════════════════════════════════════════════════════
   * 2. URUTAN & PARALEL
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Urutan alami: "foto2" sebelum "foto10", supaya nomor foto di laporan
   * sesuai urutan nama file.
   */
  const urutAlami = (a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

  /**
   * Jalankan tugas paralel dengan batas `n` yang berjalan bersamaan.
   * Hasil tetap berurutan sesuai `daftar`.
   *
   * Catatan: error di satu tugas TIDAK menggagalkan yang lain —
   * caller bertanggung jawab menangkap error per-task di dalam `kerja`.
   *
   * @param {Array} daftar
   * @param {number} n - jumlah paralel (di-clamp ke 1..daftar.length)
   * @param {function(item, index): Promise} kerja
   * @returns {Promise<Array>} hasil sesuai urutan input
   */
  async function paralel(daftar, n, kerja) {
    const hasil = new Array(daftar.length);
    let i = 0;
    // Guard: n harus ≥1 dan ≤ panjang daftar.
    const nJalan = Math.min(Math.max(1, n | 0), daftar.length);
    await Promise.all(Array.from({ length: nJalan }, async () => {
      while (i < daftar.length) {
        const k = i++;
        hasil[k] = await kerja(daftar[k], k);
      }
    }));
    return hasil;
  }

  /* ═══════════════════════════════════════════════════════════
   * 3. DEKODE NAMA FILE — UTF-8 dengan fallback Latin-1
   * ═══════════════════════════════════════════════════════════ */

  const _decUtf8 = new TextDecoder('utf-8');
  const _decLatin1 = (() => {
    try { return new TextDecoder('windows-1252'); }
    catch (e) { return new TextDecoder('latin1'); }
  })();

  /**
   * Dekode nama file dari byte mentah.
   *  - Kalau flag UTF-8 (0x800) di-set → langsung decode UTF-8.
   *  - Kalau tidak → coba UTF-8 dulu (paling umum di ZIP modern),
   *    kalau ada replacement char (U+FFFD) → fallback Latin-1/Windows-1252.
   *
   * Heuristik: ZIP lama bisa pakai CP437 atau encoding lokal lain yang
   * tidak didukung `TextDecoder`; Latin-1 setidaknya menghasilkan karakter
   * yang terbaca, meski mungkin tidak 100% benar.
   */
  function dekodeNama(bytes, flagUtf8) {
    if (flagUtf8) return _decUtf8.decode(bytes);
    const utf8 = _decUtf8.decode(bytes);
    if (!utf8.includes('\uFFFD')) return utf8;
    try { return _decLatin1.decode(bytes); }
    catch (e) { return utf8; }
  }

  /* ═══════════════════════════════════════════════════════════
   * 4. DETEKSI ZIP64
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Cek apakah ZIP ini pakai format ZIP64 (belum didukung).
   * Marker: nilai field EOCD sama dengan 0xFFFF / 0xFFFFFFFF —
   * itu artinya angka sebenarnya ada di ZIP64 EOCD record terpisah.
   */
  function _zip64(jumlah, ukuranPusat, awalPusat) {
    return jumlah === 0xFFFF
      || ukuranPusat === MAKS_U32
      || awalPusat === MAKS_U32;
  }

  /* ═══════════════════════════════════════════════════════════
   * 5. BUKA — entry point utama
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Buka file ZIP dan kembalikan daftar entri.
   *
   * @param {Blob|File} file - sumber ZIP (harus punya `.size` & `.slice`)
   * @param {object} [opsi]
   * @param {number} [opsi.maks=1000] - batas jumlah entri yang DITERIMA (setelah saring)
   * @param {number} [opsi.besar=25e6] - batas ukuran satu entri yang diurai (byte)
   * @param {function(string):boolean} [opsi.saring] - filter nama file; true = proses
   * @param {number} [opsi.paralel=inti()] - berapa entri diurai bersamaan
   * @param {boolean} [opsi.urut=false] - urutkan hasil secara alami
   *
   * @returns {Promise<Array<{nama, blob?|lewati?|abaikan?}>>}
   * @throws {Error} kalau ZIP tidak valid, ZIP64, atau browser tidak dukung DecompressionStream
   */
  async function buka(file, {
    maks = 1000,
    besar = 25e6,
    saring = null,
    paralel: n = inti(),
    urut = false
  } = {}) {
    // ── Validasi input ──
    if (!file || typeof file.size !== 'number' || typeof file.slice !== 'function') {
      throw new Error('bukan file/blob yang valid');
    }
    const total = file.size;
    if (total < MIN_ZIP) {
      throw new Error('bukan ZIP yang valid (terlalu kecil)');
    }

    // ── 1) Cari EOCD (End of Central Directory) di ujung file ──
    // Komentar ZIP maks 65535 byte, jadi EOCD pasti ada di ekor ≤ 22 + 65535 byte.
    const ekor = Math.min(total, MIN_ZIP + MAKS_KOMENTAR);
    const tv = await baca(file, total - ekor, total);
    let e = ekor - MIN_ZIP;
    while (e >= 0 && tv.getUint32(e, true) !== SIG_EOCD) e--;
    if (e < 0) throw new Error('bukan ZIP yang valid (EOCD tidak ditemukan)');

    const jumlah = tv.getUint16(e + 10, true);
    const ukuranPusat = tv.getUint32(e + 12, true);
    const awalPusat = tv.getUint32(e + 16, true);

    if (_zip64(jumlah, ukuranPusat, awalPusat)) {
      throw new Error('ZIP ini pakai format ZIP64 dan belum didukung; pecah jadi beberapa ZIP lebih kecil');
    }
    if (awalPusat + ukuranPusat > total) {
      throw new Error('ZIP rusak atau terpotong (central directory di luar file)');
    }

    // ── 2) Baca daftar isi (central directory) sekali jalan ──
    const v = await baca(file, awalPusat, awalPusat + ukuranPusat);
    const u = new Uint8Array(v.buffer);
    const hasil = [];
    const kerja = [];

    let p = 0;
    let diterima = 0;   // entri yang lolos saring (bukan lewati/abaikan)

    for (let i = 0; i < jumlah && p + 46 <= v.byteLength; i++) {
      if (v.getUint32(p, true) !== SIG_PUSAT) {
        throw new Error('ZIP rusak: central directory tidak terbaca di entri ' + i);
      }

      const flag = v.getUint16(p + 8, true);
      const cara = v.getUint16(p + 10, true);
      const ukuran = v.getUint32(p + 20, true);
      const asli = v.getUint32(p + 24, true);
      const pn = v.getUint16(p + 28, true);   // panjang nama
      const pe = v.getUint16(p + 30, true);   // panjang extra field
      const pk = v.getUint16(p + 32, true);   // panjang komentar
      const lok = v.getUint32(p + 42, true);  // offset local header

      const bytes = u.subarray(p + 46, p + 46 + pn);
      const nama = dekodeNama(bytes, (flag & FLAG_UTF8) !== 0);
      p += 46 + pn + pe + pk;

      // Folder dan file sampah → buang tanpa masuk hasil.
      if (nama.endsWith('/') || sampah(nama)) continue;

      // ── Saring DULU ──
      // Entri yang tidak relevan (mis. teks di ZIP berisi 5000 foto) tidak boleh
      // menghabiskan kuota `maks`. Kalau saring dijalankan setelah cek maks,
      // gambar di urutan belakang bisa hilang.
      if (saring && !saring(nama)) {
        hasil.push({ nama, abaikan: true });
        continue;
      }

      // ── Cek dukungan & batas fisik entri ──
      const tidakDidukung = (flag & FLAG_TERENKRIPSI) !== 0
        || !METODE_DIDUKUNG.includes(cara)
        || asli > besar
        || ukuran === MAKS_U32
        || asli === MAKS_U32
        || lok === MAKS_U32;

      if (tidakDidukung) {
        hasil.push({ nama, lewati: true });
        continue;
      }

      // ── Batas jumlah entri yang diterima ──
      if (diterima >= maks) {
        hasil.push({ nama, lewati: true });
        continue;
      }
      diterima++;

      const item = { nama };
      hasil.push(item);
      kerja.push({ item, lok, ukuran, cara });
    }

    // ── 3) Kalau ada entri terkompresi & browser tidak dukung → gagal cepat ──
    if (kerja.some(k => k.cara === 8) && typeof DecompressionStream === 'undefined') {
      throw new Error('browser ini belum mendukung DecompressionStream untuk membuka ZIP terkompresi');
    }

    // ── 4) Baca isi: stored = slice, deflate = stream decompress ──
    await paralel(kerja, n, async k => {
      try {
        const h = await baca(file, k.lok, k.lok + 30);
        if (h.byteLength < 30 || h.getUint32(0, true) !== SIG_LOKAL) {
          k.item.lewati = true;
          return;
        }
        const namaLen = h.getUint16(26, true);
        const extraLen = h.getUint16(28, true);
        const awal = k.lok + 30 + namaLen + extraLen;
        if (awal + k.ukuran > total) {
          k.item.lewati = true;
          return;
        }

        let blob = file.slice(awal, awal + k.ukuran);
        if (k.cara === 8) {
          try {
            blob = await new Response(
              blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))
            ).blob();
          } catch (err) {
            k.item.lewati = true;
            return;
          }
        }
        k.item.blob = blob;
      } catch (err) {
        // Error lain (I/O, slice, dsb.) → tandai lewati; jangan gagalkan seluruh batch.
        k.item.lewati = true;
      }
    });

    // Bersihkan blob pada entri yang gagal (kalau parser isi terlanjur set).
    for (const x of hasil) if (x.lewati) delete x.blob;

    return urut ? hasil.sort((a, b) => urutAlami(a.nama, b.nama)) : hasil;
  }

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return { buka, urutAlami, paralel };
})();
