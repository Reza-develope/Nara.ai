/* PEMAHAMAN (Nara 2.7) — pembaca maksud instruksi, tujuan, objek, batasan, urutan, kriteria.
 *
 * Modul ini bersifat lokal dan berbasis aturan. Ia membuat peta tugas yang bisa diperiksa,
 * bukan mengklaim memiliki pemahaman generatif seperti model bahasa besar.
 *
 * API publik: parse, queryInti, ringkas, responsMeta, responsInstruksi,
 *             simpanPreferensi, semuaPreferensi, hapusPreferensi,
 *             simpanInstruksi, instruksiTerakhir, hapusInstruksi, reset
 */
const Pemahaman = (() => {
  'use strict';

  /* ═══════════════════════════════════════════════════════════
   * 0. STORAGE (opsional; localStorage bisa tidak tersedia)
   * ═══════════════════════════════════════════════════════════ */

  const KEY = 'nara-pemahaman-v1';

  /** Baca state dari localStorage dengan validasi dasar. */
  const safeRead = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!v || typeof v !== 'object') return { preferensi: {}, terakhir: null };
      const preferensi = (v.preferensi && typeof v.preferensi === 'object') ? v.preferensi : {};
      // Validasi terakhir: harus punya 'aksi' agar tidak bikin ringkas/merge crash
      const terakhir = (v.terakhir && typeof v.terakhir === 'object' && v.terakhir.aksi)
        ? v.terakhir : null;
      return { preferensi, terakhir };
    } catch (e) {
      return { preferensi: {}, terakhir: null };
    }
  };

  const state = safeRead();

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { /* penyimpanan lokal opsional */ }
  };

  /** Kosongkan semua state (preferensi & instruksi terakhir). */
  function reset() {
    state.preferensi = {};
    state.terakhir = null;
    save();
  }

  /* ═══════════════════════════════════════════════════════════
   * 1. HELPER TEKS
   * ═══════════════════════════════════════════════════════════ */

  /** Rapatkan spasi & trim. */
  const rapi = s => String(s || '').replace(/\s+/g, ' ').trim();

  /** Deduplikasi array sambil membuang nilai falsy. */
  const uniq = a => [...new Set(a.filter(Boolean))];

  /** Potong teks sampai batas wajar untuk display ringkas. */
  const batasi = s => rapi(s).replace(/[.,;:!?]+$/g, '').slice(0, 160);

  /**
   * Posisi tanda baca terakhir sebelum `posisi` (termasuk newline, koma, titik).
   * Dipakai untuk menentukan batas "klausa" sebelum sebuah kata kerja,
   * supaya negasi atau konteks tidak bocor lintas klausa.
   */
  function _posisiBatasKalimat(teks, posisi) {
    return Math.max(
      teks.lastIndexOf('.', posisi - 1),
      teks.lastIndexOf('!', posisi - 1),
      teks.lastIndexOf('?', posisi - 1),
      teks.lastIndexOf(';', posisi - 1),
      teks.lastIndexOf(',', posisi - 1),
      teks.lastIndexOf('\n', posisi - 1)
    );
  }

  /* ═══════════════════════════════════════════════════════════
   * 2. KATA KERJA PERINTAH (AKSI)
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Daftar kata kerja perintah yang dikenali.
   * `id` dipakai di spec.aksi; `label` ditampilkan di ringkasan;
   * `pola` adalah regex alternatif (tanpa \b, dipasang saat kompilasi).
   */
  const AKSI = [
    { id: 'buat', label: 'membuat atau menyusun', pola: '(?:buat(?:kan)?|membuat(?:kan)?|bikin(?:in)?|susun(?:kan)?|menyusun|rancang(?:kan)?|merancang|desain(?:kan)?|mendesain|kembangkan|mengembangkan|perluas|memperluas|tulis(?:kan)?|menulis|siap(?:kan)?|menyiapkan|hasilkan|menghasilkan|kerjakan|mengerjakan|selesaikan|menyelesaikan|generate|create|draft|作成して)' },
    { id: 'beri', label: 'memberikan, menambahkan, atau menyertakan', pola: '(?:beri(?:kan)?|berikanlah|memberi|memberikan|tambahkan|menambahkan|menambah|cantumkan|mencantumkan|sertakan|menyertakan|masukkan|memasukkan|lengkapi|melengkapi|sebutkan|menyebutkan|lampirkan)' },
    { id: 'ubah', label: 'mengubah, membersihkan, atau memperbaiki', pola: '(?:ubah|mengubah|diubah|perbaiki|memperbaiki|diperbaiki|revisi|merevisi|edit|mengedit|rapikan|rapihkan|format(?:kan)?|konversi|mengonversi|transform|rewrite|bersihkan|membersihkan|dibersihkan|implementasikan|mengimplementasikan|terapkan|menerapkan|diterapkan|optimalkan|mengoptimalkan|integrasikan|mengintegrasikan|jalankan|menjalankan|pasang|memasang)' },
    { id: 'ringkas', label: 'meringkas atau mengekstrak', pola: '(?:ringkas(?:kan)?|meringkas|rangkum|merangkum|resume|summarize|ekstrak|mengekstrak|ambil(?:kan)?\\s+(?:poin|inti|data))' },
    { id: 'terjemah', label: 'menerjemahkan', pola: '(?:terjemah(?:kan)?|menerjemahkan|diterjemahkan|terjemahan|translate|翻訳して)' },
    { id: 'analisis', label: 'menganalisis atau mengevaluasi', pola: '(?:analisis|menganalisis|analisa|evaluasi|mengevaluasi|audit|mengaudit|telaah|menelaah|kaji|mengkaji|bedah|membedah|periksa|memeriksa|cek|mengecek|uji|menguji|tes|review|reviewing|debug|debugging|telusuri|menelusuri|diagnosis|diagnosa|mendiagnosis|diagnosis(?:kan)?|klasifikasikan|mengklasifikasikan|kelompokkan|simpulkan|menyimpulkan|menilai|kritik|mengkritik|investigasi|menginvestigasi)' },
    { id: 'identifikasi', label: 'mengidentifikasi atau memisahkan unsur', pola: '(?:identifikasi|mengidentifikasi|pisahkan|memisahkan|bedakan|membedakan|petakan|memetakan|tandai|menandai)' },
    { id: 'banding', label: 'membandingkan', pola: '(?:banding(?:kan)?|membandingkan|perbandingan|komparasi|compare|versus|vs\\.?|比較して)' },
    { id: 'cari', label: 'mencari, membaca, atau mengumpulkan informasi', pola: '(?:cari(?:kan)?|mencari|carilah|telusuri|menelusuri|temukan|menemukan|kumpulkan|mengumpulkan|baca(?:lah)?|membaca|search|research|riset)' },
    { id: 'pilih', label: 'memilih atau merekomendasikan', pola: '(?:pilih|memilih|pilihkan|tentukan|menentukan|rekomendasikan|merekomendasikan|sarankan|menyarankan|usulkan|mengusulkan)' },
    { id: 'ajar', label: 'mempelajari, mengajarkan, atau melatih', pola: '(?:ajar(?:i|kan)?|ajari|mengajari|mengajarkan|pahami|memahami|mengerti|pelajari|mempelajari|latih|melatih|bimbing|membimbing|coaching|mentor|mentori|teach|train)' },
    { id: 'jelas', label: 'menjelaskan', pola: '(?:jelaskan|menjelaskan|terangkan|menerangkan|uraikan|menguraikan|paparkan|memaparkan|explain|説明して)' }
  ];

  /* ═══════════════════════════════════════════════════════════
   * 3. FORMAT KELUARAN YANG DIKENALI
   * ═══════════════════════════════════════════════════════════ */

  const FORMAT = Object.freeze([
    ['tabel', /\b(tabel|table|tabular|dalam bentuk tabel|format tabel)\b/i],
    ['daftar berpoin', /\b(bullet|poin|point|daftar|list)\b/i],
    ['langkah bernomor', /\b(langkah bernomor|urutan bernomor|step by step|langkah demi langkah)\b/i],
    ['JSON', /\bjson\b/i],
    ['kode', /\b(kode|code|script|program)\b/i],
    ['laporan', /\b(laporan|report)\b/i],
    ['rencana', /\b(rencana|jadwal|roadmap|timeline)\b/i],
    ['ringkasan', /\b(ringkasan|resume|summary)\b/i],
    ['diagram', /\b(diagram|bagan|flowchart)\b/i],
    ['perbandingan', /\b(matriks perbandingan|tabel perbandingan)\b/i],
    ['FAQ', /\b(faq|tanya jawab)\b/i]
  ]);

  /* ═══════════════════════════════════════════════════════════
   * 4. PREFERENSI KERJA (diingat lintas percakapan)
   * ═══════════════════════════════════════════════════════════ */

  const PASANGAN_PREFERENSI = [
    { id: 'klarifikasi', re: /\b(jangan langsung jawab|tanyakan dulu|tanya dulu|klarifikasi dulu|kalau.*ambigu|jika.*ambigu|jangan.*asumsi.*tanpa.*tanya)\b/i,
      label: 'minta klarifikasi ketika ambiguitas dapat mengubah hasil' },
    { id: 'tanpa_tebakan', re: /\b(jangan mengarang|jangan menebak|tidak boleh menebak|tanpa asumsi|sebutkan kalau tidak tahu|akui kalau tidak tahu|jangan.*halusinasi)\b/i,
      label: 'tidak mengarang; tandai informasi yang belum diketahui' },
    { id: 'verifikasi', re: /\b(verifikasi|cek ulang|uji ulang|periksa sumber|pastikan akurat|validasi hasil|periksa kembali)\b/i,
      label: 'memeriksa ulang fakta, sumber, dan konsistensi' },
    { id: 'kualitas', re: /\b(fokus kualitas|utamakan kualitas|kualitas.*(?:bukan|daripada|lebih penting).*kecepatan|jangan mengutamakan kecepatan|jangan prioritaskan kecepatan|teliti.*bukan.*cepat|akurasi.*lebih penting)\b/i,
      label: 'mengutamakan ketelitian dan kualitas daripada kecepatan' },
    { id: 'rinci', re: /\b(jelaskan secara rinci|lebih mendalam|secara mendalam|jangan terlalu singkat|bahas sampai akar|kupas tuntas)\b/i,
      label: 'memberi pembahasan mendalam ketika sesuai' },
    { id: 'tanpa_emoji', re: /\b(tanpa emoji|jangan (?:gunakan|pakai|sertakan|menyertakan|menggunakan|memakai) emoji|tidak (?:usah|perlu) emoji)\b/i,
      label: 'tidak menggunakan emoji dalam jawaban' },
    { id: 'formal', re: /\b(?:bahasa(?:\s+[a-z]+){0,3}\s+(?:yang\s+)?formal|(?:jawab(?:lah)?|gunakan|pakai|tulis(?:lah)?)\b[^.!?;]{0,35}\bformal)\b/i,
      label: 'menggunakan bahasa formal dan profesional' }
  ];

