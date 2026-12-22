/* SAPAAN: sambutan sesuai jam di perangkat (jam lokal HP), dengan suara feminim yang hangat. Tambah kalimat di POOL untuk variasi baru. */
const Sapaan = (() => {
  const POOL = {
    larut: ['Malam-malam gini kok belum tidur? Hehe 🌙', 'Udah lewat tengah malam lho, kamu belum ngantuk? 🌙', 'Masih melek ya? Jangan begadang terus ya 🤍', 'Jam segini lagi mikirin apa? Cerita aja ✨'],
    pagi: ['Pagi~ Udah sarapan belum? 🌸', 'Selamat pagi! Semangat ya hari ini ✨', 'Pagi-pagi udah mau nanya nih? Aku seneng deh 🌷'],
    siang: ['Siang~ Udah makan belum? 🌸', 'Siang-siang gini lagi sibuk atau santai? 🤍', 'Siang! Ada yang mau ditanyain? ✨'],
    sore: ['Sore~ Lagi santai atau masih sibuk? 🌷', 'Sore gini enaknya ngapain ya? Hehe ✨', 'Sore! Ada yang bisa aku bantu? 🌸'],
    malam: ['Malam~ Udah makan malam belum? 🌙', 'Malam ini mau ngobrolin apa? ✨', 'Malam! Mau nanya apa? 🌸'],
    weekend: ['Weekend gini ngapain nih? 🌷', 'Libur ya? Enaknya ngapain ya? ✨', 'Weekend, santai dulu aja ya 🤍'],
    jumat: ['Jumat malam~ Besok libur kan? 🌷'],
  };
  const pick = a => a[Math.floor(Math.random() * a.length)];

  // Kalimat sambutan untuk jam dan hari sekarang di perangkat.
  function kata(d = new Date()) {
    const h = d.getHours(), hari = d.getDay();
    if ((hari === 0 || hari === 6) && Math.random() < 0.5) return pick(POOL.weekend);
    if (hari === 5 && h >= 17 && Math.random() < 0.5) return pick(POOL.jumat);
    if (h < 4 || h >= 22) return pick(POOL.larut);
    if (h < 11) return pick(POOL.pagi);
    if (h < 15) return pick(POOL.siang);
    if (h < 18) return pick(POOL.sore);
    return pick(POOL.malam);
  }
  return { kata };
})();
