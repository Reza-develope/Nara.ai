/* OTAK: cara Nara.ai berpikir. Setiap langkah dicatat ke "jejak" dan ditampilkan sebagai Cara berpikir.
   Urutan: perintah -> ingatan -> hitung -> logika (nilai bernama) -> pengetahuan yang berakar -> sapaan dan aturan -> belum tahu (dicatat).
   Suara dan sifatnya (feminim) ada di js/kepribadian.js. */
const Brain = (() => {
  const KUNCI = 'otak-ai-v2', CATATAN = 'otak-ai-belum';
  const BAD = new Set(['__proto__', 'constructor', 'prototype']);
  const MAX_MEMORY = 500;   // batas jumlah ingatan di perangkat
  const MAX_BELUM = 200;    // batas pertanyaan belum terjawab

  const baca = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch (e) { return def; } };
  const tulis = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  // Data dimuat divalidasi ulang agar tahan localStorage rusak / hasil edit manual.
  const data = baca(KUNCI, null) || { created: new Date().toISOString(), memory: {}, days: [] };
  if (!data.memory || typeof data.memory !== 'object' || Array.isArray(data.memory)) data.memory = {};
  if (!Array.isArray(data.days)) data.days = [];
  if (typeof data.created !== 'string' || Number.isNaN(Date.parse(data.created))) data.created = new Date().toISOString();

  // Sanitasi ingatan: hanya string dengan kunci yang aman yang boleh tinggal.
  for (const k of Object.keys(data.memory)) {
    if (BAD.has(k) || typeof data.memory[k] !== 'string') delete data.memory[k];
  }
  // Setiap simpan menegakkan batas jumlah ingatan.
  const simpan = () => {
    const ks = Object.keys(data.memory);
    if (ks.length > MAX_MEMORY) for (const k of ks.slice(0, ks.length - MAX_MEMORY)) delete data.memory[k];
    return tulis(KUNCI, data);
  };

  // Helper: panggilan ke Kepribadian yang aman walau modul belum siap.
  const ucap = (k, d) => { try { return Kepribadian.ucap(k, d); } catch (e) { return ''; } };
  const adaModul = (m) => typeof m !== 'undefined' && m && typeof m === 'object';

  // Pertanyaan yang belum bisa dijawab. Bisa dilihat lewat perintah "catatan".
  const belum = () => {
    const v = baca(CATATAN, []);
    return Array.isArray(v) ? v.filter(x => x && typeof x.q === 'string') : [];
  };
  function catatBelum(q) {
    const daftar = belum().filter(x => x.q !== q);
    daftar.unshift({ q, waktu: new Date().toISOString() });
    tulis(CATATAN, daftar.slice(0, MAX_BELUM));
  }

  // Hitung sederhana. Hanya angka dan operator yang lolos, jadi aman dievaluasi.
  function toMath(s) {
    const e = s.toLowerCase()
      .replace(/berapa|hitung|tolong|coba|sama dengan|[=?]/g, ' ')
      .replace(/\b(kali|dikali|kalikan)\b/g, '*')
      .replace(/\b(dibagi|bagi|bagikan)(\s+dengan)?\b/g, '/')
      .replace(/\b(tambah|ditambah|tambahkan|plus)\b/g, '+')
      .replace(/\b(kurang|dikurang|dikurangi|kurangkan|minus)\b/g, '-')
      .replace(/,/g, '.')
      .replace(/\s+/g, ' ').trim();
    return /^[\d\s+\-*\/().]+$/.test(e) && !/\d\s+\d/.test(e) && /\d/.test(e) && /[+\-*\/]/.test(e) ? e : '';
  }

  // Evaluator aritmetika kecil tanpa eval/Function.
  // Melempar galat bila ekspresi rusak supaya alasannya bisa dicatat ke jejak.
  function hitungEkspresi(teks) {
    const padat = teks.replace(/\s+/g, '');
    const token = padat.match(/\d+(?:\.\d+)?|[()+\-*/]/g) || [];
    if (!token.length || token.join('') !== padat) throw new SyntaxError('Ada karakter yang tidak aku mengerti.');
    let i = 0;
    const faktor = () => {
      const t = token[i++];
      if (t === '+') return faktor();
      if (t === '-') return -faktor();
      if (t === '(') {
        const v = jumlah();
        if (token[i++] !== ')') throw new SyntaxError('Kurungnya tidak seimbang.');
        return v;
      }
      if (!t || !/^\d/.test(t)) throw new SyntaxError('Angkanya tidak valid.');
      return Number(t);
    };
    const kaliBagi = () => {
      let v = faktor();
      while (token[i] === '*' || token[i] === '/') {
        const op = token[i++], b = faktor();
        if (op === '/' && b === 0) throw new RangeError('Pembagian dengan nol tidak terdefinisi.');
        v = op === '*' ? v * b : v / b;
      }
      return v;
    };
    const jumlah = () => {
      let v = kaliBagi();
      while (token[i] === '+' || token[i] === '-') {
        const op = token[i++], b = kaliBagi();
        v = op === '+' ? v + b : v - b;
      }
      return v;
    };
    const hasil = jumlah();
    if (i !== token.length) throw new SyntaxError('Ekspresi tidak valid.');
    if (!Number.isFinite(hasil)) throw new RangeError('Hasilnya tidak terbatas.');
    return hasil;
  }

  // ATURAN BAWAAN untuk sapaan dan hal umum. Dicek setelah pengetahuan.
  // Kalimatnya diambil dari Kepribadian. Tambah aturan baru di sini.
  const RULES = [
    { id: 'pamit', k: ['dadah', 'bye', 'babay', 'sampai jumpa'], fn: () => ucap('pamit') },
    { id: 'terima kasih', k: ['terima kasih', 'thanks', 'thx'], fn: () => ucap('terimaKasih') },
    { id: 'sapaan', max: 4, k: ['halo', 'hai', 'hei', 'hey', 'pagi', 'siang', 'sore', 'malam', 'assalamualaikum'], fn: () => Sapaan.kata() },
    { id: 'kabar', k: ['apa kabar'], fn: () => ucap('kabar') },
    { id: 'identitas', max: 3, k: ['kamu siapa', 'siapa kamu'], fn: () => ucap('identitas') },
    { id: 'gender', k: ['cewek atau cowok', 'cowok atau cewek', 'perempuan atau laki laki', 'laki laki atau perempuan', 'jenis kelamin kamu', 'kamu cewek', 'kamu cowok', 'kamu perempuan', 'kamu laki laki'], fn: () => ucap('gender') },
    { id: 'jam', k: ['jam berapa', 'pukul berapa'], fn: () => 'Sekarang pukul ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' menurut jam di perangkat ini ' + ucap('emo') },
    { id: 'tanggal', k: ['hari apa', 'tanggal berapa'], fn: () => 'Hari ini ' + new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' ' + ucap('emo') },
    { id: 'dukungan sedih', max: 12, k: ['saya sedih', 'lagi sedih', 'merasa sedih', 'saya kecewa', 'lagi kecewa'], fn: () => ucap('sedih') },
    { id: 'dukungan lelah', max: 12, k: ['saya capek', 'saya lelah', 'lagi lelah', 'lagi capek'], fn: () => ucap('lelah') },
    { id: 'dukungan bingung', max: 12, k: ['saya bingung', 'lagi bingung', 'tidak paham', 'belum paham'], fn: () => ucap('bingung') },
    { id: 'ikut senang', max: 12, k: ['saya senang', 'lagi senang', 'saya bahagia'], fn: () => ucap('senang') },
    { id: 'konfirmasi paham', max: 8, k: ['oh begitu', 'oke paham', 'sudah paham', 'ngerti sekarang'], fn: () => ucap('paham') },
    { id: 'bantuan', k: ['bantuan', 'bisa apa', 'menu'], fn: () => ucap('bantuan') },
  ];

  function statistik() {
    const umur = Math.max(1, Math.floor((Date.now() - (Date.parse(data.created) || Date.now())) / 864e5) + 1);
    const penget = adaModul(Pengetahuan) && typeof Pengetahuan.jumlah === 'function' ? Pengetahuan.jumlah() : 0;
    return { umur, pengetahuan: penget, ingatan: Object.keys(data.memory).length, aktif: data.days.length, belum: belum().length };
  }

  function berpikir(raw, opsi = {}) {
    const jejak = [], catat = t => jejak.push(t);
    const bungkus = (jawab, via) => ({ jawab, via, jejak });
    try {
      const s = (raw || '').trim().slice(0, 2000);
      if (!s) return bungkus(ucap('kosong') || 'Ada yang bisa aku bantu? 🌸', 'kosong');
      const n = Pengetahuan.norm(s);
      catat('Pesan: "' + s.slice(0, 120) + '"');
      catat('Kata kunci: ' + (Pengetahuan.tokens(s).join(', ') || 'tidak ada'));
      let m;

      // 1. Perintah khusus
      if (/^catatan hapus$/i.test(s)) { tulis(CATATAN, []); catat('Perintah: hapus catatan.'); return bungkus('Sudah aku hapus ya, catatan pertanyaan yang belum terjawab 🌸', 'perintah'); }
      if (/^catatan$/i.test(s)) {
        catat('Perintah: lihat catatan.');
        const daftar = belum();
        return bungkus(daftar.length ? daftar.slice(0, 20).map((x, i) => (i + 1) + '. ' + x.q).join('\n') : 'Belum ada pertanyaan yang tercatat nih 🌸', 'perintah');
      }
      if (/^statistik$/i.test(s)) {
        catat('Perintah: lihat statistik.');
        const st = statistik();
        return bungkus('Hari ke-' + st.umur + ', ' + st.pengetahuan + ' pengetahuan, ' + st.ingatan + ' ingatan, aktif ' + st.aktif + ' hari, ' + st.belum + ' belum terjawab 🌸', 'perintah');
      }
      if ((m = s.match(/^ingat\s*:\s*(.+?)\s*=\s*(.+)$/s))) {
        const k = m[1].trim().toLowerCase().slice(0, 40), v = m[2].trim().slice(0, 200);
        if (!k || BAD.has(k)) return bungkus('Formatnya begini ya: ingat: kunci = nilai', 'memori');
        data.memory[k] = v;
        simpan();
        catat('Perintah: simpan ingatan "' + k + '".');
        return bungkus('Oke, aku ingat ya: ' + k + ' = ' + v + ' 🌸', 'memori');
      }
      if (/^(ingatan|ingatanku|apa yang kamu ingat tentang saya)$/i.test(s)) {
        const daftar = Object.entries(data.memory);
        catat('Perintah: lihat ingatan tersimpan.');
        return bungkus(daftar.length ? 'Ini yang tersimpan di perangkat ini:\n' + daftar.map(([k, v], i) => (i + 1) + '. ' + k + ' = ' + v).join('\n') : 'Belum ada ingatan pribadi yang tersimpan ya 🌸', 'memori');
      }
      if (/^preferensi kerja$/i.test(s)) {
        const p = adaModul(Pemahaman) && typeof Pemahaman.semuaPreferensi === 'function' ? Pemahaman.semuaPreferensi() : {};
        catat('Perintah: lihat preferensi kerja.');
        return bungkus(Object.keys(p).length ? 'Preferensi kerja yang tersimpan di perangkat ini:\n' + Object.values(p).map((x, i) => (i + 1) + '. ' + x).join('\n') : 'Belum ada preferensi kerja yang tersimpan ya 🌸', 'perintah');
      }
      if (/^hapus preferensi kerja$/i.test(s)) {
        if (adaModul(Pemahaman) && typeof Pemahaman.hapusPreferensi === 'function') Pemahaman.hapusPreferensi();
        catat('Perintah: hapus preferensi kerja.');
        return bungkus('Preferensi kerja tersimpan sudah dihapus dari perangkat ini 🌸', 'perintah');
      }
      if (/^instruksi terakhir$/i.test(s)) {
        const p = adaModul(Pemahaman) && typeof Pemahaman.instruksiTerakhir === 'function' ? Pemahaman.instruksiTerakhir() : null;
        catat('Perintah: lihat instruksi terakhir.');
        if (!p) return bungkus('Belum ada instruksi kerja yang tersimpan ya 🌷', 'perintah');
        const baris = ['Tugas: ' + (p.aksiLabel || p.aksi || ((p.larangan || []).length ? 'mencatat batasan atau larangan' : 'tidak diketahui')), p.topik ? 'Objek: ' + p.topik : '', p.tujuan ? 'Tujuan: ' + p.tujuan : '', ...(p.rangkaianAksi || []).slice(1).map(x => 'Tindakan lanjutan: ' + x.label), p.bahasa ? 'Bahasa: ' + p.bahasa : '', ...(p.format || []).map(x => 'Format: ' + x), ...(p.batasan || []).map(x => 'Batasan: ' + x), ...(p.cakupan || []).map(x => 'Cakupan: ' + x), ...(p.kriteria || []).map(x => 'Kriteria: ' + x), ...(p.sumber || []).map(x => 'Sumber: ' + x), ...(p.larangan || []).map(x => 'Larangan: ' + x), ...(p.urutan || []).map(x => 'Urutan: ' + x), ...(p.relasi || []).map(x => 'Relasi: ' + x), ...(p.konflik || []).map(x => 'Konflik: ' + x), ...(p.missing || []).map(x => 'Belum tersedia: ' + x)].filter(Boolean);
        return bungkus('Instruksi terakhir yang tercatat:\n' + baris.join('\n'), 'perintah');
      }
      if (/^lupakan konteks$/i.test(s)) {
        if (adaModul(Dialog) && typeof Dialog.hapusFokus === 'function') Dialog.hapusFokus();
        if (adaModul(Pemahaman) && typeof Pemahaman.hapusInstruksi === 'function') Pemahaman.hapusInstruksi();
        catat('Perintah: hapus konteks percakapan dan instruksi tugas aktif.');
        return bungkus('Konteks topik dan instruksi tugas terakhir sudah dihapus dari perangkat ini 🌸', 'memori');
      }
      if (/^hapus semua ingatan$/i.test(s)) {
        data.memory = {};
        if (adaModul(Dialog) && typeof Dialog.hapusFokus === 'function') Dialog.hapusFokus();
        simpan();
        catat('Perintah: hapus seluruh ingatan pribadi.');
        return bungkus('Semua ingatan pribadi yang tersimpan di perangkat ini sudah dihapus ya 🌸', 'memori');
      }
      if ((m = s.match(/^(?:lupakan|hapus ingatan)\s*:?\s*(.+)$/i))) {
        const k = m[1].trim().toLowerCase().replace(/^saya\s+/, '').slice(0, 40);
        if (!k || BAD.has(k)) return bungkus('Sebutkan kunci ingatan yang ingin dihapus, misalnya: lupakan: warna favorit', 'memori');
        const ada = Object.prototype.hasOwnProperty.call(data.memory, k);
        delete data.memory[k];
        simpan();
        catat('Perintah: hapus ingatan "' + k + '".');
        return bungkus(ada ? 'Oke, ingatan tentang ' + k + ' sudah dihapus dari penyimpanan lokal 🌸' : 'Aku tidak menemukan ingatan dengan kunci itu 🌷', 'memori');
      }

      // 2. Ingatan tentang kamu
      if (/\b(apa|siapa)\b.*\bnama (saya|aku|gw|gue)\b|\bnama (saya|aku|gw|gue) (apa|siapa)\b|\b(?:apa|siapa)\b.*\bnamaku\b|\bnamaku (?:apa|siapa)\b/i.test(s)) {
        catat('Ingatan: menanyakan nama.');
        return bungkus(data.memory.nama ? 'Nama kamu ' + data.memory.nama + ' 🌸' : 'Aku belum tahu namamu nih. Coba ketik: nama saya ... ya 🌸', 'memori');
      }
      if ((m = s.match(/\b(?:nama (?:saya|aku|gw|gue)|namaku|panggil (?:aku|saya|gw|gue))(?: adalah)? ([\p{L}]{2,20}(?: [\p{L}]{2,20})?)/iu))) {
        const nama = m[1].replace(/\b\p{L}/gu, c => c.toUpperCase());
        data.memory.nama = nama;
        simpan();
        catat('Ingatan: simpan nama.');
        return bungkus('Salam kenal, ' + nama + '! Namamu sudah aku ingat ya 🌸', 'memori');
      }

      // 3a. Hitung lanjut: persen, pangkat, akar, ribuan (15.000), x sebagai kali, dan persamaan satu variabel
      if (adaModul(Hitung) && typeof Hitung.coba === 'function') {
        const lanjut = Hitung.coba(s);
        if (lanjut) {
          lanjut.langkah.forEach(catat);
          return bungkus(lanjut.jawab, 'hitung');
        }
      }

      // 3. Hitung
      const expr = toMath(s);
      if (expr) {
        try {
          const v = hitungEkspresi(expr);
          catat('Hitung: ' + expr + ' = ' + v + '.');
          return bungkus('Hasilnya: ' + v.toLocaleString('id-ID', { maximumFractionDigits: 6 }) + ' ✨', 'hitung');
        } catch (e) {
          const pesan = e && e.message ? e.message : 'ekspresinya tidak aku pahami';
          catat('Hitung gagal: ' + pesan);
          // Bagi nol dijawab Logika (lengkap dengan gaya bahasanya); galat lain tetap dilaporkan di sini.
          if (!(e && e.name === 'RangeError')) {
            return bungkus('Aku belum bisa menghitung itu: ' + pesan + ' 🌷', 'hitung');
          }
        }
      }

      // 3b. Soal dengan nilai bernama (js/logika.js)
      if (adaModul(Logika) && typeof Logika.selesaikan === 'function') {
        const soal = Logika.selesaikan(s);
        if (soal) {
          soal.langkah.forEach(catat);
          const kunci = { hasil: 'hasilHitung', catat: 'catatNilai', hilang: 'nilaiHilang', nol: 'bagiNol' }[soal.jenis];
          return bungkus(ucap(kunci, soal) + (soal.rumus ? '\n' + soal.rumus : ''), 'logika');
        }
      }

      // 4. Konteks percakapan: rujukan singkat dari topik terakhir
      if (adaModul(Dialog) && typeof Dialog.proses === 'function') {
        const lanjutan = Dialog.proses(s);
        if (lanjutan) { lanjutan.jejak.forEach(catat); return bungkus(lanjutan.jawab, lanjutan.via); }
      }

      // 4b. Keterampilan mengobrol (js/obrolan.js)
      if (adaModul(Obrolan) && typeof Obrolan.proses === 'function') {
        const obrolan = Obrolan.proses(s);
        if (obrolan) { obrolan.jejak.forEach(catat); return bungkus(obrolan.jawab, obrolan.via); }
      }

      // 5. Pengetahuan yang berakar
      let hasil = { jumlah: 0, hit: null, dekat: [] };
      try { hasil = Pengetahuan.cari(s) || hasil; }
      catch (e) { catat('Pencarian pengetahuan gagal: ' + (e && e.message ? e.message : String(e))); }
      catat('Dicari di ' + hasil.jumlah + ' entri pengetahuan.');
      const h = hasil.hit;
      if (h && h.jenis === 'tanya') {
        catat('Cocok dengan "' + h.q + '", skor ' + h.skor.toFixed(2) + '.');
        let jawab;
        try { jawab = typeof h.a === 'function' ? h.a() : h.a; }
        catch (e) { jawab = 'Maaf, aku tidak bisa menjawab itu sekarang 🌷'; catat('Fungsi jawaban gagal: ' + (e && e.message ? e.message : String(e))); }
        if (adaModul(Dialog) && typeof Dialog.setFokus === 'function') { try { Dialog.setFokus(h.q, jawab, 'pengetahuan'); } catch (e) {} }
        return bungkus(jawab, 'pengetahuan');
      }
      if (h) {
        catat('Cocok dengan potongan dokumen' + (h.s ? ' dari ' + h.s : '') + ', skor ' + h.skor.toFixed(2) + '.');
        const jawab = h.a + (h.s ? '\n\nSumber: ' + h.s : '');
        if (adaModul(Dialog) && typeof Dialog.setFokus === 'function') { try { Dialog.setFokus(s, jawab, 'dokumen'); } catch (e) {} }
        return bungkus(jawab, 'dokumen');
      }
      catat('Tidak ada entri yang cukup cocok.');

      // 5. Sapaan dan aturan bawaan
      const teks = ' ' + n + ' ';
      for (const r of RULES) {
        if ((r.max && n.split(' ').length > r.max) || !r.k.some(k => teks.includes(' ' + k + ' '))) continue;
        catat('Cocok aturan: ' + r.id + '.');
        try { return bungkus(r.fn(), 'aturan'); }
        catch (e) { catat('Aturan gagal: ' + (e && e.message ? e.message : String(e))); }
      }

      // 6. Belum tahu
      if (!opsi.tanpaCatatan) catatBelum(s.slice(0, 300));
      catat(opsi.tanpaCatatan ? 'Belum ada jawaban yang cocok.' : 'Pertanyaan dicatat untuk nanti.');
      const dekat = (hasil && Array.isArray(hasil.dekat) && hasil.dekat.length)
        ? '\n\nMungkin maksudmu: ' + hasil.dekat.map(d => '"' + d.q + '"').join(' atau ') + '?'
        : '';
      return bungkus((ucap('belumTahu') || 'Aku belum tahu jawabannya 🌷') + dekat, 'belum tahu');
    } catch (e) {
      catat('Kesalahan internal: ' + (e && e.message ? e.message : String(e)));
      return bungkus('Maaf, aku mengalami kendala saat memproses pesanmu 🌷 Coba lagi ya.', 'galat');
    }
  }

  // Catat hari ini sebagai hari aktif (untuk statistik).
  const hari = new Date().toLocaleDateString('en-CA');
  if (!data.days.includes(hari)) { data.days = [...data.days, hari].slice(-4000); simpan(); }

  return { berpikir, statistik, catatBelum };
})();