/* ═══════════════════════════════════════════════════════════
 * 5. NEGASI — apakah aksi di posisi tertentu dinegasikan?
 * ═══════════════════════════════════════════════════════════ */

/**
 * Cek apakah kata kerja di `posisi` berada dalam lingkup negasi
 * ("jangan ...", "tanpa ...", "hindari ...", "tidak boleh ...").
 *
 * Aturan:
 *  - Klausa = potongan antara tanda baca terakhir sebelum `posisi` dan `posisi`.
 *  - Kontras ("tetapi", "tapi", "namun", ...) membatalkan negasi dari klausa sebelumnya.
 *  - "jangan lupa" adalah idiom pemberi perintah positif — bukan negasi, kecuali
 *    masih ada negasi lain setelahnya.
 *  - "tidak hanya", "bukan hanya", "jangan hanya" juga bukan negasi.
 */
function negasiAksi(teks, posisi) {
  const batas = _posisiBatasKalimat(teks, posisi);
  const sebelum = teks.slice(batas + 1, posisi);

  // Kontras memulai klausa baru; negasi sebelumnya gugur.
  if (/\b(?:tetapi|tapi|namun|melainkan|sebaliknya|justru)\b[\s\S]*$/i.test(sebelum)) return false;

  // "jangan lupa" = perintah positif, kecuali ada negasi lain sesudahnya.
  const setelahJanganLupa = sebelum.match(/\bjangan\s+lupa\b([\s\S]*)$/i);
  if (setelahJanganLupa && !/\b(?:jangan|tidak|tanpa|hindari|bukan)\b/i.test(setelahJanganLupa[1])) return false;

  // Pola negasi umum (dengan lookahead agar "hanya"/"cuma" tidak dianggap negasi).
  return /\b(?:jangan(?!\s+hanya)(?!\s+lupa)|hindari|tanpa|tidak\s+(?!hanya)(?!cuma)(?!sekadar)|bukan(?!\s+(?:hanya|cuma|sekadar))|tak\s+perlu|tidak\s+perlu|tidak\s+usah|tidak\s+boleh)\b[\s\S]*$/i.test(sebelum);
}

/* ═══════════════════════════════════════════════════════════
 * 6. AMBIL AKSI — deteksi kata kerja perintah yang aktif
 * ═══════════════════════════════════════════════════════════ */

/**
 * Cari semua aksi aktif dalam teks, dengan penyaringan false-positive:
 *  - Negasi → bukan aksi.
 *  - Frasa verbal yang menjadi nama konsep dalam pertanyaan perbandingan → bukan aksi.
 *  - Kata benda seperti "analisis", "evaluasi" yang jadi objek dari kata kerja lain
 *    ("buat analisis ...") → bukan aksi lanjutan.
 */
function ambilAksi(teks) {
  const found = [];
  const penandaPerbandingan = teks.search(/\b(?:perbedaan|beda|bedanya)\b/i);
  let akhirPerbandingan = teks.length;
  if (penandaPerbandingan >= 0) {
    const sisaPerbandingan = teks.slice(penandaPerbandingan);
    const pemisah = /[.!?;,]|\b(?:lalu|kemudian|setelah\s+itu|selanjutnya|berikutnya)\b/i.exec(sisaPerbandingan);
    if (pemisah) akhirPerbandingan = penandaPerbandingan + pemisah.index;
  }

  for (const x of AKSI) {
    const re = new RegExp('\\b' + x.pola + '\\b', 'gi');
    for (const m of teks.matchAll(re)) {
      if (negasiAksi(teks, m.index)) continue;

      const kata = m[0].toLowerCase();
      const sebelum = teks.slice(Math.max(0, m.index - 60), m.index);
      const sejakBatas = teks.slice(_posisiBatasKalimat(teks, m.index) + 1, m.index);
      const sesudah = teks.slice(m.index + m[0].length);

      // Dalam pertanyaan perbandingan, kata setelah penanda "perbedaan" bisa berupa
      // nama tindakan ("perbedaan antara mengajar dan melatih") — bukan perintah.
      if (penandaPerbandingan >= 0 && m.index > penandaPerbandingan && m.index < akhirPerbandingan) continue;

      // "beri contoh" — "beri" sebelum "contoh/analogi/dll." biasanya objek deskripsi, bukan perintah.
      if (/^(?:beri|berikan|memberi|memberikan|berikanlah|sertakan|cantumkan|sebutkan|menyebutkan)$/i.test(kata)
          && /^\s+(?:(?:sebuah|satu|contoh|analogi|ilustrasi|penjelasan|rincian)\b)/i.test(sesudah)) continue;

      // Konsep yang dibandingkan: "perbedaan antara memberi hak akses dan mencabut".
      if (x.id === 'beri' && /\b(?:apa\s+)?(?:beda|bedanya|perbedaan)\b/i.test(teks)
          && /\b(?:dan|dengan|versus|vs\.?)\s*$/i.test(sejakBatas)
          && /^\s+(?:hak\s+akses|izin|otorisasi|perlindungan|dukungan|bantuan|informasi|layanan|umpan\s+balik|nilai|sinyal)\b/i.test(sesudah)) continue;

      // "buat analisis", "jelaskan pengertian", "evaluasi tiap minggu"
      // — kata benda atau keterangan waktu yang bukan aksi terpisah.
      const kataBendaAksi = /^(?:analisis|analisa|evaluasi|audit|telaah|perbandingan|komparasi|terjemahan|diagnosis|diagnosa)$/i.test(kata);
      const pengantarKonsep = /\b(?:apa\s+itu|apa\s+arti|arti|pengertian|definisi|jelaskan|jelasin|terangkan|uraikan|konsep|teori|tentang|mengenai|perbedaan|beda)\s*$/i.test(sebelum);
      const dibuatSebagaiObjek = /(?:buat(?:kan)?|susun(?:kan)?|siap(?:kan)?|hasilkan|sediakan|tulis(?:kan)?|sajikan)\s+(?:(?:sebuah|suatu)\s+)?$/i.test(sebelum);
      if (kataBendaAksi && pengantarKonsep) continue;
      if (kataBendaAksi && dibuatSebagaiObjek) continue;

      // "analisis adalah ..." (kopula) — kata benda, bukan aksi.
      const akhirKalimat = teks.slice(m.index, Math.min(...[teks.indexOf('.', m.index), teks.indexOf('!', m.index), teks.indexOf('?', m.index)].filter(x => x >= 0), teks.length));
      const menjadiNomina = /\b(?:merupakan|adalah|ialah|termasuk|mencakup|yaitu)\b/i.test(akhirKalimat);
      if (kataBendaAksi && (/^(?:\s*[,;:]?\s*(?:dan|atau)\s+|\s+(?:merupakan|adalah|ialah|termasuk|mencakup|yaitu)\b)/i.test(sesudah) || menjadiNomina)) continue;

      if (kataBendaAksi && /\b(?:perbedaan|beda|bandingkan|membandingkan|versus|vs\.?)\b/i.test(sejakBatas)) continue;

      // "evaluasi setiap minggu" = jadwal, bukan perintah.
      if (/^evaluasi$/i.test(kata) && /^\s+(?:(?:setiap|tiap)\s+minggu|mingguan)\b/i.test(sesudah)) continue;

      found.push({ id: x.id, label: x.label, kata: m[0], posisi: m.index });
    }
  }

  found.sort((a, b) => a.posisi - b.posisi);
  // Deduplikasi aksi berdekatan (mis. "buat" dan "membuat" yang saling menimpa)
  return found.filter((x, i) => !found.slice(0, i).some(y => y.id === x.id && Math.abs(y.posisi - x.posisi) < 3));
}

/* ═══════════════════════════════════════════════════════════
 * 7. PREFERENSI & URUTAN
 * ═══════════════════════════════════════════════════════════ */

function preferensi(teks) {
  return PASANGAN_PREFERENSI.filter(p => p.re.test(teks));
}

function ekstrakUrutan(teks) {
  const out = [];
  const pola = [
    [/\b(pertama|mula-mula|awalnya|tahap awal)\b/i, 'langkah awal'],
    [/\b(sebelum|terlebih dahulu|prior to)\b/i, 'langkah prasyarat dilakukan lebih dahulu'],
    [/\b(setelah|sesudah|kemudian|lalu|berikutnya|selanjutnya)\b/i, 'ada langkah lanjutan yang mengikuti langkah sebelumnya'],
    [/\b(terakhir|pada akhirnya|sebagai penutup)\b/i, 'langkah penutup'],
    [/\b(jika|apabila|kalau|bila|ketika)\b/i, 'memuat kondisi pemicu'],
    [/\b(kecuali|selama tidak|asalkan|hanya jika)\b/i, 'memuat pengecualian atau syarat']
  ];
  for (const [re, label] of pola) if (re.test(teks)) out.push(label);
  return uniq(out);
}

/* ═══════════════════════════════════════════════════════════
 * 8. BATASAN — angka, durasi, audiens, gaya, dst.
 * ═══════════════════════════════════════════════════════════ */

