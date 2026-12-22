/* ANTARMUKA (Nara 2.0+) — layar awal dengan sapaan sesuai jam di HP, chat, pilihan versi
 * (Nara 1.0 atau 2.0), tingkat berpikir Nara 2.0 (Tanpa usaha, Sedang, Mendalam), kolom
 * ketik banyak baris, Cara berpikir yang bisa dibuka, dan riwayat chat di perangkat. */
(() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. KONSTANTA & HELPER DASAR
   * ═══════════════════════════════════════════════════════════ */

  const KUNCI = 'nara-pengaturan-v1';
  const NAMA_TINGKAT = Object.freeze(['Tanpa usaha', 'Sedang', 'Mendalam']);

  /** Saran pertanyaan awal, di-indexed berdasarkan versi Nara. */
  const SARAN = Object.freeze({
    2: Object.freeze([
      'Apa itu inflasi dan apa itu obligasi?',
      'Apa beda inflasi dan obligasi?',
      'Jika apel = 12 dan jeruk = 17, tiga apel + 4 jeruk?',
      'Apa itu keamanan siber?'
    ]),
    1: Object.freeze([
      'Apa itu fotosintesis',
      'Apa itu inflasi',
      '12 * 3 + 4',
      'bantuan'
    ])
  });

  /** Ambil elemen berdasarkan id. */
  const $ = id => document.getElementById(id);

  /** Buat elemen DOM dengan kelas & teks opsional. */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /* ═══════════════════════════════════════════════════════════
   * 1. REFERENSI ELEMEN DOM (fail-fast)
   * ═══════════════════════════════════════════════════════════ */

  const ui = {
    app: $('app'), hero: $('hero'), sapaan: $('sapaan'), sub: $('sapaanSub'),
    saran: $('saran'), stats: $('stats'), msg: $('messages'),
    form: $('form'), input: $('input'), kirimBtn: $('kirimBtn'),
    enterMode: $('enterMode'),
    panel: $('panel'), daftar: $('daftar'), panelStat: $('panelStat'),
    versiBtn: $('versiBtn'), versiMenu: $('versiMenu'), versiNama: $('versiNama'),
    tingkat: $('tingkat'),
    menu: $('menu'), tutup: $('tutup'), tirai: $('tirai'),
    baru: $('baru'), baruTop: $('baruTop'), hapusSemua: $('hapusSemua'),
    file: $('file')
  };

  {
    const hilang = Object.keys(ui).filter(k => !ui[k]);
    if (hilang.length) {
      console.error('UI: elemen DOM wajib tidak ditemukan:', hilang);
      return;
    }
  }

  /* ═══════════════════════════════════════════════════════════
   * 2. STATE & PENGATURAN
   * ═══════════════════════════════════════════════════════════ */

  let sibuk = false;      // true saat berkas sedang dibaca: chat tidak boleh diganti
  let berpikir = false;   // true selama animasi proses berpikir berjalan
  let giliran = 0;        // nomor putaran (naik saat kirim / muatChat)

  // Deteksi perangkat sentuh untuk menentukan mode Enter.
  const sentuh = (() => {
    try {
      return (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
        || 'ontouchstart' in window;
    } catch (e) { return false; }
  })();

  const set = { versi: 2, level: 1, enter: sentuh ? 'baris' : 'kirim' };

  // Muat pengaturan dari localStorage dengan validasi.
  try {
    const v = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    if (v && typeof v === 'object') {
      if (v.versi === 1 || v.versi === 2) set.versi = v.versi;
      if (v.level === 0 || v.level === 1 || v.level === 2) set.level = v.level;
      if (v.enter === 'baris' || v.enter === 'kirim') set.enter = v.enter;
    }
  } catch (e) { /* pakai bawaan */ }

  const simpanSet = () => {
    try { localStorage.setItem(KUNCI, JSON.stringify(set)); }
    catch (e) { /* abaikan */ }
  };

  /* ═══════════════════════════════════════════════════════════
   * 3. UTILITAS UI
   * ═══════════════════════════════════════════════════════════ */

  const gulir = () => { ui.msg.scrollTop = ui.msg.scrollHeight; };

  /**
   * Tambah gelembung chat ke layar.
   * @param {'user'|'bot'} role
   * @param {string} text
   * @param {string|null} via - sumber jawaban (label jejak)
   * @param {string[]|null} jejak - langkah "Cara berpikir"
   * @param {boolean} [simpan=true] - catat ke Riwayat?
   * @param {object|null} [ekstra] - { v:'2.0', l:level, y:keyakinan }
   * @returns {HTMLElement} elemen .msg yang ditambahkan
   */
  function say(role, text, via, jejak, simpan = true, ekstra = null) {
    const wrap = el('div', 'msg ' + role);
    wrap.appendChild(el('div', 'bubble', text));

    const v2 = role === 'bot' && ekstra && ekstra.v === '2.0';
    if (v2) {
      const m = el('div', 'meta');
      m.appendChild(el('b', null, 'Nara 2.0 · '
        + (ekstra.l === -1 ? 'Berkas' : NAMA_TINGKAT[ekstra.l] || '')));
      if (typeof ekstra.y === 'number')
        m.appendChild(el('span', null, Math.round(ekstra.y * 100) + '% yakin'));
      wrap.appendChild(m);
    }

    if (jejak && jejak.length) {
      const d = el('details', 'jejak');
      const ol = el('ol');
      for (const t of jejak) ol.appendChild(el('li', null, t));
      d.addEventListener('toggle', () => {
        if (d.open) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      d.append(
        el('summary', null, v2
          ? 'Cara berpikir · ' + jejak.length + ' langkah'
          : 'Cara berpikir' + (via ? ': ' + via : '')),
        ol
      );
      wrap.appendChild(d);
    }

    ui.msg.appendChild(wrap);
    gulir();
    if (simpan) catat(role, text, via, jejak, ekstra);
    return wrap;
  }

  /* ═══════════════════════════════════════════════════════════
   * 4. PENYIMPANAN & STATISTIK
   * ═══════════════════════════════════════════════════════════ */

  let peringatan = false;

  /** Catat pesan ke Riwayat. Kalau penyimpanan penuh, beri peringatan sekali. */
  function catat(role, text, via, jejak, ekstra) {
    if (!Riwayat.tambah(role, text, via, jejak, ekstra) && !peringatan) {
      peringatan = true;
      say('bot',
        'Penyimpanan di perangkat ini penuh, jadi percakapan terbaru mungkin tidak tersimpan. '
        + 'Hapus beberapa riwayat lama lewat menu di kiri atas ya 🌷',
        null, null, false);
    }
  }

  /** Perbarui baris statistik di header & panel. */
  function tampilStat() {
    let s;
    try { s = Brain.statistik(); } catch (e) { return; }
    if (!s || typeof s.umur !== 'number') return;
    ui.stats.textContent = 'Hari ke-' + s.umur + ', ' + s.pengetahuan + ' pengetahuan';
    ui.panelStat.textContent = ui.stats.textContent;
  }

  /* ═══════════════════════════════════════════════════════════
   * 5. PENERAPAN PENGATURAN KE TAMPILAN
   * ═══════════════════════════════════════════════════════════ */

  function isiSaran() {
    ui.saran.textContent = '';
    for (const t of SARAN[set.versi]) {
      const b = el('button', null, t);
      b.type = 'button';
      b.addEventListener('click', () => { ui.input.value = t; ukur(); proses(); });
      ui.saran.appendChild(b);
    }
  }

  function teksSub() {
    return set.versi === 2
      ? 'Pilih seberapa dalam aku berpikir di bawah: Tanpa usaha, Sedang, atau Mendalam 🌸 Kirim foto atau dokumen lewat tombol +.'
      : 'Tanya materi yang sudah aku pelajari ya 🌸 Kirim foto atau dokumen lewat tombol +, atau ketik "bantuan" untuk melihat kemampuanku.';
  }

  function terapkan() {
    ui.app.classList.toggle('v1', set.versi === 1);
    ui.app.classList.toggle('v2', set.versi === 2);
    ui.versiNama.textContent = 'Nara ' + (set.versi === 2 ? '2.0' : '1.0');

    for (const b of ui.versiMenu.querySelectorAll('[data-versi]'))
      b.setAttribute('aria-checked', String(Number(b.dataset.versi) === set.versi));
    for (const b of ui.tingkat.querySelectorAll('[data-level]'))
      b.setAttribute('aria-checked', String(Number(b.dataset.level) === set.level));

    ui.enterMode.textContent = set.enter === 'baris'
      ? '↵ Enter = baris baru · kirim pakai tombol panah'
      : '↵ Enter = kirim · Shift+Enter = baris baru';
    ui.input.setAttribute('enterkeyhint', set.enter === 'baris' ? 'enter' : 'send');

    isiSaran();
    if (!ui.hero.hidden) ui.sub.textContent = teksSub();
    atur();
  }

  /* ═══════════════════════════════════════════════════════════
   * 6. KOLOM KETIK & PENGIRIMAN
   * ═══════════════════════════════════════════════════════════ */

  function ukur() {
    ui.input.style.height = 'auto';
    ui.input.style.height = Math.min(ui.input.scrollHeight, 168) + 'px';
    atur();
  }

  function atur() {
    ui.kirimBtn.disabled = !ui.input.value.trim() || sibuk || berpikir;
  }

  function proses() {
    const teks = ui.input.value.trim();
    if (!teks || sibuk || berpikir) return;
    ui.input.value = '';
    ui.input.style.height = 'auto';
    atur();
    kirim(teks);
  }

  ui.form.addEventListener('submit', e => { e.preventDefault(); proses(); });
  ui.input.addEventListener('input', ukur);
  ui.input.addEventListener('keydown', e => {
    // 229: papan ketik Jepang/Mandarin sedang menyusun huruf (IME komposisi)
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    const kirimLangsung = set.enter === 'kirim' && !e.shiftKey && !e.altKey;
    if (e.ctrlKey || e.metaKey || kirimLangsung) { e.preventDefault(); proses(); }
    // Selain itu Enter dibiarkan membuat baris baru.
  });
  ui.enterMode.addEventListener('click', () => {
    set.enter = set.enter === 'baris' ? 'kirim' : 'baris';
    simpanSet(); terapkan(); ui.input.focus();
  });

  /* ═══════════════════════════════════════════════════════════
   * 7. VERSI & TINGKAT BERPIKIR
   * ═══════════════════════════════════════════════════════════ */

  const bukaVersi = buka => {
    ui.versiMenu.hidden = !buka;
    ui.versiBtn.setAttribute('aria-expanded', String(buka));
  };

  ui.versiBtn.addEventListener('click', e => {
    e.stopPropagation();
    bukaVersi(ui.versiMenu.hidden);
  });

  ui.versiMenu.addEventListener('click', e => {
    const b = e.target.closest('[data-versi]');
    if (!b) return;
    set.versi = Number(b.dataset.versi) === 1 ? 1 : 2;
    simpanSet(); terapkan(); bukaVersi(false); ui.input.focus();
  });

  document.addEventListener('click', e => {
    if (!ui.versiMenu.hidden && !e.target.closest('.versi')) bukaVersi(false);
  });

  ui.tingkat.addEventListener('click', e => {
    const b = e.target.closest('[data-level]');
    if (!b) return;
    set.level = Number(b.dataset.level);
    simpanSet(); terapkan();
  });

  ui.tingkat.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    set.level = Math.max(0, Math.min(2, set.level + (e.key === 'ArrowRight' ? 1 : -1)));
    simpanSet(); terapkan();
    const aktif = ui.tingkat.querySelector('[data-level="' + set.level + '"]');
    if (aktif) aktif.focus();
  });

  /* ═══════════════════════════════════════════════════════════
   * 8. MUAT CHAT & ANIMASI BERPIKIR
   * ═══════════════════════════════════════════════════════════ */

  /** Tampilkan chat aktif: pesan, konteks topik, dan berkas yang pernah dibaca. */
  function muatChat() {
    giliran++;
    berpikir = false;
    const id = Riwayat.aktif();
    const pesan = Riwayat.pesan(id);
    const f = Riwayat.fokus(id);

    ui.msg.textContent = '';
    Berkas.impor(Riwayat.berkas(id));
    if (f && f.pertanyaan) Dialog.setFokus(f.pertanyaan, f.jawaban, f.sumber);
    else Dialog.hapusFokus();

    ui.hero.hidden = pesan.length > 0;
    if (!pesan.length) {
      ui.sapaan.textContent = Sapaan.kata();
      ui.sub.textContent = teksSub();
    }

    pesan.forEach(p =>
      say(p.r === 'user' ? 'user' : 'bot', p.t, p.via, p.jejak, false, p.x || null));
    gulir();
    atur();
  }

  /**
   * Animasi berpikir: langkah muncul satu per satu, lalu jawaban tampil.
   * Kalau `jejak` kosong, langsung lompat ke jawaban tanpa animasi.
   *
   * @param {{jejak: string[]}} r
   * @param {number} level - 0/1/2 (indeks ke NAMA_TINGKAT)
   * @param {string} id - id chat saat kirim
   * @param {number} g - giliran saat kirim
   * @param {function} tampilkan - callback untuk menampilkan jawaban final
   */
  function berpikirLangsung(r, level, id, g, tampilkan) {
    const langkah = r.jejak || [];

    // Tidak ada langkah: lompat langsung ke jawaban.
    if (!langkah.length) {
      if (g === giliran) { berpikir = false; atur(); }
      if (id === Riwayat.aktif() && g === giliran) tampilkan();
      return;
    }

    const wrap = el('div', 'msg bot');
    const kotak = el('div', 'bp');
    kotak.setAttribute('role', 'status');

    const kepala = el('div', 'bp-kepala');
    const waktu = el('span', 'bp-waktu', '0,0 dtk');
    const lewati = el('button', 'bp-lewati', 'Lewati');
    lewati.type = 'button';
    kepala.append(
      el('span', 'denyut'),
      el('span', null, 'Berpikir · ' + NAMA_TINGKAT[level]),
      waktu, lewati
    );
    const ol = el('ol', 'bp-langkah');
    kotak.append(kepala, ol);
    wrap.appendChild(kotak);
    ui.msg.appendChild(wrap);
    gulir();

    const jeda = Math.max(150, Math.min(level === 2 ? 480 : 380, 5000 / langkah.length));
    const t0 = Date.now();
    let i = 0, timer = null, selesai = false;
    const usang = () => g !== giliran || id !== Riwayat.aktif();

    const tick = setInterval(() => {
      waktu.textContent = ((Date.now() - t0) / 1000).toFixed(1).replace('.', ',') + ' dtk';
      if (usang()) akhir();
    }, 100);

    function akhir() {
      if (selesai) return;
      selesai = true;
      clearTimeout(timer); clearInterval(tick);
      wrap.remove();
      if (!usang()) tampilkan();
      if (g === giliran) { berpikir = false; atur(); }
    }

    lewati.addEventListener('click', akhir);

    const maju = () => {
      if (selesai) return;
      if (usang()) return akhir();
      if (i < langkah.length) {
        ol.appendChild(el('li', null, langkah[i++]));
        gulir();
        timer = setTimeout(maju, jeda);
      } else {
        timer = setTimeout(akhir, 320);
      }
    };
    maju();
  }

  /* ═══════════════════════════════════════════════════════════
   * 9. KIRIM PESAN
   * ═══════════════════════════════════════════════════════════ */

  /** Satu putaran penuh: pesan masuk, Nara berpikir, jawaban tampil & disimpan. */
  function kirim(teks) {
    const id = Riwayat.aktif();
    const g = ++giliran;
    const v2 = set.versi === 2;
    const level = set.level;

    ui.hero.hidden = true;
    say('user', teks);

    let r, dariBerkas = false;
    try {
      r = Berkas.jawab(teks);
      dariBerkas = !!r;
      if (!r) r = v2 ? Nalar.pikir(teks, level) : Brain.berpikir(teks);
      if (!r || !r.jawab) throw new Error('modul jawaban tidak mengembalikan hasil');
    } catch (e) {
      r = {
        jawab: 'Maaf, ada yang error waktu aku menghitung itu 🌷 Coba tanya dengan kata lain ya.',
        via: 'error',
        jejak: ['Kesalahan: ' + e.message]
      };
    }

    const jejak = r.jejak || [];
    const ekstra = v2
      ? { v: '2.0', l: dariBerkas ? -1 : level, y: typeof r.yakin === 'number' ? r.yakin : null }
      : null;

    Riwayat.tambah('bot', r.jawab, r.via, jejak, ekstra);
    Riwayat.simpanFokus(Dialog.getFokus());
    berpikir = true;
    atur();

    const tampilkan = () => {
      say('bot', r.jawab, r.via, jejak, false, ekstra);
      tampilStat();
    };

    // Nara 2.0 dengan level > 0 (bukan dari berkas): animasi "Cara berpikir" bertahap.
    if (v2 && !dariBerkas && level > 0) {
      berpikirLangsung({ jejak }, level, id, g, tampilkan);
      return;
    }

    // Nara 1.0 / Tanpa usaha / jawaban dari berkas: tiga titik sebentar saja.
    const tunggu = el('div', 'thinking');
    tunggu.setAttribute('role', 'status');
    tunggu.setAttribute('aria-label', 'Sedang berpikir');
    tunggu.append(el('span'), el('span'), el('span'));
    ui.msg.appendChild(tunggu);
    gulir();

    const lama = v2 ? 140 : 350 + Math.min(900, jejak.length * 80);
    setTimeout(() => {
      tunggu.remove();
      if (g === giliran) { berpikir = false; atur(); }
      if (id === Riwayat.aktif() && g === giliran) tampilkan();
    }, lama);
  }

  /* ═══════════════════════════════════════════════════════════
   * 10. LAMPIRAN BERKAS
   * ═══════════════════════════════════════════════════════════ */

  // Panaskan mesin pembaca foto begitu tombol + diketuk, selagi pengguna memilih file.
  const lampir = document.querySelector('.lampir');
  if (lampir) lampir.addEventListener('click', () => {
    try { Berkas.panaskan(); } catch (e) { /* abaikan */ }
  });

  ui.file.addEventListener('change', async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length || sibuk) return;
    sibuk = true;
    atur();
    ui.hero.hidden = true;
    say('user', '📎 ' + files.map(f => f.name).join(', '));

    const status = say('bot', 'Sedang membuka file…', null, null, false).firstChild;
    let hasil;
    try {
      hasil = await Berkas.muat(files, t => { status.textContent = t; });
    } catch (err) {
      hasil = 'Maaf, gagal membaca file: ' + err.message + ' 🌷';
    }
    status.textContent = hasil;
    catat('bot', hasil, 'berkas', []);
    sibuk = false;
    atur();
    gulir();
  });

  // Hasil baca foto/dokumen ikut tersimpan di chat, termasuk setelah dikoreksi.
  Berkas.onUbah = () => {
    if (!Riwayat.simpanBerkas(Berkas.ekspor()) && !peringatan) {
      peringatan = true;
      say('bot',
        'Hasil baca berkas terlalu besar untuk disimpan di perangkat, jadi akan hilang kalau chat ditutup 🌷',
        null, null, false);
    }
  };

  /* ═══════════════════════════════════════════════════════════
   * 11. PANEL RIWAYAT
   * ═══════════════════════════════════════════════════════════ */

  const tutupPanel = () => { ui.panel.hidden = true; ui.menu.focus(); };

  function bukaPanel() {
    bukaVersi(false);
    tampilDaftar();
    ui.panel.hidden = false;
    ui.baru.focus();
  }

  const waktu = t => new Date(t).toLocaleString('id-ID', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
  });

  function tampilDaftar() {
    ui.daftar.textContent = '';
    const ds = Riwayat.daftar().filter(c => c.jumlah || c.aktif);
    if (!ds.length) ui.daftar.appendChild(el('li', 'kosong', 'Belum ada riwayat.'));

    for (const c of ds) {
      const li = el('li', c.aktif ? 'aktif' : '');
      const pilih = el('button', 'item');
      pilih.type = 'button';
      pilih.append(
        el('span', 'judul', c.judul),
        el('span', 'waktu', waktu(c.diubah) + ' · ' + c.jumlah + ' pesan')
      );
      pilih.addEventListener('click', () => {
        if (sibuk) return;
        Riwayat.pilih(c.id);
        muatChat();
        ui.panel.hidden = true;
      });

      const buang = el('button', 'buang', '✕');
      buang.type = 'button';
      buang.setAttribute('aria-label', 'Hapus chat ' + c.judul);
      konfirmasi(buang, '✕', 'Hapus?', () => {
        if (sibuk) return;
        Riwayat.hapus(c.id);
        muatChat();
        tampilDaftar();
      });

      li.append(pilih, buang);
      ui.daftar.appendChild(li);
    }
  }

  /**
   * Tombol dua ketukan: ketukan pertama minta konfirmasi, kedua menjalankan aksi.
   * Timer 3 detik mengembalikan label semula kalau tidak dikonfirmasi.
   */
  function konfirmasi(tombol, awal, tanya, aksi) {
    let t;
    tombol.addEventListener('click', () => {
      if (tombol.classList.contains('yakin')) {
        clearTimeout(t);
        // Reset state SEBELUM aksi supaya kalau aksi batal (mis. sibuk),
        // tombol tidak nyangkut di label "Hapus?".
        tombol.classList.remove('yakin');
        tombol.textContent = awal;
        aksi();
        return;
      }
      tombol.classList.add('yakin');
      tombol.textContent = tanya;
      t = setTimeout(() => {
        tombol.classList.remove('yakin');
        tombol.textContent = awal;
      }, 3000);
    });
  }

  function chatBaru() {
    if (sibuk) return;
    if (Riwayat.pesan().length) { Riwayat.baru(); muatChat(); }
    ui.panel.hidden = true;
    ui.input.focus();
  }

  /* ═══════════════════════════════════════════════════════════
   * 12. EVENT HANDLER UMUM
   * ═══════════════════════════════════════════════════════════ */

  ui.menu.addEventListener('click', bukaPanel);
  ui.tutup.addEventListener('click', tutupPanel);
  ui.tirai.addEventListener('click', tutupPanel);
  ui.baru.addEventListener('click', chatBaru);
  ui.baruTop.addEventListener('click', chatBaru);

  konfirmasi(ui.hapusSemua, 'Hapus semua riwayat', 'Yakin? Ketuk lagi', () => {
    if (sibuk) return;
    Riwayat.hapusSemua();
    Berkas.bersihkanCache();
    muatChat();
    tampilDaftar();
  });

  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!ui.versiMenu.hidden) { bukaVersi(false); ui.versiBtn.focus(); }
    else if (!ui.panel.hidden) tutupPanel();
  });

  /* ═══════════════════════════════════════════════════════════
   * 13. INISIALISASI
   * ═══════════════════════════════════════════════════════════ */

  Pengetahuan.init();
  terapkan();
  muatChat();
  tampilStat();
})();
