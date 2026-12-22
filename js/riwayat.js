/* RIWAYAT: menyimpan chat di perangkat (localStorage, tetap ada setelah aplikasi ditutup).
   Satu daftar ringkas (judul, waktu) dan satu kunci per chat, jadi menambah pesan hanya menulis chat yang aktif.
   Tiap chat membawa pesan, topik terakhir (konteks), dan berkas yang dibaca (hasil foto dan dokumen). */
const Riwayat = (() => {
  const IDX = 'nara-riwayat-idx-v1', CHAT = 'nara-chat-v1-', BERKAS = 'nara-berkas-v1-';
  const MAKS = { chat: 60, pesan: 400, teks: 20000 };
  const baca = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch (e) { return def; } };
  const hapusKunci = k => { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } };
  let penuh = false;
  function tulis(k, v) {
    const s = JSON.stringify(v);
    for (let coba = 0; coba < 4; coba++) {
      try { localStorage.setItem(k, s); penuh = false; return true; } catch (e) {
        // Penyimpanan penuh: buang chat paling lama yang bukan chat aktif, lalu coba lagi.
        const lama = idx.chats.filter(c => c.id !== idx.aktif).sort((a, b) => a.diubah - b.diubah)[0];
        if (!lama) break;
        buang(lama.id, false);
      }
    }
    penuh = true;
    return false;
  }

  let idx = baca(IDX, null);
  if (!idx || !Array.isArray(idx.chats)) idx = { aktif: null, chats: [] };
  const simpanIdx = () => tulis(IDX, idx);
  const buatId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const meta = id => idx.chats.find(c => c.id === id);

  function buang(id, simpan = true) {
    idx.chats = idx.chats.filter(c => c.id !== id);
    hapusKunci(CHAT + id); hapusKunci(BERKAS + id);
    if (idx.aktif === id) idx.aktif = null;
    if (simpan) simpanIdx();
  }

  function baru() {
    const id = buatId();
    idx.chats.unshift({ id, judul: 'Chat baru', dibuat: Date.now(), diubah: Date.now(), jumlah: 0 });
    if (idx.chats.length > MAKS.chat) idx.chats.filter(c => c.id !== id).sort((a, b) => a.diubah - b.diubah).slice(0, idx.chats.length - MAKS.chat).forEach(c => buang(c.id, false));
    idx.aktif = id;
    simpanIdx();
    return id;
  }

  // Chat aktif. Kalau belum ada, dibuat satu. Chat kosong yang lama dipakai ulang supaya daftar tidak penuh "Chat baru".
  function aktif() {
    if (!idx.aktif || !meta(idx.aktif)) { const kosong = idx.chats.find(c => !c.jumlah); if (kosong) { idx.aktif = kosong.id; simpanIdx(); } else baru(); }
    return idx.aktif;
  }
  const pesan = (id = aktif()) => baca(CHAT + id, { pesan: [], fokus: null }).pesan || [];
  const fokus = (id = aktif()) => baca(CHAT + id, { fokus: null }).fokus || null;
  const berkas = (id = aktif()) => baca(BERKAS + id, null);

  function tambah(role, teks, via, jejak, ekstra) {
    const id = aktif(), c = baca(CHAT + id, { pesan: [], fokus: null }), m = meta(id);
    const pesanBaru = { r: role, t: String(teks).slice(0, MAKS.teks), via: via || '', jejak: (jejak || []).slice(0, 40).map(x => String(x).slice(0, 300)), w: Date.now() };
    if (ekstra && typeof ekstra === 'object') pesanBaru.x = { v: String(ekstra.v || '').slice(0, 4), l: ekstra.l, y: typeof ekstra.y === 'number' ? Math.round(ekstra.y * 100) / 100 : null };
    c.pesan.push(pesanBaru);
    if (c.pesan.length > MAKS.pesan) c.pesan = c.pesan.slice(-MAKS.pesan);
    m.jumlah = c.pesan.length; m.diubah = Date.now();
    if (m.judul === 'Chat baru' && role === 'user') m.judul = String(teks).replace(/^📎\s*/, 'Berkas: ').replace(/\s+/g, ' ').trim().slice(0, 42) || 'Chat baru';
    const ok = tulis(CHAT + id, c);
    simpanIdx();
    return ok;
  }
  function simpanFokus(f) {
    const id = aktif(), c = baca(CHAT + id, { pesan: [], fokus: null });
    c.fokus = f || null;
    tulis(CHAT + id, c);
  }
  function simpanBerkas(o) {
    const id = aktif(), kosong = !o || (!(o.foto || []).length && !(o.dokumen || []).length);
    if (kosong) { hapusKunci(BERKAS + id); return true; }
    return tulis(BERKAS + id, o);
  }

  const pilih = id => { if (meta(id)) { idx.aktif = id; simpanIdx(); } };
  const hapus = id => { buang(id); };
  const hapusSemua = () => { idx.chats.slice().forEach(c => buang(c.id, false)); idx.aktif = null; simpanIdx(); };
  const daftar = () => idx.chats.slice().sort((a, b) => b.diubah - a.diubah).map(c => ({ ...c, aktif: c.id === idx.aktif }));

  return { aktif, baru, pilih, hapus, hapusSemua, daftar, pesan, fokus, berkas, tambah, simpanFokus, simpanBerkas, penuh: () => penuh };
})();