function ekstrakBatasan(teks) {
  const out = [];
  let m;

  // Jumlah & batas atas/bawah
  if ((m = teks.match(/\b(\d{1,4})\s*(poin|point|butir|paragraf|kalimat|contoh|bab|bagian|slide|halaman|kata|langkah|soal|pertanyaan|sumber|topik|materi|konsep|istilah|item|entri|rekomendasi|alternatif|strategi|indikator|alasan|penelitian|studi|artikel|referensi)\b/i)))
    out.push('jumlah: ' + m[1] + ' ' + m[2]);
  if ((m = teks.match(/\b(?:maksimal|maksimum|paling banyak|tidak lebih dari|hingga)\s*(\d{1,6})\s*(kata|karakter|baris|menit|jam|hari|minggu|bulan|tahun|poin|slide|halaman|topik|materi|konsep|istilah)\b/i)))
    out.push('batas atas: ' + m[1] + ' ' + m[2]);
  if ((m = teks.match(/\b(?:minimal|minimum|setidaknya|paling sedikit|sekurang-kurangnya)\s*(\d{1,6})\s*(kata|karakter|baris|contoh|sumber|hari|minggu|bulan|poin|halaman|topik|materi|konsep|istilah)\b/i)))
    out.push('batas bawah: ' + m[1] + ' ' + m[2]);

  // Durasi, tenggat, alokasi, frekuensi
  if ((m = teks.match(/\bselama\s+(\d{1,4})\s*(hari|minggu|bulan|tahun)\b/i)))
    out.push('durasi: ' + m[1] + ' ' + m[2]);
  if ((m = teks.match(/\bdalam\s+(\d{1,4})\s*(hari|minggu|bulan|tahun)\b/i)))
    out.push('tenggat atau rentang waktu: ' + m[1] + ' ' + m[2]);
  if ((m = teks.match(/\b(?:ubah|ganti|jadikan)\s+durasi\s+(?:menjadi|ke|selama)?\s*(\d{1,4})\s*(hari|minggu|bulan|tahun)\b/i))
      || (m = teks.match(/\bdurasi\s+(?:menjadi|adalah|:)?\s*(\d{1,4})\s*(hari|minggu|bulan|tahun)\b/i)))
    out.push('durasi: ' + m[1] + ' ' + m[2]);
  if ((m = teks.match(/\b(\d{1,4})\s*(menit|jam)\s*(?:per|setiap)\s*hari\b/i))
      || (m = teks.match(/\b(?:ubah|ganti)\s+(?:alokasi|waktu belajar)\s+(?:menjadi|ke)\s*(\d{1,4})\s*(menit|jam)\s*(?:per|setiap)\s*hari\b/i)))
    out.push('alokasi harian: ' + m[1] + ' ' + m[2] + ' per hari');
  if ((m = teks.match(/\b(\d{1,3})\s*hari\s*(?:(?:per|setiap)\s*)?(?:seminggu|minggu)\b/i)))
    out.push('frekuensi: ' + m[1] + ' hari per minggu');
  if ((m = teks.match(/\b(\d{1,3})\s*kali\s*(?:(?:per|setiap)\s*)?(?:seminggu|minggu)\b/i)))
    out.push('frekuensi: ' + m[1] + ' kali per minggu');

  // Audiens
  if ((m = teks.match(/\b(untuk|ditujukan kepada|bagi)\s+(anak\s+sma|siswa(?:\s+sma|\s+smk)?|sma|smk|pemula|anak-anak|remaja|mahasiswa|ahli|profesional|orang awam|pembaca umum|guru|pelajar|tim kerja|manajer)\b/i)))
    out.push('audiens: ' + m[2]);

  // Tingkat bahasa, gaya, kedalaman
  if (/\b(sederhana|mudah dipahami|bahasa awam|untuk pemula|tidak teknis)\b/i.test(teks))
    out.push('tingkat bahasa: sederhana dan mudah dipahami');
  if (/\b(mendalam|komprehensif|menyeluruh|detail|rinci|lengkap|sampai akar)\b/i.test(teks))
    out.push('kedalaman: mendalam atau menyeluruh');
  if (/\b(singkat|ringkas|padat|langsung ke inti)\b/i.test(teks))
    out.push('kedalaman: ringkas dan langsung ke inti');
  if (/\b(kasual|santai|informal|sehari-hari)\b/i.test(teks))
    out.push('gaya bahasa: kasual');
  if (/\b(formal|profesional)\b/i.test(teks) && !/\b(jangan|tidak|hindari)\s+(?:terlalu\s+)?formal\b/i.test(teks))
    out.push('gaya bahasa: formal');
  if (/\b(jangan terlalu formal|tidak terlalu formal|hindari bahasa kaku)\b/i.test(teks))
    out.push('hindari gaya yang terlalu formal atau kaku');

  // Keharusan & larangan spesifik
  if (/\b(sertakan|cantumkan|masukkan|lengkapi dengan|wajib ada)\b/i.test(teks))
    out.push('wajib menyertakan unsur yang disebut setelah kata perintah tersebut');
  if (/\b(jangan hilangkan|jangan menghapus|pertahankan|jangan ubah)\b[^.!?]*(angka|nomor|tanggal|persentase|nilai|angka penting|nama|istilah)/i.test(teks))
    out.push('pertahankan angka, tanggal, nilai, nama, istilah, dan rincian faktual penting dari bahan sumber');
  if (/\b(pertahankan maksud|jangan ubah makna|makna tetap sama|jangan mengubah arti)\b/i.test(teks))
    out.push('pertahankan makna asli; ubah bentuk tanpa menggeser maksud');
  if (/\b(jangan pilih|jangan tentukan|tanpa memilih|tanpa menentukan)\b[^.!?]*(pemenang|yang terbaik|peringkat|juara)/i.test(teks))
    out.push('jangan menentukan pemenang atau peringkat tanpa kriteria yang dinyatakan');
  if (/\b(bedakan|pisahkan)\b[^.!?]*\bfakta\b[^.!?]*\basumsi\b[^.!?]*\b(opini|pendapat)\b/i.test(teks))
    out.push('pisahkan fakta, asumsi, dan opini sebagai kategori yang berbeda');

  // Struktur konten
  if (/\bevaluasi\s+(?:setiap|tiap)\s+minggu\b/i.test(teks) || /\b(?:evaluasi|penilaian|tinjauan)\s+mingguan\b/i.test(teks))
    out.push('jadwalkan evaluasi mingguan');
  if (/\b(terbaru|terkini|mutakhir|paling baru)\b/i.test(teks))
    out.push('utamakan informasi atau materi terbaru sesuai konteks');
  if (/\b(target|sasaran) harian\b/i.test(teks))
    out.push('cantumkan target harian');
  if (/\b(evaluasi|penilaian|tinjauan) mingguan\b/i.test(teks))
    out.push('cantumkan evaluasi mingguan');
  if (/\b(sumber|referensi|rujukan|kutipan|sitasi)\b/i.test(teks))
    out.push('perlu memperhatikan sumber atau referensi');
  if (/\b(berdasarkan|sesuai)\s+(dokumen|file|berkas|teks|data|materi|sumber|lampiran)\b/i.test(teks))
    out.push('berbasis pada bahan yang disebut; jangan menggantinya dengan asumsi umum');

  // Prioritas kualitas
  if (/\b(fokus kualitas|utamakan kualitas|kualitas.*(?:bukan|daripada|lebih penting).*kecepatan|jangan mengutamakan kecepatan|jangan prioritaskan kecepatan|akurasi.*lebih penting)\b/i.test(teks))
    out.push('prioritas: kualitas dan ketelitian lebih penting daripada kecepatan');

  // Sudut pandang (jika lebih dari satu sudut disebut)
  const sudut = ['ekonomi', 'psikologi', 'sosial', 'politik', 'budaya', 'hukum', 'teknologi', 'etika', 'lingkungan', 'sejarah', 'geografi', 'pendidikan'];
  const tampak = sudut.filter(x => new RegExp('\\b' + x + '\\b', 'i').test(teks));
  if (tampak.length > 1 && /\b(dari sisi|perspektif|sudut pandang|aspek)\b/i.test(teks))
    out.push('analisis dari perspektif: ' + tampak.join(', '));

  return uniq(out);
}

/* ═══════════════════════════════════════════════════════════
 * 9. FORMAT, BAHASA, TUJUAN
 * ═══════════════════════════════════════════════════════════ */

function ekstrakFormat(teks) {
  // Format yang secara eksplisit ditolak ("jangan pakai tabel") bukan bagian dari keluaran.
  return uniq(FORMAT.filter(([, re]) => {
    const m = re.exec(teks);
    return !!m && !negasiAksi(teks, m.index);
  }).map(([label]) => label));
}

function ekstrakBahasa(teks) {
  const m = teks.match(/\b(?:ke|dalam|gunakan|pakai|tulis(?:kan)? dalam)\s+(bahasa\s+)?(jepang|inggris|indonesia|mandarin|korea|arab|jerman|prancis|spanyol|romaji)\b/i);
  if (!m) return '';
  const nama = m[2].charAt(0).toUpperCase() + m[2].slice(1).toLowerCase();
  return (m[1] || 'bahasa ') + nama;
}

function ekstrakTujuan(teks) {
  const m = teks.match(/\b(?:agar|supaya|sehingga|dengan tujuan(?: agar)?|tujuannya(?: adalah)?)\s+([^.!?;]+)/i);
  return m ? batasi(m[1].split(/\b(?:tetapi|tapi|namun|melainkan|sebaliknya)\b/i)[0]) : '';
}

/* ═══════════════════════════════════════════════════════════
 * 10. CAKUPAN, LARANGAN, SUMBER, KRITERIA
 * ═══════════════════════════════════════════════════════════ */

function ekstrakCakupan(teks) {
  const out = [];
  const pola = [
    [/\b(?:batasi(?:lah)?|fokuskan|fokus hanya|fokus pada)\s+(?:(?:pada|ke)\b\s*)?([^.!?;]+)/i, 'batas topik: '],
    [/\b(?:prioritaskan|utamakan)\s+([^,;.!?]+)/i, 'prioritas topik: '],
    [/\b(?:hanya|khusus)\s+(?:membahas|mencakup|gunakan|pakai)\s+([^.!?;]+)/i, 'cakupan khusus: '],
    [/\b(?:termasuk|cakup)\s+([^.!?;]+)/i, 'hal yang dicakup: '],
    [/\b(?:tidak termasuk|di luar cakupan|jangan bahas)\s+([^.!?;]+)/i, 'di luar cakupan: ']
  ];
  for (const [re, awalan] of pola) {
    const m = teks.match(re);
    if (m) out.push(awalan + batasi(m[1]));
  }
  return uniq(out);
}

function ekstrakLarangan(teks) {
  const out = [];
  const re = /\b(?:jangan|hindari|tanpa|tidak boleh|tidak perlu|kecuali|bukan)\b[^.!?;]*/gi;
  for (const m of String(teks || '').matchAll(re)) {
    const frasa = rapi(m[0]);
    // Idion "jangan lupa" & "bukan hanya" bukan larangan.
    if (/^jangan\s+lupa\b/i.test(frasa) || /^bukan\s+hanya\b/i.test(frasa)) continue;
    // "tanpa mengutamakan kecepatan" = instruksi positif memilih kualitas, bukan larangan.
    if (/^tanpa\s+(?:mengutamakan|memprioritaskan)\b/i.test(frasa)) continue;
    out.push(batasi(frasa));
  }
  return uniq(out);
}

