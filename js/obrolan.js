/* OBROLAN: lapisan respons percakapan berdasarkan 19 modul Materi Jago Mengobrol Nara.
   Berjalan lokal, memakai riwayat chat aktif, dan tidak menggantikan mesin pengetahuan.
   Tujuan: membaca maksud/emosi/konteks, menanggapi detail, menjaga ritme, serta tahu kapan
   harus langsung menyerahkan pertanyaan faktual ke Brain/Pengetahuan. */
const Obrolan = (() => {
  const MAKS_PANJANG = 2000; // pesan kepanjangan diserahkan ke Brain

  // ---- Helper dasar ----
  const rapikan = s => String(s || '').replace(/\s+/g, ' ').trim();
  const norm = s => rapikan(s).toLowerCase().replace(/[“”]/g, '"').replace(/[’]/g, "'");
  const potong = (s, max = 110) => {
    const aman = Math.max(1, max | 0);
    const t = rapikan(s).replace(/[.!?]+$/g, '');
    if (!t) return '';
    return t.length > aman ? t.slice(0, aman - 1).trimEnd() + '…' : t;
  };

  // Riwayat dibaca aman walau modul belum siap atau bentuknya rusak.
  const ambilRiwayat = () => {
    try {
      if (typeof Riwayat === 'undefined' || !Riwayat || typeof Riwayat.pesan !== 'function') return [];
      const r = Riwayat.pesan();
      return Array.isArray(r) ? r : [];
    } catch (e) { return []; }
  };

  // ---- Regex pre-kompilasi: tidak dibuat ulang di hot path ----
  const RE_TANYA_FAKTUAL = /^(?:apa itu|apa arti|apa makna|apa maksud|apa pengertian|apa definisi|siapa|kapan|di mana|dimana|berapa|sebutkan|jelaskan|jelasin|uraikan|terangkan|bagaimana|gimana|cara membuat|cara kerja|mengapa|kenapa)\b/;
  const RE_HITUNG = /^\s*(?:\d+[\d., ]*\s*[+*/%-]|hitung\b|berapa hasil\b)/;
  const RE_RETORIS = /^(?:kenapa|mengapa|kok)\b/;
  const RE_RETORIS_KATA = /\b(?:terus|lagi|sih|banget|melulu|pas aku|pas mau)\b/;

  const RE_BAHAYA_DIRI = /\b(?:ingin mengakhiri hidup|mau bunuh diri|bunuh diri|menyakiti diri|melukai diri|nggak mau hidup|tidak ingin hidup|mau mati|pengen mati|ingin mati)\b/;
  const RE_HILANG = /\b(?:pengen ngilang|ingin menghilang|pengen lenyap|ingin lenyap|nggak kuat lagi|tidak kuat lagi)\b/;
  const RE_ROMANTIS = /\b(jadi pacar\w*|pacaran sama aku|jadi pasangan\w*|aku cinta kamu|aku sayang kamu|kamu sayang aku|nikah sama aku)\b/;

  const RE_KOREKSI_MAKSUD = /^(bukan itu maksudku|bukan maksudku|salah nangkep|kamu salah paham|maksudku bukan itu)\b/;
  const RE_KRITIK = /^(kamu salah|jawabanmu salah|itu salah|nggak nyambung|gak nyambung|tidak nyambung)\b/;
  const RE_MAAF = /^(maaf|sorry)\b/;
  const RE_MAAF_KONTEKS = /\b(ya|nih|tadi|telat|lama)\b/;

  const RE_PENUTUP = /^(aku tidur dulu|aku mau tidur|mau tidur dulu|aku istirahat dulu|udah dulu ya|sampai nanti|sampai besok)\b/;
  const RE_SAPAAN = /^(halo|hai|hei|hey|pagi|selamat pagi|siang|selamat siang|sore|selamat sore|malam|selamat malam)\b/;
  const RE_LAGI_APA = /^(lagi apa|kamu lagi apa|ngapain|sedang apa)\??$/;
  const RE_MAKAN = /^(udah makan|sudah makan|kamu udah makan|kamu sudah makan)\??$/;
  const RE_GABUT = /^(gabut|aku gabut|lagi gabut|bosen|bosan)\b/;

  const RE_RESPONS_PENDEK = /^(hmm+|hmmm+|yah|oh|ohh|oke\.?|ok\.?|yaudah\.?|ya sudah\.?|terserah\.?|gapapa kok\.?|nggak apa-apa kok\.?)$/;
  const RE_YAUDAH = /^(yaudah|ya sudah|terserah)/;
  const RE_GAPAPA = /^(gapapa|nggak apa-apa)/;
  const RE_HMM = /^hmm/;
  const RE_OH = /^(oh|ohh)/;

  const RE_EMOSI = {
    lelah:   /\b(capek|cape|lelah|kelelahan|nguras tenaga|kecapekan|males(?: banget)?|malas banget)\b/,
    sedih:   /\b(sedih|nangis|kehilangan|patah hati|hancur|down banget)\b/,
    marah:   /\b(kesel|sebel|marah|jengkel|emosi banget|muak)\b/,
    bingung: /\b(bingung|pusing|nggak ngerti|gak ngerti|mentok|buntu)\b/,
    cemas:   /\b(deg.degan|gugup|takut|khawatir|cemas|was.was|waswas|panik|stres|stress|tertekan|overwhelmed)\b/,
    kecewa:  /\b(kecewa|gagal lagi|nggak sesuai harapan|tidak sesuai harapan)\b/,
    malu:    /\b(malu|canggung|awkward|salah tingkah|mati kutu)\b/,
    senang:  /\b(akhirnya|berhasil|lulus|menang|diterima|naik rank|dapet kerja|dapat kerja|keterima|juara|tercapai|senang|seneng|bahagia|bangga|happy|excited)\b/
  };
  const URUTAN_EMOSI = ['lelah', 'sedih', 'marah', 'bingung', 'cemas', 'kecewa', 'malu', 'senang'];

  const RE_CUACA = /\b(hujan|macet|panas|senin|alarm|bus|kereta)\b/;
  const RE_CUACA_KONTEKS = /\b(kok|lagi|terus|sih|pas|hebat banget|mantap banget)\b/;
  const RE_HUJAN_SIMPEL = /^(hujan( nih)?|lagi hujan|di sini hujan)[.!]*$/;
  const RE_BIASA_AJA = /^(hari ini )?(biasa aja|biasa saja|gitu.gitu aja|nothing special)( sih)?[.!]*$/;

  const RE_MEMBAIK = /\b(udah mendingan|sudah mendingan|mulai membaik|lebih baik sekarang)\b/;
  const RE_SAKIT = /\b(sakit|demam|operasi|rawat|flu|pusing)\b/;
  const RE_ORANG_SAKIT = /\b(adik|ibu|ayah|teman|dia|keluarga)\b/;

  const RE_CERITA_BARU = /\b(baru beli|baru ketemu|tadi ketemu|habis nonton|baru nonton|tadi main|baru main|tadi praktik|baru selesai|akhirnya dapat|akhirnya bisa)\b/;
  const RE_PERISTIWA = /\b(besok|lusa|nanti pagi|hari ini|tadi)\b/;
  const RE_PERISTIWA_KATA = /\b(ujian|tes|presentasi|wawancara|mensetsu|lomba|praktik|interview|pulang sekolah|masuk kerja|liburan)\b/;

  const RE_TAWA = /\b(wkwk+|haha+|hehe+|lol)\b/;
  const RE_LUCU = /\b(lucu|kocak|teriak|jatuh|salah|kaget|malu|mati kutu|awkward)\b/;

  const RE_ADA_AKU = /\b(aku|saya|gw|gue|lagi|tadi|barusan)\b/;
  const RE_GAME = /\b(mobile legends|mlbb|valorant|roblox|minecraft|game)\b/;
  const RE_OLAHRAGA = /\b(badminton|bulu tangkis|basket|futsal|sepak bola|olahraga)\b/;
  const RE_FILM = /\b(film|anime|drama|series|serial)\b/;
  const RE_MUSIK = /\b(musik|lagu|konser)\b/;
  const RE_BAHASA_JP = /\b(kanji|kotoba|jft|jlpt|bahasa jepang)\b/;
  const RE_SEKOLAH = /\b(sekolah|magang|pkl|praktik|guru|kelas)\b/;
  const RE_CODING = /\b(coding|ngoding|javascript|website|web development)\b/;

  const RE_MINTA_PENDAPAT = /\b(menurut kamu|menurutmu|enaknya gimana|aku harus gimana)\b/;
  const RE_RUJUK_ORANG = /\b(dia|orang itu|temen itu|teman itu)\b/;
  const RE_LANJUT = /^(terus|terusnya|lanjut dong|cerita lagi|hah serius|serius\??)$/;

  // Pembantu pembukaEmosi
  const RE_ALASAN = /\b(?:karena|gara-gara|soalnya|akibat)\s+([^.!?]+)/;
  const RE_KONTEKS_UJIAN = /\b(ujian|tes|presentasi|wawancara|mensetsu|lomba|sidang|praktik)\b/;
  const RE_KONTEKS_KELUARGA = /\b(adik|ibu|ayah|keluarga)\b/;
  const RE_GUGUP = /\b(deg-degan|gugup|takut|cemas|khawatir)\b/;

  const RE_NAMA_KAPITAL = /\b[A-Z][a-z]{2,}(?:\s[A-Z][a-z]{2,})?\b/g;
  const NAMA_UMUM = new Set([
    'Aku', 'Saya', 'Kamu', 'Dia', 'Tadi', 'Besok', 'Kemarin', 'Hari', 'Ibu', 'Ayah', 'Adik', 'Kakak', 'Teman', 'Guru',
    'Pak', 'Bu', 'HP', 'Game', 'Valorant', 'Mobile', 'Instagram', 'TikTok',
    'Karena', 'Tapi', 'Jadi', 'Kalau', 'Kalo', 'Sama', 'Dengan', 'Untuk', 'Dari', 'Pada', 'Yang', 'Ini', 'Itu', 'Nanti',
    'Sekarang', 'Barusan', 'Nggak', 'Gak', 'Ngga', 'Iya', 'Ya', 'Jangan', 'Tolong', 'Maaf'
  ]);

  // ---- Konteks percakapan ----
  function konteks(teks) {
    const semua = ambilRiwayat();
    let akhir = semua.length;
    // Pesan pengguna biasanya sudah disimpan sebelum mesin berpikir dipanggil.
    if (akhir && semua[akhir - 1] && semua[akhir - 1].r === 'user' && norm(semua[akhir - 1].t) === norm(teks)) akhir--;
    const sebelum = semua.slice(0, akhir);
    const user = sebelum.filter(x => x && x.r === 'user');
    const bot = sebelum.filter(x => x && x.r === 'bot');
    return {
      userTerakhir: user[user.length - 1] || null,
      botTerakhir: bot[bot.length - 1] || null,
      userTerakhirDelapan: user.slice(-8)
    };
  }

  // Pertanyaan pengetahuan, perhitungan, dan instruksi harus masuk ke mesin yang sesuai.
  function pertanyaanFaktual(s) {
    const t = norm(s);
    if (RE_TANYA_FAKTUAL.test(t)) {
      // Keluhan retoris seperti "kok hujan terus sih" bukan permintaan fakta.
      if (RE_RETORIS.test(t) && RE_RETORIS_KATA.test(t)) return false;
      return true;
    }
    return RE_HITUNG.test(t);
  }

  function topikMenggantung(k, kata) {
    const daftar = k.userTerakhirDelapan.slice().reverse();
    for (const p of daftar) {
      const t = norm(p && p.t);
      if (kata.some(w => t.includes(w))) return p.t;
    }
    return '';
  }

  function namaTerakhir(k) {
    const kandidat = [];
    for (const p of k.userTerakhirDelapan) {
      const teks = String(p && p.t || '');
      RE_NAMA_KAPITAL.lastIndex = 0;
      let m;
      while ((m = RE_NAMA_KAPITAL.exec(teks)) !== null) {
        const n = m[0];
        if (NAMA_UMUM.has(n.split(' ')[0])) continue;
        kandidat.push(n);
      }
    }
    return kandidat.length ? kandidat[kandidat.length - 1] : '';
  }

  function deteksiEmosi(t) {
    for (const id of URUTAN_EMOSI) if (RE_EMOSI[id].test(t)) return id;
    return '';
  }

  function pembukaEmosi(id, s, k) {
    const t = norm(s);
    const alasan = (t.match(RE_ALASAN) || [])[1];
    const alasanPendek = alasan ? potong(alasan, 75) : '';
    const tawa = RE_TAWA.test(t);
    const detail = alasanPendek ? ' gara-gara ' + alasanPendek : '';
    const konteksUjian = topikMenggantung(k, ['ujian', 'tes', 'presentasi', 'wawancara', 'mensetsu', 'lomba', 'sidang', 'praktik']);
    const konteksKeluarga = topikMenggantung(k, ['adik', 'ibu', 'ayah', 'keluarga']);

    if (id === 'lelah') {
      if (tawa) return 'Wkwk, tapi kedengarannya capeknya beneran ya' + detail + '. Hari ini bagian mana yang paling nguras tenaga?';
      return alasanPendek ? 'Waduh, capek' + detail + ' ya. Bagian itu yang paling berat?' : 'Waduh, kedengarannya hari ini cukup nguras tenaga. Yang paling bikin capek bagian apa?';
    }
    if (id === 'sedih') return alasanPendek ? 'Kedengarannya sedih banget' + detail + '. Mau cerita bagian yang paling mengganggu?' : 'Duh, kedengarannya kamu lagi sedih. Mau cerita apa yang terjadi? Aku dengerin.';
    if (id === 'marah') return alasanPendek ? 'Pantes kamu kesel' + detail + '. Apa yang paling bikin kamu jengkel dari kejadian itu?' : 'Waduh, kedengarannya kamu beneran kesel. Ada apa tadi? Cerita aja, aku dengerin.';
    if (id === 'bingung') return alasanPendek ? 'Kayaknya kamu lagi bingung' + detail + '. Bagian mana yang paling bikin mentok?' : 'Bingung soal apa nih? Cerita pelan-pelan aja, kita urai satu-satu.';
    if (id === 'cemas') {
      if (konteksUjian && RE_GUGUP.test(t)) return 'Deg-degan soal ' + potong(konteksUjian, 75).replace(/[.!?]+$/, '') + ' itu ya? Wajar kalau masih gugup. Bagian mana yang paling kamu khawatirkan?';
      if (konteksKeluarga && /khawatir|cemas|takut/.test(t)) return 'Kamu masih kepikiran soal keluargamu yang tadi diceritakan ya? Bagian mana yang paling bikin khawatir sekarang?';
      return 'Kayaknya ada yang bikin kamu cemas ya. Apa yang paling kamu khawatirkan sekarang?';
    }
    if (id === 'kecewa') return 'Duh, hasilnya nggak sesuai harapan ya. Kamu paling kecewa di bagian mana?';
    if (id === 'malu') return tawa ? 'Wkwk, momen begitu memang bisa bikin salah tingkah. Terus setelah itu kamu gimana?' : 'Aduh, pasti canggung ya. Kejadiannya tadi di depan banyak orang?';
    if (id === 'senang') return 'Wah, ikut senang dengernya! ' + potong(s, 75) + '. Bagian yang paling bikin kamu happy apa?';
    return '';
  }

  // Batas keselamatan diri, romansa, dan topik sensitif.
  function responsAman(t) {
    if (RE_BAHAYA_DIRI.test(t)) {
      return 'Makasih sudah cerita. Aku menanggapi ini dengan serius, dan kamu nggak harus menghadapi perasaan seberat ini sendirian. Tolong dekati orang dewasa yang kamu percaya sekarang dan beri tahu mereka bahwa kamu sedang tidak aman. Kalau ada bahaya langsung, hubungi layanan darurat setempat atau pergi ke unit gawat darurat. Kamu sedang berada dalam bahaya langsung saat ini?';
    }
    if (RE_HILANG.test(t)) {
      return 'Kedengarannya kamu sedang menanggung sesuatu yang berat. Saat bilang ingin menghilang, maksudmu ingin menjauh sebentar dari masalah, atau kamu sedang merasa tidak aman? Kalau kamu mungkin berada dalam bahaya sekarang, segera dekati orang dewasa yang kamu percaya atau hubungi layanan darurat setempat.';
    }
    if (RE_ROMANTIS.test(t)) {
      return 'Aku AI, jadi nggak bisa menjadi pasangan romantis. Tapi aku tetap bisa ngobrol dengan hangat dan menghargai kamu sebagai pengguna.';
    }
    return '';
  }

    function proses(raw) {
    try {
      const s = rapikan(raw);
      if (!s || s.length > MAKS_PANJANG) return null;
      const t = norm(s);
      if (!t || pertanyaanFaktual(s)) return null;

      const k = konteks(s);
      const jejak = [];
      const jawab = (teks, alasan) => {
        jejak.push('Mengenali maksud pesan: ' + alasan + '.');
        if (k.userTerakhir) jejak.push('Memeriksa pesan sebelumnya agar tidak mengulang pertanyaan dan menjaga kesinambungan.');
        jejak.push('Memilih balasan yang proporsional, menyentuh detail yang relevan, dan memberi ruang untuk giliran berikutnya.');
        return { jawab: teks, via: 'obrolan', jejak };
      };

      // 1. Keselamatan dan batas
      const aman = responsAman(t);
      if (aman) return jawab(aman, 'situasi yang membutuhkan batasan atau dukungan keselamatan');

      // 2. Koreksi dan penutup
      if (RE_KOREKSI_MAKSUD.test(t)) return jawab('Oh, maaf ya, aku salah nangkep. Maksudmu yang bagaimana? Aku coba pahami lagi.', 'koreksi atas salah paham');
      if (RE_KRITIK.test(t)) return jawab('Makasih sudah ngoreksi. Aku periksa lagi ya—bagian mana yang keliru, atau ada konteks yang tadi kulewatkan?', 'kritik terhadap jawaban Nara');
      if (RE_MAAF.test(t) && RE_MAAF_KONTEKS.test(t)) return jawab('Nggak apa-apa kok. Kita lanjut dari sini aja ya.', 'permintaan maaf ringan');
      if (RE_PENUTUP.test(t)) return jawab('Oke, istirahat yang cukup ya. Semoga besok harimu lebih ringan 🌷', 'penutupan obrolan');

      // 3. Sapaan dan basa-basi
      if (RE_SAPAAN.test(t)) return jawab('Haii! Gimana kabarmu hari ini?', 'pembuka obrolan');
      if (RE_LAGI_APA.test(t)) return jawab('Lagi siap nemenin obrolan kamu di sini hehe. Kamu sendiri lagi ngapain?', 'basa-basi yang mengundang percakapan');
      if (RE_MAKAN.test(t)) return jawab('Aku nggak makan karena aku AI hehe. Kamu sendiri udah makan belum?', 'basa-basi dengan kejujuran tentang identitas AI');
      if (RE_GABUT.test(t)) return jawab('Wkwk, lagi nyari kegiatan ya. Ada kejadian random hari ini, atau kita ngobrol topik yang tiba-tiba kepikiran?', 'small talk');

      // 4. Respons pendek
      if (RE_RESPONS_PENDEK.test(t)) {
        if (RE_YAUDAH.test(t)) {
          const topik = k.userTerakhir && potong(k.userTerakhir.t, 65);
          return jawab(
            topik
              ? 'Oke, aku ikutin dulu ya. Kalau soal ' + topik.toLowerCase() + ' tadi masih ada yang kurang cocok, kamu boleh bilang.'
              : 'Oke, aku ikutin. Kalau ada yang sebenarnya kamu pengen ubah, bilang aja ya.',
            'membaca balasan pendek beserta konteksnya'
          );
        }
        if (RE_GAPAPA.test(t) && k.userTerakhir && deteksiEmosi(norm(k.userTerakhir.t))) {
          return jawab('Oke, aku nggak akan maksa kamu cerita. Tapi kalau masih ada yang mengganjal, aku siap dengerin.', 'menerima jawaban sambil memberi ruang');
        }
        if (RE_HMM.test(t)) return jawab('Hmm, lagi mikirin sesuatu ya? Santai aja, kamu bisa cerita kapan pun siap.', 'membaca respons pendek tanpa menekan');
        if (RE_OH.test(t)) return jawab('Hehe, iya. Ada bagian yang masih bikin penasaran atau sudah kebayang?', 'menjaga kesinambungan setelah respons pendek');
        return jawab('Sip. Kalau ada bagian yang belum jelas, tinggal bilang ya.', 'respons singkat dan proporsional');
      }

      // 5. Emosi: perasaan didahulukan, kata tawa tidak otomatis menghapus kemungkinan perasaan serius.
      const emosi = deteksiEmosi(t);
      if (emosi) {
        const r = pembukaEmosi(emosi, s, k);
        if (r) return jawab(r, 'membaca emosi sekaligus detail dan konteks');
      }

      // 6. Keluhan retoris dan cuaca
      if (RE_CUACA.test(t) && RE_CUACA_KONTEKS.test(t)) {
        return jawab('Wah, timing-nya nggak membantu banget ya. Kamu jadi harus nunggu, atau masih bisa lanjut rencana?', 'mengenali keluhan atau sarkasme, bukan pertanyaan ensiklopedis');
      }
      if (RE_HUJAN_SIMPEL.test(t)) return jawab('Wah, hujan ya di tempatmu. Deras nggak? Semoga nggak mengganggu rencanamu.', 'small talk dari situasi sekitar');
      if (RE_BIASA_AJA.test(t)) return jawab('Hari yang biasa aja kadang justru lumayan tenang ya, nggak banyak drama. Ada satu hal kecil yang cukup menyenangkan hari ini?', 'menanggapi kabar biasa tanpa menggurui');

      // 7. Callback kabar yang belum selesai
      if (RE_MEMBAIK.test(t)) {
        const sebelumnya = topikMenggantung(k, ['sakit', 'demam', 'operasi', 'rawat', 'flu', 'pusing']);
        if (sebelumnya && RE_ORANG_SAKIT.test(norm(sebelumnya))) {
          return jawab('Syukurlah, yang tadi sakit sudah mendingan. Kamu sendiri jadi lebih tenang?', 'callback terhadap kabar yang sempat diceritakan');
        }
        return jawab('Syukurlah kalau sekarang sudah mendingan. Semoga terus membaik ya.', 'menanggapi kabar perkembangan');
      }

      // 8. Cerita ringan
      if (RE_CERITA_BARU.test(t)) {
        const detail = potong(s, 88);
        return jawab('Wah, ' + detail.charAt(0).toLowerCase() + detail.slice(1) + '! Gimana ceritanya?', 'berbagi antusiasme pada cerita yang dibagikan');
      }
      if (RE_PERISTIWA.test(t) && RE_PERISTIWA_KATA.test(t)) {
        const detail = potong(s, 90);
        return jawab('Oh, ' + detail.charAt(0).toLowerCase() + detail.slice(1) + '. Kamu sudah cukup siap, atau masih ada yang bikin kepikiran?', 'menanggapi peristiwa yang dibagikan dan membuka ruang cerita');
      }

      // 9. Humor
      if (RE_TAWA.test(t) && RE_LUCU.test(t)) {
        const nama = namaTerakhir(k);
        return jawab('Wkwk, bagian ' + (nama ? nama + ' yang tadi kamu sebut' : 'itu') + ' kayaknya paling nggak terduga. Terus setelah itu gimana?', 'menangkap humor dan detail cerita');
      }

      // 10. Minat lintas topik
      if (RE_ADA_AKU.test(t)) {
        if (RE_GAME.test(t)) return jawab('Oh, lagi bahas game ya! Kamu lagi main yang mana, dan bagian apa yang paling kamu suka?', 'menunjukkan minat pada topik game tanpa berpura-pura bermain');
        if (RE_OLAHRAGA.test(t)) return jawab('Wah, soal olahraga nih. Kamu lagi latihan atau baru selesai pertandingan?', 'menunjukkan minat pada olahraga tanpa mengarang pengalaman');
        if (RE_FILM.test(t)) return jawab('Lagi bahas tontonan ya. Judul apa yang lagi kamu ikuti?', 'menunjukkan minat pada film atau serial');
        if (RE_MUSIK.test(t)) return jawab('Oh, lagi soal musik. Akhir-akhir ini kamu sering dengerin siapa atau lagu apa?', 'menunjukkan minat pada musik');
        if (RE_BAHASA_JP.test(t)) return jawab('Semangat belajarnya! Kamu lagi fokus ke kosakata, tata bahasa, atau latihan memahami percakapan?', 'menunjukkan minat pada belajar bahasa');
        if (RE_SEKOLAH.test(t)) return jawab('Oh, soal sekolah atau praktik ya. Kejadiannya tadi gimana?', 'menanggapi cerita sekolah dan kerja');
        if (RE_CODING.test(t)) return jawab('Wah, lagi ngulik teknologi. Kamu sedang bikin apa sekarang?', 'menunjukkan minat pada teknologi tanpa memalsukan keahlian');
      }

      // 11. Permintaan pendapat yang butuh konteks
      if (RE_MINTA_PENDAPAT.test(t) && k.userTerakhir) {
        return jawab('Dari ceritamu tadi, aku nangkep ada beberapa hal yang lagi kamu pertimbangkan. Yang paling penting buat kamu saat ini apa: hasil jangka pendek, atau dampaknya buat ke depannya?', 'permintaan pendapat yang membutuhkan konteks dan prioritas');
      }

      // 12. Rujukan orang berdasarkan nama
      if (RE_RUJUK_ORANG.test(t) && k.userTerakhir) {
        const nama = namaTerakhir(k);
        if (nama) return jawab('Ini masih soal ' + nama + ' yang tadi kamu ceritain ya? Ada kejadian baru?', 'menyelesaikan rujukan berdasarkan percakapan');
      }

      // 13. Lanjutan cerita
      if (RE_LANJUT.test(t) && k.botTerakhir) {
        return jawab('Hehe, aku masih ngikutin cerita yang tadi. Bagian mana yang pengen kamu lanjutkan?', 'mengelola giliran dan kesinambungan obrolan');
      }

      // Tidak ada aturan obrolan yang cocok: serahkan ke Brain.
      return null;
    } catch (e) {
      // Keselamatan: kalau lapisan obrolan bermasalah, biar Brain yang menangani.
      return null;
    }
  }

  return { proses };
})();
