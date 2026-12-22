/* LOGIKA: soal hitung dengan nilai bernama, misalnya
   "Jika apel = 12, dan jeruk = 17, tiga apel + 4 jeruk hasilnya?"
   Versi ini menambah dukungan:
   - persen   ("20% dari 50" = 10, "persen" sebagai kata juga dikenali)
   - pangkat  ("2^3", "2 pangkat 3", "2 dipangkatkan 3")
   - perkalian implisit dengan kurung ("2(3+4)", "(3+4)(5+6)")
   - skala besar: ribu, juta, miliar, triliun (dan varian ejaannya)
   - kata satuan/mata uang (rp, dolar, ekor, orang, lembar, ...) diabaikan
   Nilai yang sudah disebut diingat selama halaman terbuka (maks 100 entri).
   Kalau ada kata yang tidak dikenal, Nara tidak menebak. */
const Logika = (() => {
  const nilai = new Map(); // nama -> angka, diingat selama halaman terbuka

  const SATUAN = { nol: 0, kosong: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9 };
  const SKALA = { ribu: 1e3, juta: 1e6, miliar: 1e9, milyar: 1e9, triliun: 1e12, trilyun: 1e12 };
  const BILANGAN = new Set([
    ...Object.keys(SATUAN), ...Object.keys(SKALA),
    'sepuluh', 'sebelas', 'seratus',
    'seribu', 'sejuta', 'semiliar', 'semilyar', 'setriliun', 'setrilyun',
    'belas', 'puluh', 'ratus',
  ]);
  const OPERATOR = new Map(Object.entries({
    tambah: '+', ditambah: '+', ditambahkan: '+', plus: '+',
    kurang: '-', dikurangi: '-', dikurangkan: '-', minus: '-',
    kali: '*', dikali: '*', dikalikan: '*', kalikan: '*',
    bagi: '/', dibagi: '/', dibagikan: '/',
    pangkat: '^', dipangkatkan: '^',
  }));
  const SIMBOL = new Map(Object.entries({
    '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '×': '*', '/': '/', '÷': '/',
    '(': '(', ')': ')', '^': '^', '%': '%',
  }));
  // Kata yang tidak ikut dihitung (pengantar, satuan, mata uang, dll).
  const ABAIKAN = new Set((
    'jika kalau bila misal misalkan misalnya andaikan anggap diketahui maka ' +
    'berapa berapakah hasil hasilnya jawab jawabannya hitung hitunglah tolong coba ' +
    'tentukan nilai nilainya total totalnya jumlah jumlahnya harga biaya ' +
    'adalah sama dengan itu ya dong deh sih lalu kemudian terus ' +
    'buah biji butir ekor orang unit lembar helai keping koin ' +
    'semua seluruhnya keseluruhan ' +
    'rp rupiah dolar dollar usd idr sen ' +
    'kali ini tersebut bahwa agar supaya pada terhadap'
  ).split(/\s+/).filter(Boolean));

  const NW = '(?:' + [...BILANGAN].sort((a, b) => b.length - a.length).join('|') + ')';
  const NUM = '(?:-?\\d+(?:[.,]\\d+)*|' + NW + '(?:\\s+' + NW + ')*)';
  // [jumlah] nama = angka. Contoh: "apel = 12", "jeruk adalah tujuh belas", "3 apel = 36".
  const DEF = new RegExp('(?:(' + NUM + ')\\s+)?\\b([a-z]+)\\s*(=|adalah|sama dengan|bernilai|senilai|seharga)\\s*(' + NUM + ')(?![a-z\\d])', 'g');
  const TOKEN = /\d+(?:[.,]\d+)*|[a-z]+|[+\-−–*\/×÷()^%]/g;

  const fmt = n => n.toLocaleString('id-ID', { maximumFractionDigits: 6 });

  // "dua puluh lima" -> 25, "tiga ribu lima ratus" -> 3500, "semiliar" -> 1e9
  function bilangan(kata) {
    let total = 0, kecil = 0, n = 0;
    for (const w of kata) {
      if (SATUAN[w] !== undefined) n += SATUAN[w];
      else if (w === 'sepuluh') kecil += 10;
      else if (w === 'sebelas') kecil += 11;
      else if (w === 'seratus') kecil += 100;
      else if (w === 'belas') { kecil += (n || 1) + 10; n = 0; }
      else if (w === 'puluh') { kecil += (n || 1) * 10; n = 0; }
      else if (w === 'ratus') { kecil += (n || 1) * 100; n = 0; }
      else if (w.startsWith('se') && SKALA[w.slice(2)]) {
        // se + skala, mis. "seribu" = 1000, "sejuta" = 1e6
        total += SKALA[w.slice(2)]; kecil = n = 0;
      } else if (SKALA[w]) {
        // <angka> + skala, mis. "dua juta" = 2e6
        total += ((kecil + n) || 1) * SKALA[w]; kecil = n = 0;
      }
    }
    return total + kecil + n;
  }
  // "12" -> 12, "1,5" -> 1.5, "12.000" -> 12000 (titik tiga angka = pemisah ribuan)
  const angka = t => {
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
    return parseFloat(t.replace(',', '.'));
  };
  const bacaAngka = t => /^-?\d/.test(t) ? angka(t) : bilangan(t.trim().split(/\s+/));

  const PRI = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };
  const TAMPIL = { '+': '+', '-': '-', '*': '×', '/': '÷', '^': '^' };
  const jalan = (n, f) => { f(n); if (n.l) jalan(n.l, f); if (n.r) jalan(n.r, f); };

  function proses(s) {
    // 1. Definisi nilai. Yang cocok dibuang dari teks, sisanya jadi hitungan.
    const baru = new Map();
    const sisa = s.replace(DEF, (utuh, jml, nama, tanda, teks) => {
      if (BILANGAN.has(nama) || ABAIKAN.has(nama) || OPERATOR.has(nama) || nama === 'dan') return utuh;
      let v = bacaAngka(teks);
      if (jml) { const j = bacaAngka(jml); if (!j) return utuh; v /= j; }
      if (!Number.isFinite(v)) return utuh;
      baru.set(nama, v);
      return ' ';
    });
    // Soal yang menyebut nilainya sendiri dihitung dari nilai itu saja.
    const peta = baru.size ? new Map(baru) : new Map(nilai);
    const simpan = () => {
      for (const [k, v] of baru) nilai.set(k, v);
      while (nilai.size > 100) nilai.delete(nilai.keys().next().value);
    };

    // 2. Pecah sisanya jadi potongan: angka, nama, tanda. Kata yang tidak dikenal dikumpulkan di "asing".
    const tok = [], asing = [];
    let kata = [], adaPersen = false;
    const tutup = () => { if (kata.length) { tok.push({ t: 'n', v: bilangan(kata) }); kata = []; } };
    for (const w of sisa.match(TOKEN) || []) {
      if (BILANGAN.has(w)) { kata.push(w); continue; }
      tutup();
      if (/^\d/.test(w)) tok.push({ t: 'n', v: angka(w) });
      else if (SIMBOL.has(w)) {
        const o = SIMBOL.get(w);
        if (o === '%') {
          // Postfix: bagi angka sebelumnya dengan 100.
          const prev = tok[tok.length - 1];
          if (prev && prev.t === 'n') { prev.v /= 100; adaPersen = true; continue; }
          asing.push('%'); continue;
        }
        tok.push({ t: 'o', o });
      }
      else if (OPERATOR.has(w)) tok.push({ t: 'o', o: OPERATOR.get(w) });
      else if (w === 'dan') tok.push({ t: 'dan' });
      else if (w === 'persen') {
        const prev = tok[tok.length - 1];
        if (prev && prev.t === 'n') { prev.v /= 100; adaPersen = true; continue; }
        asing.push(w);
      }
      else if (w === 'dari' && adaPersen) tok.push({ t: 'o', o: '*' });
      else if (ABAIKAN.has(w)) continue;
      else if (w === 'dari') continue; // "dari" tanpa persen: diabaikan
      else if (peta.has(w)) tok.push({ t: 'v', nama: w });
      else if (w === 'x') tok.push({ t: 'o', o: '*' });
      else asing.push(w);
    }
    tutup();
    // "dan" di antara dua suku dibaca tambah, selain itu dibuang.
    for (let i = 0; i < tok.length; i++) {
      if (tok[i].t !== 'dan') continue;
      const a = tok[i - 1], b = tok[i + 1];
      const kiri = a && (a.t === 'n' || a.t === 'v' || a.o === ')');
      const kanan = b && (b.t === 'n' || b.t === 'v' || b.o === '(');
      if (kiri && kanan) tok[i] = { t: 'o', o: '+', dan: true };
      else tok.splice(i--, 1);
    }

    const adaOp = tok.some(x => x.t === 'o' && !x.dan);
    const adaAngka = tok.some(x => x.t === 'n');
    const adaJumlah = tok.some((x, i) => x.t === 'n' && tok[i + 1] && tok[i + 1].t === 'v');
    const konteks = baru.size > 0 || tok.some(x => x.t === 'v');

    // Hanya definisi, misalnya "apel = 12" atau "apel adalah 12": dicatat saja.
    if (baru.size && !tok.length && !asing.length) {
      simpan();
      const daftar = [...baru].map(([k, v]) => k + ' = ' + fmt(v)).join(', ');
      return { jenis: 'catat', daftar, langkah: ['Mencatat nilai: ' + daftar + '.'] };
    }
    // Ada kata yang nilainya belum diketahui: tanya, jangan menebak.
    if (asing.length) {
      if (!konteks || !(adaOp || adaAngka) || asing.length > 2) return null;
      simpan();
      return { jenis: 'hilang', nama: asing[0], langkah: ['Nilai ' + asing.join(' dan ') + ' belum diketahui.'] };
    }
    // Harus benar-benar hitungan: ada tanda hitung atau "3 apel". Tanpa nama, perlu dua angka.
    if (!(adaOp || adaJumlah)) return null;
    if (!konteks && tok.filter(x => x.t === 'n').length < 2) return null;

    // 3. Susun pohon hitungan (pangkat > kali/bagi > tambah/kurang), lalu hitung.
    let i = 0;
    const op = (...os) => tok[i] && tok[i].t === 'o' && os.includes(tok[i].o);
    const faktor = () => {
      const x = tok[i++];
      if (!x) throw new SyntaxError('habis');
      if (x.t === 'o' && x.o === '-') return { o: 'neg', l: faktor() };
      if (x.t === 'o' && x.o === '(') { const e = jumlahan(); if (!op(')')) throw new SyntaxError('kurung'); i++; return e; }
      if (x.t === 'n') return tok[i] && tok[i].t === 'v' ? { jml: x.v, nama: tok[i++].nama } : { v: x.v };
      if (x.t === 'v') return { nama: x.nama };
      throw new SyntaxError('urutan');
    };
    const pangkat = () => {
      const l = faktor();
      if (op('^')) { i++; return { o: '^', l, r: pangkat() }; } // kanan-asosiatif
      return l;
    };
    const perkalian = () => {
      let l = pangkat();
      while (true) {
        if (op('*', '/')) {
          const o = tok[i++].o;
          l = { o, l, r: pangkat() };
        } else if (tok[i] && tok[i].t === 'o' && tok[i].o === '(') {
          // Perkalian implisit: "2(3+4)" atau "(3+4)(5+6)".
          l = { o: '*', l, r: pangkat() };
        } else break;
      }
      return l;
    };
    const jumlahan = () => {
      let l = perkalian();
      while (op('+', '-')) {
        const o = tok[i++].o;
        l = { o, l, r: perkalian() };
      }
      return l;
    };

    const hitung = n => {
      if (n.o === 'neg') return -hitung(n.l);
      if (n.o) {
        const a = hitung(n.l), b = hitung(n.r);
        if (n.o === '/' && b === 0) throw new RangeError('nol');
        if (n.o === '^') return Math.pow(a, b);
        return n.o === '+' ? a + b : n.o === '-' ? a - b : n.o === '*' ? a * b : a / b;
      }
      return n.nama !== undefined ? peta.get(n.nama) * (n.jml === undefined ? 1 : n.jml) : n.v;
    };
    // Tampilkan hitungan yang sudah diganti nilainya, mis. "3 × 12 + 4 × 17".
    const teks = (n, induk = 0, kanan = false) => {
      if (n.o === 'neg') return '-' + teks(n.l, 3);
      if (n.o) {
        const p = PRI[n.o];
        const t = teks(n.l, p) + ' ' + TAMPIL[n.o] + ' ' + teks(n.r, p, true);
        // ^ kanan-asosiatif: tidak perlu kurung di kanan.
        return p < induk || (p === induk && kanan && (n.o === '-' || n.o === '/')) ? '(' + t + ')' : t;
      }
      if (n.nama === undefined) return fmt(n.v);
      const nil = fmt(peta.get(n.nama));
      if (n.jml === undefined) return nil;
      return induk >= 2 ? '(' + fmt(n.jml) + ' × ' + nil + ')' : fmt(n.jml) + ' × ' + nil;
    };
    // Nilai tiap suku di tingkat paling atas, mis. 36 dan 68.
    const suku = (n, tanda = 1, out = []) => {
      if (n.o === '+' || n.o === '-') { suku(n.l, tanda, out); suku(n.r, n.o === '-' ? -tanda : tanda, out); }
      else out.push(tanda * hitung(n));
      return out;
    };

    try {
      const ast = jumlahan();
      if (i < tok.length) throw new SyntaxError('sisa');
      const hasil = hitung(ast);
      if (!Number.isFinite(hasil)) return null;
      const tahap2 = ast.o === '+' || ast.o === '-'
        ? suku(ast).map((v, k) => k === 0 ? fmt(v) : (v < 0 ? ' - ' + fmt(-v) : ' + ' + fmt(v))).join('')
        : '';
      const rumus = [teks(ast), tahap2, fmt(hasil)].filter((x, k, a) => x && x !== a[k - 1]).join(' = ');

      const dipakai = [], jumlahnya = [];
      jalan(ast, n => {
        if (n.nama !== undefined) {
          if (!dipakai.includes(n.nama)) dipakai.push(n.nama);
          if (n.jml !== undefined) jumlahnya.push(n);
        }
      });
      const langkah = [];
      if (dipakai.length) langkah.push('Nilai: ' + dipakai.map(k => k + ' = ' + fmt(peta.get(k))).join(', ') + '.');
      for (const q of jumlahnya) {
        langkah.push(fmt(q.jml) + ' ' + q.nama + ' = ' + fmt(q.jml) + ' × ' + fmt(peta.get(q.nama)) + ' = ' + fmt(q.jml * peta.get(q.nama)) + '.');
      }
      langkah.push('Hitung: ' + rumus + '.');
      simpan();
      return { jenis: 'hasil', angka: fmt(hasil), rumus, langkah };
    } catch (e) {
      if (e instanceof RangeError) { simpan(); return { jenis: 'nol', langkah: ['Ada pembagian dengan nol, jadi tidak bisa dihitung.'] }; }
      return null;
    }
  }

  // Kembalinya null berarti "ini bukan soal hitung", jadi Nara lanjut mencari jawaban di tempat lain.
  function selesaikan(mentah) {
    try { return proses(String(mentah).toLowerCase()); } catch (e) { return null; }
  }

  return { selesaikan };
})();