function ekstrakSumber(teks) {
  const out = [];
  let m;
  if ((m = teks.match(/\bberdasarkan\s+([^,;.!?]+)/i))
      && /\b(data|dokumen|file|berkas|artikel|laporan|teks|materi|sumber|referensi|rujukan|lampiran|arsip|buku|jurnal)\b/i.test(m[1]))
    out.push(batasi(m[1]));
  if ((m = teks.match(/\b(?:gunakan|pakai|utamakan|prioritaskan)\s+(?:hanya\s+)?(?:data|dokumen|file|berkas|artikel|laporan|teks|materi|sumber|referensi|rujukan)\s+([^,;.!?]+)/i)))
    out.push(batasi(m[0].replace(/^\s*/, '').replace(/^(?:gunakan|pakai|utamakan|prioritaskan)\s+/i, '')));
  if (/\b(jangan gunakan|tanpa menggunakan|tidak usah pakai)\s+(?:web|internet|sumber luar|sumber eksternal)\b/i.test(teks))
    out.push('tidak menggunakan sumber eksternal');
  if (/\b(sertakan|cantumkan|tambahkan|menambahkan)\s+(?:sumber|referensi|rujukan|sitasi)\b/i.test(teks))
    out.push('sumber atau referensi perlu dicantumkan');
  return uniq(out);
}

function ekstrakKriteria(teks) {
  const out = [];
  const re = /\b(?:pastikan|syaratnya|kriterianya|standar keberhasilan(?:nya)?|hasil dianggap baik jika|harus memenuhi)\s+([^,;.!?]+)/gi;
  for (const x of teks.matchAll(re)) out.push(batasi(x[1]));

  const berdasarkan = teks.match(/\bberdasarkan\s+([^;.!?]+)/i);
  if (berdasarkan && !/\b(data|dokumen|file|berkas|artikel|laporan|teks|materi|sumber|referensi|rujukan|lampiran|arsip|buku|jurnal)\b/i.test(berdasarkan[1]))
    out.push('aspek atau kriteria: ' + batasi(berdasarkan[1]));

  const aspek = teks.match(/\b(?:dari segi|dari sisi|berdasarkan aspek|dalam aspek|aspek)\s+([^.!?;]+)/i);
  if (aspek) out.push('aspek perbandingan atau penilaian: ' + batasi(aspek[1]));

  const syarat = /\b(?:hanya jika|asalkan|dengan syarat)\s+([^,;.!?]+)/gi;
  for (const x of teks.matchAll(syarat)) out.push('syarat: ' + batasi(x[1]));

  const perTopik = /\bsetiap\s+([^;.!?]{1,60}?)\s+harus\s+(?:punya|memuat|menyertakan|berisi|mencakup)\s+([^;.!?]+)/gi;
  for (const x of teks.matchAll(perTopik)) out.push(batasi(x[1] + ' harus ' + x[2]));

  const wajib = /\b(?:sertakan|cantumkan|masukkan|lengkapi dengan|wajib ada)\s+([^,;.!?]+)/gi;
  for (const x of teks.matchAll(wajib)) out.push('wajib disertakan: ' + batasi(x[1]));

  if (/\b(?:hanya\s+)?temuan\s+yang\s+(?:bisa|dapat)\s+direproduksi\b/i.test(teks))
    out.push('temuan harus dapat direproduksi');
  if (/\bpisahkan\b[^.!?;]*\bfakta\b[^.!?;]*\b(opini|pendapat)\b/i.test(teks))
    out.push('pisahkan fakta dan opini');
  if (/\b(?:simpulkan|bedakan|identifikasi|pisahkan)\b[^.!?;]*\bbukti\b[^.!?;]*\b(spekulatif|dugaan|belum terbukti)\b/i.test(teks))
    out.push('bedakan kesimpulan yang didukung bukti dari hal yang masih spekulatif');
  return uniq(out);
}

/* ═══════════════════════════════════════════════════════════
 * 11. TOPIK — objek dari aksi utama
 * ═══════════════════════════════════════════════════════════ */

/**
 * Ambil objek setelah kata kerja perintah pertama.
 * Kalau aksinya "terjemah", ambil teks setelah titik dua (karena biasanya
 * dikutipkan panjang).
 */
function ekstrakTopik(teks, aksi, semuaAksi = []) {
  let sumber = teks;
  if (aksi && Number.isFinite(aksi.posisi)) {
    sumber = teks.slice(aksi.posisi + String(aksi.kata || '').length);
    const berikut = semuaAksi.find(x => x.posisi > aksi.posisi);
    if (berikut) sumber = sumber.slice(0, Math.max(0, berikut.posisi - aksi.posisi - String(aksi.kata || '').length));
  }

  // Terjemahan biasanya menempel setelah titik dua.
  if (aksi && aksi.id === 'terjemah') {
    const kutipan = teks.match(/:\s*([\s\S]+)$/);
    if (kutipan && kutipan[1].trim()) return rapi(kutipan[1]).slice(0, 180);
  }

  // Buang pembuka, keterangan, dan sisa instruksi lanjutan.
  const bersih = rapi(sumber)
    .replace(/^(?:tolong|mohon|coba|bisa|bisakah|please|saya ingin|aku mau|saya mau|tolong bantu|mulai sekarang|mulai saat ini|selalu|setiap kali|biasakan|usahakan|preferensi saya|dalam jawaban|dulu|terlebih dahulu|pertama|kedua|ketiga|terakhir)\s*[, :]?\s*/i, '')
    .replace(/\b(?:dengan fokus|fokus pada|fokuskan pada|fokuskan ke|fokus hanya pada|utamakan|prioritaskan|jangan mengutamakan|jangan prioritaskan|tanpa mengutamakan|sertakan|cantumkan|masukkan|lengkapi dengan|selama|dalam waktu|maksimal|minimal|sebanyak mungkin|secara mendalam|secara rinci|secara singkat|dengan bahasa|gunakan bahasa|pakai bahasa|gunakan|pakai|ke bahasa|untuk anak|untuk siswa|untuk pelajar|untuk pemula|untuk mahasiswa|untuk profesional|pertahankan maksud|berdasarkan|jangan|hindari|tanpa)\b[\s\S]*$/i, '')
    .replace(/\s+(?:dan|serta|atau)\s*$/i, '')
    .replace(/[,;:]?\s*\b(?:pertama|kedua|ketiga|keempat|terakhir)\b[\s\S]*$/i, '')
    .replace(/\b(?:tepat|persis)\s+\d+\s+(?:poin|point|butir|paragraf|kalimat|contoh|bab|bagian|slide|halaman|kata|langkah|soal|pertanyaan|sumber|topik|materi|konsep|istilah|entri)\b[\s\S]*$/i, '')
    .replace(/\b(?:tetapi|tapi|namun|melainkan|sebaliknya)\b[\s\S]*$/i, '')
    .replace(/\b(?:menjadi\s+\d+\s+(?:poin|point|butir)|lalu|kemudian|setelah itu|sebelum itu|berikutnya|selanjutnya|terakhir)\b[\s\S]*$/i, '')
    .replace(/[.,;:!?]+$/g, '');

  return rapi(bersih).replace(/[.,;:!?]+$/g, '').slice(0, 180);
}

/* ═══════════════════════════════════════════════════════════
 * 12. RELASI ANTAR-ARAHAN
 * ═══════════════════════════════════════════════════════════ */

function ekstrakRelasi(teks) {
  const out = [];
  const tujuan = teks.match(/\b(?:agar|supaya|sehingga|dengan tujuan(?: agar)?|tujuannya(?: adalah)?)\s+([^.!?;]+)/i);
  if (tujuan) out.push('tujuan atau hasil yang diharapkan: ' + batasi(tujuan[1].split(/\b(?:tetapi|tapi|namun|melainkan|sebaliknya)\b/i)[0]));

  const sebab = teks.match(/\b(?:karena|sebab|disebabkan oleh|berdasarkan alasan bahwa)\s+([^.!?;]+)/i);
  if (sebab) out.push('alasan atau penyebab yang disebutkan: ' + batasi(sebab[1]));

  const syarat = teks.match(/\b(?:jika|apabila|kalau|bila|asalkan|hanya jika|dengan syarat|kecuali)\s+([^.!?;]+)/i);
  if (syarat) out.push('kondisi atau pengecualian: ' + batasi(syarat[1]));

  const kontras = teks.match(/\b(?:tetapi|tapi|namun|melainkan|sebaliknya|meskipun|walaupun|sedangkan|sementara)\s+([^.!?;]+)/i);
  if (kontras) out.push('kontras atau pembatasan terhadap arahan sebelumnya: ' + batasi(kontras[1]));

  const prioritas = teks.match(/\b(?:yang paling penting|prioritas utama|lebih penting daripada|utamakan|prioritaskan)\s+([^.!?;]+)/i);
  if (prioritas) out.push('prioritas: ' + batasi(prioritas[1]));

  const waktu = teks.match(/\b(?:sebelum|setelah|sesudah|kemudian|lalu|berikutnya|selanjutnya|pada akhirnya)\s+([^.!?;]+)/i);
  if (waktu) out.push('hubungan urutan atau waktu: ' + batasi(waktu[0].split(/\b(?:tetapi|tapi|namun|melainkan|sebaliknya)\b/i)[0]));

  return uniq(out);
}

/* ═══════════════════════════════════════════════════════════
 * 13. KONFLIK — deteksi arahan yang saling bertentangan
 * ═══════════════════════════════════════════════════════════ */

function deteksiKonflik(teks, spec) {
  const t = String(teks || '');
  const out = [];
  const punya = re => re.test(t);

  // 1. "sertakan X" vs "jangan sertakan X"
  const kataWajib = ['contoh', 'analogi', 'sumber', 'referensi', 'emoji', 'tabel', 'diagram', 'kode', 'kutipan', 'angka', 'gambar', 'kesimpulan'];
  for (const kata of kataWajib) {
    const wajib = new RegExp('\\b(?:sertakan|cantumkan|tambahkan|wajib\\s+(?:ada|menyertakan)|harus\\s+(?:ada|memuat|menyertakan))\\b[^.!?;]{0,70}\\b' + kata + '\\b', 'i');
    const larang = new RegExp('\\b(?:jangan(?!\\s+(?:lupa|hanya))|tanpa|tidak\\s+boleh|hindari)\\b[^.!?;]{0,70}\\b' + kata + '\\b', 'i');
    if (wajib.test(t) && larang.test(t))
      out.push('Arahan untuk menyertakan ' + kata + ' bertentangan dengan larangan menyertakannya.');
  }

  // 2. "jangan pakai sumber eksternal" vs "cari di internet"
  if (punya(/\b(?:jangan|tanpa|tidak\s+boleh)\s+(?:menggunakan|pakai|gunakan)\s+(?:web|internet|sumber\s+eksternal)\b/i)
      && punya(/\b(?:gunakan|pakai|cari|telusuri)\b[^.!?;]{0,90}\b(?:web|internet|sumber\s+eksternal)\b/i))
    out.push('Arahan untuk tidak memakai sumber eksternal bertentangan dengan arahan untuk mencarinya.');

  // 3. "tanpa asumsi" vs "buat perkiraan"
  if (punya(/\b(?:tanpa\s+asumsi|jangan\s+(?:membuat\s+)?asumsi|tidak\s+boleh\s+berasumsi)\b/i)
      && punya(/\b(?:buat|berikan|lakukan)\s+(?:sebuah\s+)?(?:perkiraan|asumsi)\b/i))
    out.push('Larangan membuat asumsi bertentangan dengan permintaan untuk membuat asumsi atau perkiraan.');

  // 4. Jumlah "tepat N" yang saling bertentangan / melampaui batas
  const polaUnit = '(poin|butir|paragraf|kalimat|contoh|bab|bagian|slide|halaman|kata|langkah|soal|pertanyaan|sumber|topik|materi|konsep|istilah|entri)';
  const tepat = [...t.matchAll(new RegExp('\\b(?:tepat|persis|harus\\s+(?:berjumlah|terdiri\\s+dari))\\s+(\\d{1,5})\\s+' + polaUnit + '\\b', 'gi'))];
  for (let i = 0; i < tepat.length; i++) {
    for (let j = i + 1; j < tepat.length; j++) {
      if (tepat[i][2].toLowerCase() === tepat[j][2].toLowerCase() && tepat[i][1] !== tepat[j][1])
        out.push('Jumlah yang diminta tidak konsisten: tepat ' + tepat[i][1] + ' dan tepat ' + tepat[j][1] + ' ' + tepat[i][2] + '.');
    }
  }
  if (tepat.length) {
    const jumlah = tepat[0];
    const batas = [...t.matchAll(new RegExp('\\b(?:maksimal|maksimum|paling\\s+banyak|tidak\\s+lebih\\s+dari)\\s*(\\d{1,5})\\s+' + polaUnit + '\\b', 'gi'))];
    for (const b of batas) {
      if (jumlah[2].toLowerCase() === b[2].toLowerCase() && Number(jumlah[1]) > Number(b[1]))
        out.push('Jumlah tepat ' + jumlah[1] + ' ' + jumlah[2] + ' melampaui batas maksimum ' + b[1] + ' ' + b[2] + '.');
    }
    const minimum = [...t.matchAll(new RegExp('\\b(?:minimal|minimum|setidaknya|paling\\s+sedikit)\\s*(\\d{1,5})\\s+' + polaUnit + '\\b', 'gi'))];
    for (const b of minimum) {
      if (jumlah[2].toLowerCase() === b[2].toLowerCase() && Number(jumlah[1]) < Number(b[1]))
        out.push('Jumlah tepat ' + jumlah[1] + ' ' + jumlah[2] + ' lebih kecil daripada batas minimum ' + b[1] + ' ' + b[2] + '.');
    }
  }

  // 5. "ringkas" vs "sangat mendalam"
  const ringkas = punya(/\b(?:singkat|ringkas|padat|langsung ke inti)\b/i);
  const rinci = punya(/\b(?:sangat mendalam|sangat rinci|secara mendalam dan terperinci|kupas tuntas|jangan terlalu singkat)\b/i);
  if (ringkas && rinci)
    out.push('Ada ketegangan tingkat kedalaman: diminta ringkas sekaligus sangat mendalam. Nara perlu tahu mana yang lebih diprioritaskan.');

  return uniq(out);
}

/* ═══════════════════════════════════════════════════════════
 * 14. KEKURANGAN — informasi yang belum diberikan pengguna
 * ═══════════════════════════════════════════════════════════ */

/**
 * Kekurangan yang bergantung pada aksi tertentu
 * ("terjemah" butuh teks, "buat jadwal" butuh bidang, dst.).
 */
function _kekuranganAksi(teks, aksi, adaBahanEksplisit, punyaKonteks) {
  const missing = [];
  if (!aksi) return missing;

  if (aksi.id === 'terjemah'
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('teks atau kalimat sumber yang akan diterjemahkan');

  if (aksi.id === 'ringkas'
      && /\b(dokumen|file|berkas|artikel|teks|laporan)\s+(ini|tersebut|di atas|terlampir)?\b/i.test(teks)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('dokumen atau teks yang akan diringkas');

  if (aksi.id === 'analisis'
      && /\b(masalah|kasus|situasi|data|peristiwa)\s+(ini|tersebut|di atas)?\b/i.test(teks)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('uraian kasus, masalah, atau data yang dianalisis');

  if (aksi.id === 'banding'
      && /\b(mana yang lebih|lebih baik mana|mana lebih unggul|pilih yang terbaik|rekomendasikan yang mana|yang cocok|yang tepat|yang terbaik)\b/i.test(teks)
      && !/\b(kriteria|berdasarkan aspek|dari sisi|dengan mempertimbangkan|prioritas)\b/i.test(teks))
    missing.push('kriteria yang digunakan untuk menentukan pilihan atau peringkat');

  if (aksi.id === 'pilih'
      && /\b(laptop|ponsel|hp|handphone|smartphone|komputer|tablet|kamera|kendaraan|jurusan|sekolah|universitas|pekerjaan)\b/i.test(teks)
      && !/\b(budget|anggaran|rupiah|rp\.?|penggunaan|kebutuhan|prioritas|spesifikasi|untuk\s+(?:kerja|kuliah|sekolah|gaming|desain|editing))\b/i.test(teks))
    missing.push('kebutuhan penggunaan, anggaran, dan prioritas utama');

  if (aksi.id === 'buat'
      && /\b(rencana|jadwal|program|kurikulum|latihan|roadmap)\b/i.test(teks)
      && /\b(belajar|latih)\b/i.test(teks)
      && !/\b(?:bahasa|matematika|jepang|inggris|programming|pemrograman|kanji|fisika|kimia|biologi|sejarah|ekonomi|psikologi|coding|ujian|jft|jlpt)\b/i.test(teks))
    missing.push('bidang atau materi yang menjadi sasaran rencana belajar');

  if (aksi.id === 'buat'
      && /\b(tabel|grafik|diagram|kesimpulan|laporan)\b/i.test(teks)
      && !adaBahanEksplisit && !punyaKonteks
      && /\b(data|angka|hasil|penjualan|nilai|informasi)\b/i.test(teks))
    missing.push('data atau bahan yang akan diolah');

  if (['buat', 'ringkas'].includes(aksi.id)
      && /\b(?:ringkasan|resume|rangkuman|meringkas|merangkum)\b/i.test(teks)
      && /\b(?:dokumen|file|berkas|artikel|laporan|teks)\s+(?:ini|berikut|tersebut)\b/i.test(teks)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('dokumen atau teks sumber untuk diringkas');

  return missing;
}

/**
 * Kekurangan yang bergantung pada bentuk topik yang terlalu generik.
 * Contoh: "ringkas dokumen" tanpa menunjuk dokumen mana.
 */
function _kekuranganTopik(aksi, topikUmum, adaBahanEksplisit, punyaKonteks) {
  const missing = [];
  if (!aksi) return missing;

  if (aksi.id === 'analisis'
      && /^(?:(?:dua|beberapa|kedua|berbagai)\s+)?(?:skenario|opsi|pilihan|kasus|masalah|situasi|data|informasi|hal|peristiwa)(?:\s+(?:ini|tersebut))?$/.test(topikUmum)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('rincian skenario, kasus, atau data yang akan dianalisis');

  if (aksi.id === 'banding'
      && /^(?:(?:dua|beberapa|kedua)\s+)?(?:hal|opsi|pilihan|skenario|produk|metode)$/.test(topikUmum)
      && !adaBahanEksplisit)
    missing.push('nama atau uraian dua hal yang akan dibandingkan');

  if (aksi.id === 'banding'
      && /^dua\s+(?:laptop|ponsel|hp|handphone|smartphone|metode|strategi|rencana|aplikasi|produk|negara|sistem|opsi|pilihan|skenario)$/.test(topikUmum)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('nama atau model spesifik dari kedua hal yang dibandingkan');

  if (aksi.id === 'ringkas'
      && /^(?:dokumen|file|berkas|artikel|teks|laporan)$/.test(topikUmum)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('dokumen atau teks sumber yang akan diringkas');

  if (aksi.id === 'buat'
      && /^(?:ringkasan|resume|laporan|tabel|grafik|diagram|presentasi|latihan|soal)$/.test(topikUmum)
      && !adaBahanEksplisit && !punyaKonteks)
    missing.push('topik atau bahan yang menjadi isi keluaran');

  if (aksi.id === 'cari'
      && /^(?:informasi|data|referensi|sumber|artikel|berita)$/.test(topikUmum))
    missing.push('topik atau pertanyaan yang ingin ditelusuri');

  return missing;
}

/**
 * Kekurangan karena rujukan kabur ("ini", "itu", "tersebut") atau
 * topik yang benar-benar kosong.
 */
function _kekuranganRujukan(teks, aksi, topik, adaBahanEksplisit, punyaKonteks, sudahAdaMissing) {
  const missing = [];
  const apaItuDefinisi = /\bapa\s+itu\s+[^.!?]+/i.test(teks) && !/\b(?:ini|tersebut)\b/i.test(teks);
  const adaRujukanKabur = /\b(?:ini|tersebut|yang tadi|di atas|sebelumnya)\b/i.test(teks)
    || (/\bitu\b/i.test(teks) && !apaItuDefinisi);

  if (!punyaKonteks && adaRujukanKabur && !adaBahanEksplisit && !sudahAdaMissing.length)
    missing.push('rujukan yang dimaksud dengan "ini/itu/tersebut"');

  if (aksi
      && ['buat', 'beri', 'ubah', 'ringkas', 'terjemah', 'analisis', 'identifikasi', 'banding', 'cari', 'ajar', 'pilih'].includes(aksi.id)
      && (!topik || /^(?:dulu|terlebih dahulu|pertama|kedua|ketiga|terakhir|lalu|kemudian)$/i.test(topik))
      && !sudahAdaMissing.length && !punyaKonteks)
    missing.push('topik atau objek tugas yang jelas');

  return missing;
}

/** Gabungkan semua deteksi kekurangan. */
function deteksiKekurangan(teks, aksi, topik, konteks) {
  const referensiPercakapan = /\b(yg tadi|yang tadi|jawaban tadi|kalimat tadi|teks tadi|pesan tadi|barusan|sebelumnya)\b/i.test(teks);
  const konteksDokumen = !!(konteks && konteks.sumber === 'dokumen' && /\b(ini|itu|tersebut)\b/i.test(teks));
  const punyaKonteks = !!(konteks && (referensiPercakapan || konteksDokumen || konteks.pertanyaan || konteks.jawaban));

  const adaKutipan = /[“"]([^“”"]{8,})[”"]|‘([^‘’']{8,})’|\n.{20,}/s.test(teks);
  const sesudahTitikDua = teks.match(/:\s*([\s\S]+)$/);
  const adaTeksSetelahTitikDua = !!(sesudahTitikDua && sesudahTitikDua[1].trim().length > 1);
  const adaBahanEksplisit = /\b(terlampir|di bawah ini|berikut ini|teks berikut|data berikut|file terunggah|file yang (?:kuunggah|saya unggah|aku unggah|diunggah)|dokumen yang (?:kuunggah|saya unggah|aku unggah|diunggah))\b/i.test(teks)
    || adaKutipan || adaTeksSetelahTitikDua;

  const topikUmum = rapi(topik).toLowerCase();

  const missingAksi = _kekuranganAksi(teks, aksi, adaBahanEksplisit, punyaKonteks);
  const missingTopik = _kekuranganTopik(aksi, topikUmum, adaBahanEksplisit, punyaKonteks);
  const missingRujukan = _kekuranganRujukan(teks, aksi, topik, adaBahanEksplisit, punyaKonteks, [...missingAksi, ...missingTopik]);

  return uniq([...missingAksi, ...missingTopik, ...missingRujukan]);
}

/* ═══════════════════════════════════════════════════════════
 * 15. QUERY INTI — versi ringkas dari pertanyaan untuk pencarian
 * ═══════════════════════════════════════════════════════════ */

function queryInti(raw) {
  let t = rapi(raw);

  // Resolusi rujukan dalam satu pesan:
  // "A, B, dan C merupakan konsep ... Jelaskan perbedaan ketiganya"
  const daftarLanjutan = t.match(/^([^.!?]{4,140}?)\s+(?:merupakan|adalah)\s+(?:konsep|istilah|proses|jenis|hal)\b[^.!?]*[.!?]\s*(?:jelaskan|jelasin|terangkan|uraikan)\s+(?:perbedaan|persamaan|hubungan)\s+(?:ketiganya|keduanya|semuanya)\b/i);
  if (daftarLanjutan) t = 'apa perbedaan ' + daftarLanjutan[1].replace(/[,;]+$/, '').trim();

  // Buang pembuka & penutup yang berulang
  t = t.replace(/^(?:tolong|mohon|coba|bisa|bisakah|please)\s+/i, '');
  t = t.replace(/^(?:(?:tolong\s+)?bantu(?:lah)?(?:\s+(?:aku|saya))?|(?:aku|saya)\s+ingin)\s+(?:untuk\s+)?(?:memahami|mempelajari|mengerti|mengetahui|mencari tahu)\s+/i, '');
  t = t.replace(/^(?:topik|materi|konsep)\s+/i, '');
  t = t.replace(/^(?:bagaimana|gimana)\s+cara\s+(?:menggunakan|memakai|menerapkan|melakukan|mengelola|membangun|menilai|membuat|menyusun|menganalisis|memahami|melatih)\s+/i, '');
  t = t.replace(/^(?:jelaskan|jelasin|terangkan|uraikan|paparkan)\s+(?:secara\s+(?:mendalam|rinci|singkat|sederhana)\s+)?/i, '');
  t = t.replace(/\b(?:secara\s+(?:mendalam|rinci|singkat|sederhana)|dengan\s+(?:contoh|analogi|ilustrasi)|beri(?:kan)?\s+(?:contoh|analogi)|kasih\s+contoh|sertakan\s+(?:contoh|analogi))\b[\s\S]*$/i, '');
  t = t.replace(/\s+dan\s+(?:berikan|beri|kasih|sertakan)\s+(?:sebuah\s+)?(?:contoh|analogi|ilustrasi)[\s\S]*$/i, '');
  t = t.replace(/\s+(?:untuk\s+pemula|untuk\s+anak\s+sma|bahasa\s+sederhana|secara\s+ringkas)[\s\S]*$/i, '');

  return rapi(t) || rapi(raw);
}

/* ═══════════════════════════════════════════════════════════
 * 16. GABUNG HELPER — merge arrays saat instruksi lanjutan
 * ═══════════════════════════════════════════════════════════ */

function gabungDaftar(lama, baru) {
  return uniq([...(Array.isArray(lama) ? lama : []), ...(Array.isArray(baru) ? baru : [])]);
}

/**
 * Gabungkan batasan berdasarkan "kunci" (kata sebelum ':').
 * Kalau kunci sama, nilai baru menggantikan yang lama — mis. durasi diperbarui.
 */
function gabungBatasan(lama, baru) {
  const hasil = [...(lama || [])];
  for (const item of baru || []) {
    const k = String(item).split(':')[0].trim().toLowerCase();
    const i = item.includes(':')
      ? hasil.findIndex(x => String(x).split(':')[0].trim().toLowerCase() === k)
      : -1;
    if (i >= 0) hasil[i] = item;
    else if (!hasil.includes(item)) hasil.push(item);
  }
  return hasil;
}

  /* ═══════════════════════════════════════════════════════════
   * 17. TINDAK LANJUT KONTEKSTUAL — mendeteksi follow-up implisit
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Pesan pendek yang jelas merupakan tindak lanjut dari jawaban/instruksi
   * sebelumnya: "jelaskan lebih detail", "lanjutkan", "beri contoh lagi", dst.
   */
  function tindakLanjutKontekstual(teks) {
    const t = rapi(teks);

    if (/^(?:(?:tolong|coba|bisa)\s+)?(?:jelaskan|uraikan|bahas|kupas)(?:\s+bagian\s+(?:ini|itu|pertama|kedua|ketiga|terakhir))?\s+(?:lebih\s+(?:detail|rinci|mendalam|lengkap)|lagi|lanjut(?:kan)?)[.!?]*$/i.test(t))
      return { id: 'jelas', label: 'menjelaskan lebih rinci', kata: t };

    if (/^(?:bagaimana\s+dengan\s+[^.!?]+(?:nya|itu|tersebut)|apa\s+(?:dampak|risiko|resiko|konsekuensi|implikasi|kelebihan|kekurangan|manfaat)(?:nya|\s+(?:hal\s+)?itu)?|(?:contohnya|dampaknya|risikonya|resikonya|konsekuensinya|implikasinya|kelebihannya|kekurangannya))[.!?]*$/i.test(t))
      return { id: 'analisis', label: 'menelaah aspek lanjutan', kata: t };

    if (/^(?:lanjutkan|teruskan)(?:\s+(?:ke|dari|pada)\s+[^.!?]+)?[.!?]*$/i.test(t))
      return { id: 'lanjut', label: 'melanjutkan bagian berikutnya', kata: t };

    if (/^(?:beri(?:kan)?|buat(?:kan)?)\s+(?:contoh|ilustrasi|analogi)(?:\s+(?:lagi|lain|tambahan))?[.!?]*$/i.test(t))
      return { id: 'beri', label: 'memberikan contoh tambahan', kata: t };

    return null;
  }

  /* ═══════════════════════════════════════════════════════════
   * 18. TERAPKAN KONTEKS — merge dengan instruksi sebelumnya
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Kalau `state.terakhir` ada dan pesan ini terlihat seperti lanjutan
   * (ada cue, atau jawaban klarifikasi, atau jawaban konflik), gabungkan
   * spec baru dengan instruksi sebelumnya.
   */
  function terapkanKonteksTugas(spec, teks) {
    const lama = state.terakhir;
    if (!lama || !lama.aksi) return spec;

    const t = rapi(teks);

    // 1. Preferensi murni atau pertanyaan murni → jangan merge.
    const meta = spec.metaOnly || (spec.preferensi.length > 0 && !spec.tugas);
    const tindakLanjut = tindakLanjutKontekstual(t);
    if (meta || (spec.pertanyaan && !tindakLanjut)) return spec;

    // 2. Kalau ini tindak lanjut ("jelaskan lebih detail", dst.), bangun spec lanjutan.
    if (tindakLanjut) {
      spec = { ...spec, tugas: true, pertanyaan: false, metaOnly: false };
      if (!spec.rangkaianAksi || !spec.rangkaianAksi.length) {
        spec = { ...spec, aksi: tindakLanjut.id, aksiLabel: tindakLanjut.label,
                 rangkaianAksi: [tindakLanjut], aksiTambahan: [] };
      }
    }

    // 3. Cek apakah pesan ini adalah kelanjutan (cue: kata sambung/modifikasi/tambahan).
    const cue = /^(?:dan\s+)?(?:tambahkan|tambah(?:kan)?|sertakan|masukkan|cantumkan|ubah|ganti|revisi|perbaiki|kurangi|perbanyak|hapus|hilangkan|pertahankan|jadikan|buat(?:lah)?\s+lebih|lebih\s+(?:rinci|detail|singkat|padat|sederhana|mendalam)|jangan\s+lupa|gunakan|pakai|utamakan|prioritaskan|lalu|kemudian|selanjutnya|untuk\s+(?:bagian|pemula|siswa|pelajar|mahasiswa|profesional|anak)|bagian\s+(?:ini|itu)|format(?:nya)?\b|bahasa\s+(?:indonesia|jepang|inggris|mandarin|korea|arab|jerman|prancis|spanyol)|durasi\b|alokasi\b|frekuensi\b|maksimal\b|minimal\b|target\b|evaluasi\b|jumlah\b|prioritas\b|jangan\s+(?!langsung\s+jawab))/i.test(t);

    // 4. Pesan pendek yang mungkin adalah jawaban klarifikasi / resolusi konflik.
    const adaFragmen = !spec.aksi && !spec.pertanyaan && t.length <= 150
      && /^[\p{L}\p{N}][\p{L}\p{N}\s,.'’()/-]*$/u.test(t)
      && !/\b(?:apa|siapa|kapan|berapa|mengapa|kenapa|bagaimana|gimana|apakah)\b/i.test(t);
    const bisaJawabKlarifikasi = adaFragmen && Array.isArray(lama.missing) && lama.missing.length > 0;
    const bisaJawabKonflik = adaFragmen && Array.isArray(lama.konflik) && lama.konflik.length > 0;

    if (!cue && !bisaJawabKlarifikasi && !bisaJawabKonflik && !tindakLanjut) return spec;

    // 5. Gabungkan state.
    const hasil = { ...spec };

    // 5a. Kalau ini jawaban klarifikasi, isi kekurangan yang sesuai.
    if (bisaJawabKlarifikasi) {
      const m = lama.missing.join(' ').toLowerCase();
      if (/kriteria|aspek|prioritas/.test(m))
        hasil.kriteria = gabungDaftar(hasil.kriteria, ['aspek atau kriteria: ' + t]);
      else if (/bidang|materi/.test(m))
        hasil.topik = [lama.topik, t].filter(Boolean).join(' — ');
      else if (/teks|kalimat|dokumen|berkas|bahan|data/.test(m))
        hasil.topik = hasil.topik || t;
      else
        hasil.topik = hasil.topik || t;
      hasil.tugas = true;
    }

    // 5b. Topik: kalau user eksplisit "ganti topik ke X", pakai itu.
    const topikBaru = t.match(/\b(?:ganti|ubah|alihkan)\s+topik(?:\s+(?:menjadi|ke|dengan))?\s+([^.!?;]+)/i);

    // 5c. Rangkaian aksi: gabungkan aksi lama + aksi baru (kalau berbeda id).
    const aksiLama = lama.rangkaianAksi || [{ id: lama.aksi, label: lama.aksiLabel || lama.aksi }];
    const aksiKini = spec.rangkaianAksi || [];
    const rangkaian = [...aksiLama];
    for (const a of aksiKini) {
      if (!rangkaian.length || rangkaian[rangkaian.length - 1].id !== a.id) rangkaian.push(a);
    }

    hasil.aksi = lama.aksi;
    hasil.aksiLabel = lama.aksiLabel;
    hasil.rangkaianAksi = rangkaian;
    hasil.aksiTambahan = rangkaian.slice(1).map(x => x.label);

    // Topik hasil merge: topik baru > hasil klarifikasi > topik lama.
    if (topikBaru) hasil.topik = batasi(topikBaru[1]);
    else if (bisaJawabKlarifikasi && hasil.topik !== spec.topik) { /* sudah diisi di 5a */ }
    else hasil.topik = lama.topik || hasil.topik || '';

    hasil.tujuan = spec.tujuan || lama.tujuan || '';
    hasil.cakupan = gabungDaftar(lama.cakupan, spec.cakupan);
    hasil.larangan = gabungDaftar(lama.larangan, spec.larangan);
    hasil.sumber = gabungDaftar(lama.sumber, spec.sumber);
    hasil.kriteria = gabungDaftar(lama.kriteria, hasil.kriteria);

    // Format & batasan: kalau user bilang "ubah format", ganti total.
    hasil.format = /\b(?:ubah|ganti|jadikan)\s+(?:format|bentuk)\b/i.test(t)
      ? (spec.format.length ? spec.format : lama.format || [])
      : gabungDaftar(lama.format, spec.format);
    hasil.batasan = gabungBatasan(lama.batasan, spec.batasan);

    // "ubah jumlah menjadi 5 paragraf" — menggantikan batasan jumlah lama.
    const jumlahBaru = t.match(/\b(?:ubah|ganti|jadikan)\s+(?:jumlah|target|panjang|batas)\s+(?:menjadi|ke)\s*(\d{1,5})\s+(poin|butir|paragraf|kalimat|contoh|bab|bagian|slide|halaman|kata|langkah|soal|pertanyaan|sumber|topik|materi|konsep|istilah|entri)\b/i);
    if (jumlahBaru) {
      hasil.batasan = hasil.batasan.filter(x =>
        !new RegExp('(?:jumlah|batas atas|batas bawah):?\\s*\\d+\\s*' + jumlahBaru[2] + '\\b', 'i').test(x));
      hasil.batasan.push('jumlah: ' + jumlahBaru[1] + ' ' + jumlahBaru[2]);
    }

    hasil.urutan = gabungDaftar(lama.urutan, spec.urutan);
    hasil.relasi = gabungDaftar(lama.relasi, spec.relasi);
    hasil.tambahan = gabungDaftar(lama.tambahan, spec.tambahan);
    hasil.bahasa = spec.bahasa || lama.bahasa || '';
    hasil.tingkat = spec.tingkat || lama.tingkat || '';

    // 6. Resolusi konflik: kalau user menjawab konflik (mis. "jangan pakai contoh"),
    //    sesuaikan larangan/kriteria/tambahan/batasan.
    const resolusiKonflik = bisaJawabKonflik || (lama.konflik && lama.konflik.length && cue);
    if (resolusiKonflik) {
      const memilihTidak = /\b(?:jangan|tanpa|tidak|hindari|hapus|hilangkan|batalkan)\b/i.test(t);
      const konflikGabung = (lama.konflik || []).join(' ');

      // Konflik jenis "wajib X vs larang X"
      if (/contoh|analogi|sumber|referensi|emoji|tabel|diagram|kode|kutipan|angka|gambar|kesimpulan/i.test(konflikGabung)) {
        if (memilihTidak) {
          hasil.kriteria = hasil.kriteria.filter(x =>
            !/contoh|analogi|sumber|referensi|emoji|tabel|diagram|kode|kutipan|angka|gambar|kesimpulan/i.test(x));
          hasil.tambahan = (lama.tambahan || []).filter(x => !/contoh|analogi/i.test(x));
        } else {
          hasil.larangan = hasil.larangan.filter(x =>
            !/contoh|analogi|sumber|referensi|emoji|tabel|diagram|kode|kutipan|angka|gambar|kesimpulan/i.test(x));
          if (/contoh/i.test(t)) hasil.tambahan = gabungDaftar(hasil.tambahan, ['contoh']);
        }
      }

      // Konflik jumlah: ganti dengan angka baru.
      if (/jumlah|paragraf|kata|butir|poin|slide|halaman/i.test(konflikGabung)
          && /\b\d+\s+(?:paragraf|kata|butir|poin|slide|halaman)\b/i.test(t)) {
        hasil.batasan = hasil.batasan.filter(x => !/^(?:jumlah|batas atas|batas bawah):/i.test(x));
        const mm = t.match(/\b(\d+)\s+(paragraf|kata|butir|poin|slide|halaman)\b/i);
        if (mm) hasil.batasan.push('jumlah: ' + mm[1] + ' ' + mm[2]);
      }

      // Konflik kedalaman: pilih salah satu.
      if (/mendalam|rinci|singkat|ringkas|padat/i.test(konflikGabung)
          && /mendalam|rinci|singkat|ringkas|padat/i.test(t)) {
        hasil.tingkat = /singkat|ringkas|padat/i.test(t) ? 'ringkas' : 'mendalam';
        hasil.batasan = hasil.batasan.filter(x => !/^kedalaman:/i.test(x));
        hasil.batasan.push('kedalaman: ' + (hasil.tingkat === 'ringkas'
          ? 'ringkas dan langsung ke inti' : 'mendalam atau menyeluruh'));
      }

      // Hapus relasi "kontras" karena sudah diselaraskan.
      hasil.relasi = hasil.relasi.filter(x => !/kontras atau pembatasan/i.test(x));
    }

    // 7. Bersihkan kekurangan yang sudah teratasi.
    hasil.missing = gabungDaftar(lama.missing, spec.missing);
    if (topikBaru || (hasil.topik && (lama.topik || bisaJawabKlarifikasi)))
      hasil.missing = hasil.missing.filter(x => !/topik|objek|bidang|materi yang jelas/i.test(x));
    if (hasil.sumber.length || /terlampir|di bawah ini|berikut ini/.test(t.toLowerCase()))
      hasil.missing = hasil.missing.filter(x => !/dokumen|teks|bahan sumber/i.test(x));

    // 8. Deteksi ulang konflik.
    hasil.konflik = resolusiKonflik
      ? deteksiKonflik(t, hasil)
      : deteksiKonflik((lama.teks || '') + ' ' + t, hasil);

    hasil.tugas = true;
    hasil.metaOnly = false;
    hasil.pertanyaan = false;
    hasil.lanjutan = true;

    // 9. Rekonstruksi teks gabungan (untuk deteksi konflik berikutnya).
    hasil.teks = resolusiKonflik
      ? [hasil.topik, hasil.tujuan, ...(hasil.batasan || []), ...(hasil.kriteria || []),
         ...(hasil.larangan || []), ...(hasil.sumber || [])].filter(Boolean).join(' ')
      : (lama.teks ? lama.teks + ' ' : '') + t;

    return hasil;
  }

  /* ═══════════════════════════════════════════════════════════
   * 19. PARSE — entry point utama
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Baca satu pesan pengguna menjadi `spec` terstruktur.
   *
   * @param {string} raw - teks mentah dari pengguna
   * @param {object|null} konteks - { sumber, pertanyaan, jawaban } (opsional)
   * @returns {object} spec
   */
  function parse(raw, konteks = null) {
    const teks = String(raw || '').trim().slice(0, 4000);

    const semuaAksi = ambilAksi(teks);
    const aksi = semuaAksi[0] || null;
    const prefs = preferensi(teks);
    const batasan = ekstrakBatasan(teks);
    const format = ekstrakFormat(teks);
    const urutan = ekstrakUrutan(teks);
    const bahasa = ekstrakBahasa(teks);
    const topik = ekstrakTopik(teks, aksi, semuaAksi);
    const tujuan = ekstrakTujuan(teks);
    const cakupan = ekstrakCakupan(teks);
    const larangan = ekstrakLarangan(teks);
    const sumber = ekstrakSumber(teks);
    const kriteria = ekstrakKriteria(teks);
    const query = queryInti(teks);

    const pertanyaanMemahami = /^(?:tolong\s+)?bantu(?:lah)?\s+(?:aku|saya)\s+(?:untuk\s+)?(?:memahami|pahami|mengerti|mempelajari|mencari tahu)\b/i.test(teks);
    const pertanyaan = pertanyaanMemahami
      || /^(?:(?:tolong|mohon|coba)\s+)*(?:(?:bisa|bisakah)\s+)?(?:apa|siapa|kapan|di mana|dimana|berapa|mengapa|kenapa|bagaimana|gimana|apakah|jelaskan|jelas(?:kan)?|apa bedanya|apa perbedaan|terangkan|uraikan|paparkan)\b/i.test(teks)
      || /(?:^|[.!?;])\s*(?:jelaskan|jelasin|terangkan|uraikan)\s+(?:apa|mengapa|kenapa|bagaimana|perbedaan|persamaan|konsep)\b/i.test(teks);

    const kalimatPreferensi = /^(?:mulai sekarang|mulai saat ini|selalu|setiap kali|biasakan|usahakan|preferensi saya|dalam jawaban|jika ada bagian|kalau ada bagian|jangan langsung jawab|jangan mengarang|jangan menebak|jangan membuat asumsi|jangan berasumsi|fokus kualitas|utamakan kualitas)/i.test(teks);

    const metaOnly = prefs.length > 0 && (!aksi || (kalimatPreferensi && !topik));
    const adaAksiLanjutan = semuaAksi.slice(1).some(x => x.id !== 'jelas');
    const permintaanFormat = format.length > 0 || !!bahasa || sumber.length > 0 || kriteria.length > 0;
    const instruksiTanpaAksi = !aksi && !pertanyaan
      && (larangan.length > 0 || kriteria.length > 0 || urutan.length > 0 || cakupan.length > 0);
    const tugas = (!!aksi && !metaOnly && (!pertanyaan || adaAksiLanjutan || (permintaanFormat && !pertanyaanMemahami)))
      || instruksiTanpaAksi;

    const missing = (tugas || pertanyaan) ? deteksiKekurangan(teks, aksi, topik, konteks) : [];

    const spec = {
      teks,
      query,
      aksi: aksi ? aksi.id : '',
      aksiLabel: aksi ? aksi.label : '',
      aksiTambahan: semuaAksi.slice(1).map(x => x.label),
      rangkaianAksi: semuaAksi.map(x => ({ id: x.id, label: x.label, kata: x.kata })),
      topik,
      tujuan,
      cakupan,
      larangan,
      sumber,
      kriteria,
      batasan,
      format,
      urutan,
      bahasa,
      preferensi: prefs.map(x => ({ id: x.id, label: x.label })),
      tambahan: [
        /\bcontoh\b/i.test(teks) ? 'contoh' : '',
        /\banalogi\b/i.test(teks) ? 'analogi' : '',
        /\bbatasan\b/i.test(teks) ? 'batasan konsep' : '',
        /\bsebab akibat|kausalitas\b/i.test(teks) ? 'hubungan sebab-akibat' : ''
      ].filter(Boolean),
      metaOnly,
      tugas,
      pertanyaan,
      missing,
      relasi: ekstrakRelasi(teks),
      konflik: [],
      lanjutan: false,
      tingkat: /\b(mendalam|komprehensif|menyeluruh|detail|rinci|kupas tuntas)\b/i.test(teks)
        ? 'mendalam'
        : /\b(singkat|ringkas|padat)\b/i.test(teks) ? 'ringkas' : ''
    };

    spec.konflik = deteksiKonflik(teks, spec);
    return terapkanKonteksTugas(spec, teks);
  }

  /* ═══════════════════════════════════════════════════════════
   * 20. STORAGE API — simpan/muat preferensi & instruksi
   * ═══════════════════════════════════════════════════════════ */

  function simpanPreferensi(prefs) {
    for (const p of prefs || []) state.preferensi[p.id] = p.label;
    save();
    return Object.values(state.preferensi);
  }

  function semuaPreferensi() { return { ...state.preferensi }; }

  function hapusPreferensi() { state.preferensi = {}; save(); }

  function simpanInstruksi(spec) {
    state.terakhir = {
      aksi: spec.aksi,
      aksiLabel: spec.aksiLabel,
      aksiTambahan: spec.aksiTambahan || [],
      rangkaianAksi: spec.rangkaianAksi || [],
      topik: spec.topik,
      tujuan: spec.tujuan || '',
      cakupan: spec.cakupan || [],
      larangan: spec.larangan || [],
      sumber: spec.sumber || [],
      kriteria: spec.kriteria || [],
      batasan: spec.batasan,
      format: spec.format,
      urutan: spec.urutan,
      bahasa: spec.bahasa,
      missing: spec.missing || [],
      relasi: spec.relasi || [],
      konflik: spec.konflik || [],
      tambahan: spec.tambahan || [],
      tingkat: spec.tingkat || '',
      teks: spec.teks || '',
      waktu: new Date().toISOString()
    };
    save();
  }

  function instruksiTerakhir() { return state.terakhir ? { ...state.terakhir } : null; }

  function hapusInstruksi() { state.terakhir = null; save(); }

  /* ═══════════════════════════════════════════════════════════
   * 21. RINGKAS — teks penjelasan spec yang bisa dibaca manusia
   * ═══════════════════════════════════════════════════════════ */

  /**
   * Bangun ringkasan spec dalam bentuk daftar baris yang bisa dibaca pengguna.
   * @param {object} spec - hasil parse
   * @returns {string}
   */
  function ringkas(spec) {
    const baris = [];
    if (spec.aksiLabel) baris.push('Tugas utama: ' + spec.aksiLabel + '.');
    if (spec.aksiTambahan && spec.aksiTambahan.length)
      baris.push('Tindakan lanjutan (sesuai urutan teks): ' + spec.aksiTambahan.join(' → ') + '.');
    if (spec.topik) baris.push('Objek/topik yang kutangkap: ' + spec.topik + '.');
    if (spec.tujuan) baris.push('Tujuan yang disebutkan: ' + spec.tujuan + '.');
    if (spec.cakupan && spec.cakupan.length) baris.push('Ruang lingkup: ' + spec.cakupan.join('; ') + '.');
    if (spec.bahasa) baris.push('Bahasa tujuan: ' + spec.bahasa + '.');
    if (spec.format.length) baris.push('Bentuk keluaran: ' + spec.format.join(', ') + '.');
    if (spec.batasan.length) baris.push('Batasan dan kriteria: ' + spec.batasan.join('; ') + '.');
    if (spec.kriteria && spec.kriteria.length) baris.push('Kriteria hasil: ' + spec.kriteria.join('; ') + '.');
    if (spec.sumber && spec.sumber.length) baris.push('Ketentuan sumber: ' + spec.sumber.join('; ') + '.');
    if (spec.larangan && spec.larangan.length) baris.push('Larangan/pengecualian: ' + spec.larangan.join('; ') + '.');
    if (spec.urutan.length) baris.push('Struktur proses: ' + spec.urutan.join('; ') + '.');
    if (spec.preferensi.length) baris.push('Preferensi: ' + spec.preferensi.map(x => x.label).join('; ') + '.');
    if (spec.tambahan.length) baris.push('Permintaan tambahan: ' + spec.tambahan.join(', ') + '.');
    if (spec.relasi && spec.relasi.length) baris.push('Hubungan antar-arahan: ' + spec.relasi.join('; ') + '.');
    if (spec.lanjutan) baris.push('Konteks: perubahan ini digabungkan dengan instruksi tugas sebelumnya.');
    if (spec.konflik && spec.konflik.length) baris.push('Arahan yang perlu diselaraskan: ' + spec.konflik.join('; ') + '.');
    if (!baris.length) baris.push('Belum ada tugas utama yang bisa diidentifikasi.');
    else if (!spec.aksiLabel && (spec.larangan.length || spec.kriteria.length || spec.urutan.length))
      baris.unshift('Batasan atau kondisi yang harus diikuti:');
    return baris.join('\n');
  }

  /* ═══════════════════════════════════════════════════════════
   * 22. RESPONS — balasan standar untuk meta & instruksi
   * ═══════════════════════════════════════════════════════════ */

  function responsMeta(spec) {
    simpanPreferensi(spec.preferensi);
    const baru = spec.preferensi.map(x => x.label);
    const penutup = state.preferensi.tanpa_emoji ? '' : ' 🌸';
    return 'Aku menangkap preferensi kerjamu: ' + (baru.length ? baru.join('; ') : 'instruksi umum') + '.\n'
      + 'Preferensi ini kusimpan di perangkat ini agar bisa dipakai lagi pada percakapan berikutnya.' + penutup;
  }

  function responsInstruksi(spec) {
    simpanInstruksi(spec);
    const ring = ringkas(spec);

    if (spec.konflik && spec.konflik.length) {
      return 'Aku menangkap instruksinya seperti ini:\n' + ring
        + '\n\nSebelum melanjutkan, arahan ini perlu diselaraskan:\n- ' + spec.konflik.join('\n- ')
        + '\n\nTulis arahan penggantinya secara singkat, misalnya “3 paragraf” atau “tetap sertakan contoh”.';
    }

    if (spec.missing.length) {
      const pertama = spec.missing[0];
      const tanya = pertama.includes('bidang atau materi') ? 'Bidang atau materi apa yang mau dipelajari?'
        : pertama.includes('teks atau kalimat') ? 'Kirim teks atau kalimat yang ingin diterjemahkan.'
        : pertama.includes('dokumen atau teks') ? 'Lampirkan dokumen atau tempelkan teks yang ingin diringkas.'
        : pertama.includes('uraian kasus') ? 'Ceritakan kasus atau masalah yang ingin dianalisis.'
        : pertama.includes('rincian skenario') ? 'Kirim rincian skenario, kasus, atau data yang akan dianalisis.'
        : pertama.includes('dua hal yang akan dibandingkan') ? 'Sebutkan kedua hal yang ingin dibandingkan.'
        : pertama.includes('topik atau bahan') ? 'Ringkasan atau keluaran itu membahas topik apa, atau berdasarkan bahan yang mana?'
        : pertama.includes('topik atau pertanyaan') ? 'Topik atau pertanyaan apa yang ingin ditelusuri?'
        : pertama.includes('data atau bahan') ? 'Kirim data atau bahan yang akan diolah.'
        : pertama.includes('kriteria') ? 'Kriteria apa yang paling penting untuk menentukan pilihan?'
        : 'Bagian mana yang menjadi objek tugasnya?';
      return 'Aku menangkap instruksinya seperti ini:\n' + ring
        + '\n\nYang masih dibutuhkan: ' + pertama + '.\n' + tanya;
    }

    const penutup = state.preferensi.tanpa_emoji ? '' : ' 🌷';
    return 'Aku menangkap instruksinya seperti ini:\n' + ring
      + '\n\nStruktur dan batasannya sudah kupetakan. Untuk menghasilkan isi bebas di luar materi yang tersimpan, Nara tetap bergantung pada bahan dan kemampuan fitur yang tersedia; aku tidak akan berpura-pura sudah menyelesaikan pekerjaan yang belum bisa dieksekusi.' + penutup;
  }

  /* ═══════════════════════════════════════════════════════════
   * EXPORTS
   * ═══════════════════════════════════════════════════════════ */
  return {
    parse, queryInti, ringkas,
    responsMeta, responsInstruksi,
    simpanPreferensi, semuaPreferensi, hapusPreferensi,
    simpanInstruksi, instruksiTerakhir, hapusInstruksi,
    reset
  };
})();
