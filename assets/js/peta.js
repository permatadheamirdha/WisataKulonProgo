/* peta.js — tiga pertanyaan: destinasi mana yang unggul, mana yang perlu perhatian, dan rute mana yang bisa dijalani.
 * Data: data/potensi.js (dibangun pipeline/build_potensi.py) */
(() => {
  "use strict";
  const P = window.POTENSI, M = P.meta, D = P.destinasi, byId = Object.fromEntries(D.map(d => [d.id, d]));
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const des = (n, k) => n.toLocaleString("id-ID", { minimumFractionDigits: k, maximumFractionDigits: k });
  const rp = n => n ? "Rp" + Math.round(n).toLocaleString("id-ID") : "Gratis";
  const jam = m => m >= 1439 ? "24.00" : String(Math.floor(m / 60)).padStart(2, "0") + "." + String(m % 60).padStart(2, "0");
  const lama = m => { m = Math.round(m); const j = Math.floor(m / 60); return (j ? j + " jam " : "") + (m % 60 || !j ? m % 60 + " menit" : ""); };
  const ik = n => `<i class="bi bi-${n}" aria-hidden="true"></i>`;
  const balik = L => L.map(c => [c[1], c[0]]);

  // Lima kategori sesuai database
  const KAT = {
    "Wisata Alam": ["#4c7a48", "tree"], "Wisata Alam-Buatan": ["#4a7d8f", "water"], "Agrowisata": ["#a37b22", "flower2"],
    "Religi dan Budaya": ["#75604f", "bank"], "Akomodasi dan Rekreasi": ["#a85c3f", "house-door"]
  };

  // Masalah yang terbaca dari data. Ubah batasnya di sini.
  const BATAS = { ulasan: 100, ratingBagus: 4.5, ratingRendah: 4.3, menitJauh: 55 };
  const hariKosong = d => d.hari.every(h => h === null);
  const kurang = d => [!d.rating && "rating", d.buka === null && "jam buka", hariKosong(d) && "hari buka"].filter(Boolean);
  const MASALAH = [
    { id: "dikenal", nama: "Bagus, tetapi belum banyak dikenal", uji: d => d.rating >= BATAS.ratingBagus && d.ulasan < BATAS.ulasan,
      ket: `Rating ${des(BATAS.ratingBagus, 1)} ke atas, ulasannya kurang dari ${BATAS.ulasan}.`, saran: "Yang bisa dibantu: promosi dan papan penunjuk arah.",
      kanan: d => `${d.ulasan} ulasan`, catatan: d => `Penilaian pengunjung bagus, tetapi baru ada ${d.ulasan} ulasan.` },
    { id: "ramai", nama: "Ramai, tetapi penilaiannya lebih rendah", uji: d => d.rating && d.rating <= BATAS.ratingRendah && d.ulasan >= BATAS.ulasan,
      ket: `Ulasannya ${BATAS.ulasan} atau lebih, rating ${des(BATAS.ratingRendah, 1)} ke bawah.`, saran: "Yang bisa dibantu: cek kebersihan, fasilitas, dan pelayanan di lokasi.",
      kanan: d => `Rating ${des(d.rating, 1)}`, catatan: d => `Banyak dikunjungi, tetapi ratingnya ${des(d.rating, 1)}, lebih rendah dari kebanyakan destinasi.` },
    { id: "jauh", nama: "Jauh dijangkau wisatawan", uji: d => d.waktu >= BATAS.menitJauh,
      ket: `Perjalanan dari ${M.awal.nama} ${BATAS.menitJauh} menit atau lebih.`, saran: "Yang bisa dibantu: perbaikan jalan, penunjuk arah, dan angkutan wisata.",
      kanan: d => lama(d.waktu), catatan: d => `Perjalanan dari ${M.awal.nama} sekitar ${lama(d.waktu)}.` },
    { id: "data", nama: "Informasinya belum lengkap", uji: d => kurang(d).length > 0,
      ket: "Jam buka, hari buka, atau rating belum tercatat.", saran: "Yang bisa dibantu: pendataan oleh kalurahan bersama pengelola.",
      kanan: () => "", catatan: d => `Belum tercatat: ${kurang(d).join(", ")}.` }
  ];

  const namaRute = k => {                                     // nama kelompok: kalurahan yang paling banyak destinasinya
    const h = {}; D.filter(d => d.klaster === k).forEach(d => { h[d.kalurahan] = (h[d.kalurahan] || 0) + 1; });
    return Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]).join(" dan ");
  };
  const RUTE = [...new Set(P.paket.map(p => p.klaster))].map(k => ({ k, nama: namaRute(k), terbaik: Math.min(...D.filter(d => d.klaster === k).map(d => d.rank)) })).sort((a, b) => a.terbaik - b.terbaik);

  const st = { tab: "destinasi", kategori: "", kapanewon: "", cari: "", semua: false, masalah: null, rute: null, lama: "H", pilih: null, dariTugu: false };
  const lolos = d => (!st.kategori || d.kategori === st.kategori) && (!st.kapanewon || d.kapanewon === st.kapanewon) && (!st.cari || (d.nama + " " + d.kalurahan).toLowerCase().includes(st.cari));
  const masalahAktif = () => MASALAH.find(m => m.id === st.masalah);
  const paket = k => P.paket.find(p => p.klaster === k && p.lama === st.lama);

  /* ---------- Peta ---------- */
  const peta = L.map("peta", { zoomControl: false, zoomSnap: .25, minZoom: 9, maxZoom: 18 });
  L.control.zoom({ position: "topright", zoomInTitle: "Perbesar", zoomOutTitle: "Perkecil" }).addTo(peta);
  L.control.scale({ imperial: false, position: "bottomright" }).addTo(peta);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Batas: RBI' }).addTo(peta);
  const cincin = (P.kawasan.type === "Polygon" ? [P.kawasan.coordinates] : P.kawasan.coordinates).map(p => balik(p[0]));
  L.polygon([[[-60, 60], [-60, 160], [40, 160], [40, 60]], ...cincin], { stroke: false, fillColor: "#fff", fillOpacity: .36, interactive: false }).addTo(peta);
  L.geoJSON(P.kalurahan, { interactive: false, style: { color: "#6d7f66", weight: 1, opacity: .6, dashArray: "3 4", fill: false } }).addTo(peta);
  const kawasan = L.geoJSON(P.kapanewon, { interactive: false, style: { color: "#3f5640", weight: 2, opacity: .85, fill: false } }).addTo(peta).getBounds();
  const titik = {};                                          // id -> elemen titik, untuk disorot dari daftar
  const lapTitik = L.layerGroup().addTo(peta), lapGaris = L.layerGroup().addTo(peta);

  // Hanya permintaan terakhir yang dijalankan, setelah animasi zoom selesai (Leaflet mengabaikan perintah selama animasi)
  let tunda = 0, terakhir = kawasan;
  // Bagian peta yang tidak tertutup panel kaca
  const ruang = () => {
    const k = $("#kiri"), atas = $("header").offsetHeight + 34;
    if (ponsel()) return { paddingTopLeft: [20, atas], paddingBottomRight: [20, 92] };
    return { paddingTopLeft: k.classList.contains("lipat") ? [26, atas] : [k.offsetWidth + 40, 26], paddingBottomRight: [62, st.dariTugu ? 245 : 30] };
  };
  const muatkan = b => {
    terakhir = b;
    clearTimeout(tunda);
    tunda = setTimeout(() => peta._animatingZoom ? muatkan(b) : peta.fitBounds(b, { ...ruang(), maxZoom: 15 }), 60);
  };
  const batasTitik = A => L.latLngBounds(A.map(d => [d.lat, d.lon])).pad(.15);

  function titikTampil() {
    if (st.tab === "rute") return st.rute ? paket(st.rute).ids.map(i => byId[i]) : D;
    const m = masalahAktif();
    return D.filter(d => lolos(d) && (st.tab !== "masalah" || (m ? m.uji(d) : MASALAH.some(x => x.uji(d)))));
  }
  function gambarPeta() {
    lapTitik.clearLayers(); lapGaris.clearLayers(); for (const k in titik) delete titik[k];
    const A = titikTampil(), urut = st.tab === "rute" && st.rute ? paket(st.rute).ids : [];
    if (st.pilih && !A.includes(byId[st.pilih])) A.push(byId[st.pilih]);
    for (const d of A) {
      const n = urut.indexOf(d.id), r = n >= 0 ? 28 : 25;
      const m = L.marker([d.lat, d.lon], { alt: d.nama, riseOnHover: true, zIndexOffset: st.pilih === d.id ? 2000 : 0,
        icon: L.divIcon({ className: "titik" + (st.pilih === d.id ? " pilih" : ""), html: `<span>${n >= 0 ? n + 1 : ik(KAT[d.kategori][1])}</span>`, iconSize: [r, r] }) })
        .bindTooltip(esc(d.nama), { direction: "top", offset: [0, -12] }).on("click", () => buka(d.id)).addTo(lapTitik);
      m.on("mouseover mouseout", e => { const b = $(`#isi [data-id="${d.id}"]`); if (b) b.classList.toggle("sorot", e.type === "mouseover"); });
      titik[d.id] = m.getElement();
      titik[d.id].style.setProperty("--w", n >= 0 ? "#9a5b35" : KAT[d.kategori][0]);
    }
    const garis = g => { L.polyline(g, { color: "#fff", weight: 8, opacity: .9, interactive: false }).addTo(lapGaris); L.polyline(g, { color: "#9a5b35", weight: 4, interactive: false }).addTo(lapGaris); };
    if (urut.length) garis(balik(paket(st.rute).garis));
    if (st.pilih && st.dariTugu) {
      garis(balik(P.rute[st.pilih]));
      L.circleMarker([M.awal.lat, M.awal.lon], { radius: 7, color: "#fff", weight: 2, fillColor: "#9a5b35", fillOpacity: 1 }).bindTooltip(M.awal.nama, { permanent: true, direction: "top", offset: [0, -6] }).addTo(lapGaris);
    }
  }

  /* ---------- Panel ---------- */
  const baris = (d, no, kanan) => `<li><button class="baris" data-id="${d.id}"><span class="no">${no}</span><span><b>${esc(d.nama)}</b><small>${esc(d.kategori)} · ${esc(d.kalurahan)}</small></span><span class="kanan">${kanan}</span></button></li>`;
  const ratingPendek = d => d.rating ? `${des(d.rating, 1)} ${ik("star-fill")}` : "";

  function isiDestinasi() {
    const A = D.filter(lolos), n = st.semua || st.cari ? A.length : 10, saring = st.kategori || st.kapanewon || st.cari;
    if (!A.length) return `<p class="ket">Tidak ada destinasi yang cocok. Coba ubah pilihan di atas.</p>`;
    return `<h2>${saring ? `${A.length} destinasi ditemukan` : "Destinasi yang paling berpotensi"}</h2><p class="ket">Urut dari yang mudah dijangkau, murah, dan disukai pengunjung.</p>
      <ol>${A.slice(0, n).map(d => baris(d, d.rank, ratingPendek(d))).join("")}</ol>${A.length > n || st.semua && A.length > 10 ? `<button class="lagi" data-semua>${st.semua ? "Tampilkan lebih sedikit" : `Tampilkan semua ${A.length} destinasi`}</button>` : ""}`;
  }
  function isiMasalah() {
    const m = masalahAktif(), A = D.filter(lolos);
    if (m) {
      const B = A.filter(m.uji);
      return `<button class="kembali" data-kembali>${ik("arrow-left")} Semua masalah</button><h2>${m.nama}</h2><p class="ket">${m.ket}</p><p class="saran">${m.saran}</p>
        ${B.length ? `<ol>${B.map((d, i) => baris(d, i + 1, m.id === "data" ? kurang(d).join("<br>") : m.kanan(d))).join("")}</ol>` : `<p class="ket">Tidak ada destinasi dengan masalah ini pada pilihan sekarang.</p>`}`;
    }
    const n = A.filter(d => MASALAH.some(x => x.uji(d))).length;
    return `<h2>${n} dari ${A.length} destinasi perlu perhatian</h2><p class="ket">Satu destinasi bisa punya lebih dari satu masalah. Pilih salah satu untuk melihat daftarnya.</p>
      ${MASALAH.map(x => `<button class="masalah" data-masalah="${x.id}"><b>${A.filter(x.uji).length}</b><span><strong>${x.nama}</strong><span>${x.ket}</span></span>${ik("chevron-right")}</button>`).join("")}`;
  }
  const pilihLama = () => `<div class="lama"><button data-lama="H" aria-pressed="${st.lama === "H"}">Setengah hari</button><button data-lama="S" aria-pressed="${st.lama === "S"}">Sehari</button></div>`;
  function isiRute() {
    if (!st.rute) return `<h2>Rute wisata yang searah</h2><p class="ket">Destinasi yang berdekatan, supaya bisa dikunjungi sekali jalan.</p>${pilihLama()}
      <ol>${RUTE.map(r => { const p = paket(r.k); return `<li><button class="baris" data-rute="${r.k}"><span>${ik("signpost-split")}</span><span><b>${esc(r.nama)}</b><small>${p.ids.length} destinasi, ${des(p.km, 1)} km</small></span><span class="kanan">${ik("chevron-right")}</span></button></li>`; }).join("")}</ol>`;
    const p = paket(st.rute), s = p.ids.map(i => byId[i]), t = s.map(d => d.lat + "," + d.lon);
    return `<button class="kembali" data-kembali>${ik("arrow-left")} Semua rute</button><h2>${esc(namaRute(st.rute))}</h2>
      <p class="ket">Sekitar ${lama(p.menit)} untuk ${s.length} destinasi. Jarak antardestinasi ${des(p.km, 1)} km, tiket masuk ${p.tiket ? rp(p.tiket) + " per orang" : "gratis"}.</p>${pilihLama()}
      <ol>${s.map((d, i) => `<li><button class="henti" data-id="${d.id}"><i>${i + 1}</i><time>${jam(p.tiba[i])}</time><b>${esc(d.nama)}</b></button></li>`).join("")}</ol>
      <p class="ket" style="margin-top:12px">Perkiraan ${M.kunjungan} menit di setiap tempat. Perjalanan dari ${M.awal.nama} ke tempat pertama sekitar ${lama(s[0].waktu)}, belum termasuk.</p>
      <a class="tombol utama" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${t[t.length - 1]}&waypoints=${encodeURIComponent(t.slice(0, -1).join("|"))}">Buka di Google Maps</a>`;
  }
  function isiRincian(d) {
    const H = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"], ttp = H.filter((_, i) => d.hari[i] === false);
    const buka = d.buka === null ? "Belum tercatat" : (d.buka === 0 && d.tutup >= 1439 ? "24 jam" : `${jam(d.buka)}–${jam(d.tutup)}`) + (ttp.length ? `, ${ttp.join(", ")} tutup` : "");
    const f = (i, a, b) => `<li>${ik(i)}<span>${a}</span><div>${b}</div></li>`, c = MASALAH.filter(m => m.uji(d));
    return `<button class="kembali" data-kembali>${ik("arrow-left")} Kembali</button><h2>${esc(d.nama)}</h2><p class="ket">${esc(d.kategori)} di ${esc(d.kalurahan)}, ${esc(d.kapanewon)}</p>
      <p style="font-size:.92rem">${esc(d.deskripsi)}</p>
      <ul class="fakta">${f("award", "Peringkat", `${d.rank} dari ${D.length} destinasi`)}${f("star", "Rating", d.rating ? `${des(d.rating, 1)} dari ${d.ulasan.toLocaleString("id-ID")} ulasan` : "Belum ada")}${f("ticket-perforated", "Tiket masuk", rp(d.tiket))}${f("wallet2", "Biaya", `${rp(d.biaya)} per orang`)}${f("clock", "Jam buka", buka)}${f("signpost", "Dari Tugu", `${des(d.jarak, 1)} km, sekitar ${lama(d.waktu)}`)}</ul>
      ${c.length ? `<h3>Perlu perhatian</h3><ul class="catatan">${c.map(m => `<li>${m.catatan(d)}</li>`).join("")}</ul>` : ""}
      <a class="tombol utama" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lon}">Buka di Google Maps</a>
      <button class="tombol" data-tugu>${st.dariTugu ? "Sembunyikan rute" : `Lihat rute dari ${M.awal.nama}`}</button>`;
  }
  let halaman = "";
  const gerak = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  function gambarPanel(atas) {
    const panel = $("#panel"), dulu = panel.offsetHeight;
    $("#saring").hidden = st.tab === "rute" || !!st.pilih;
    $("#isi").innerHTML = st.pilih ? isiRincian(byId[st.pilih]) : { destinasi: isiDestinasi, masalah: isiMasalah, rute: isiRute }[st.tab]();
    $$("#tab button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tab === st.tab));
    $("#tab").style.setProperty("--i", ["destinasi", "masalah", "rute"].indexOf(st.tab));
    $("#legenda").hidden = !!st.rute;
    $$("#legenda button").forEach(b => b.setAttribute("aria-pressed", b.dataset.kat === st.kategori));
    if (atas) $("#isi").scrollTop = 0;
    // Tinggi panel mengikuti isi dengan halus; isi baru muncul perlahan hanya saat pindah halaman
    const kini = panel.offsetHeight, h = [st.tab, st.masalah, st.rute, st.pilih].join();
    if (gerak && !ponsel() && dulu && Math.abs(dulu - kini) > 2) panel.animate([{ height: dulu + "px" }, { height: kini + "px" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    if (gerak && h !== halaman) $("#isi").animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "ease-out" });
    halaman = h;
  }
  const gambar = atas => { gambarPeta(); gambarPanel(atas); };

  /* ---------- Aksi ---------- */
  const ponsel = () => innerWidth <= 760;
  function buka(id) {
    st.pilih = id; st.dariTugu = false; gambar(true);
    peta.panInside([byId[id].lat, byId[id].lon], ruang());
    if (ponsel()) $("#panel").scrollIntoView({ behavior: "smooth" });
  }
  $("#tab").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    Object.assign(st, { tab: b.dataset.tab, masalah: null, rute: null, pilih: null, dariTugu: false }); gambar(true); muatkan(kawasan);
  });
  $("#isi").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const s = b.dataset;
    if (s.id) return buka(s.id);
    if ("semua" in s) { st.semua = !st.semua; return gambarPanel(!st.semua); }
    if (s.masalah) { st.masalah = s.masalah; return gambar(true); }
    if (s.rute) { st.rute = s.rute; gambar(true); muatkan(batasTitik(titikTampil())); if (ponsel()) scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (s.lama) { st.lama = s.lama; gambar(); if (st.rute) muatkan(batasTitik(titikTampil())); return; }
    if ("tugu" in s) { st.dariTugu = !st.dariTugu; gambar(); muatkan(st.dariTugu ? L.latLngBounds(balik(P.rute[st.pilih])) : kawasan); if (st.dariTugu && ponsel()) scrollTo({ top: 0, behavior: "smooth" }); return; }
    if ("kembali" in s) {
      const geser = st.dariTugu || !st.pilih;
      if (st.pilih) { st.pilih = null; st.dariTugu = false; } else { st.masalah = st.rute = null; }
      gambar(true); if (geser) muatkan(st.rute ? batasTitik(titikTampil()) : kawasan);
    }
  });
  // Menyorot baris daftar = menyorot titiknya di peta
  const sorot = A => { for (const k in titik) { titik[k].classList.toggle("sorot", !!A && A.length === 1 && A.includes(k)); titik[k].classList.toggle("redup", !!A && !A.includes(k)); } };
  const idBaris = s => s.id ? [s.id] : s.masalah ? D.filter(d => lolos(d) && MASALAH.find(m => m.id === s.masalah).uji(d)).map(d => d.id) : s.rute ? paket(s.rute).ids : null;
  for (const [a, f] of [["mouseover", 1], ["focusin", 1], ["mouseleave", 0], ["focusout", 0]]) $("#isi").addEventListener(a, e => { const b = f && e.target.closest("button"); sorot(b && !st.pilih ? idBaris(b.dataset) : null); });
  $("#legenda").addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const bergeser = st.dariTugu; st.kategori = st.kategori === b.dataset.kat ? "" : b.dataset.kat; $("#kategori").value = st.kategori;
    st.pilih = null; st.dariTugu = false; if (st.tab === "rute") st.tab = "destinasi";
    gambar(true); if (bergeser) muatkan(kawasan);
  });
  $("#btnLipat").addEventListener("click", e => {
    const l = $("#kiri").classList.toggle("lipat"), b = e.currentTarget, n = l ? "Buka panel" : "Tutup panel";
    b.setAttribute("aria-expanded", !l); b.setAttribute("aria-label", n); b.title = n; muatkan(terakhir);
  });
  for (const k of ["kategori", "kapanewon"]) $("#" + k).addEventListener("change", e => { st[k] = e.target.value; gambar(true); });
  $("#cari").addEventListener("input", e => { st.cari = e.target.value.trim().toLowerCase(); gambar(true); });
  $("#btnTentang").addEventListener("click", () => $("#tentang").showModal());
  $("#tentang").addEventListener("click", e => { if (e.target.id === "tentang" || e.target.closest("button")) $("#tentang").close(); });

  /* ---------- Mulai ---------- */
  $("#kategori").innerHTML = `<option value="">Semua kategori</option>` + Object.keys(KAT).map(k => `<option>${k}</option>`).join("");
  $("#kapanewon").innerHTML = `<option value="">Semua kapanewon</option>` + P.kapanewon.features.map(f => `<option>${esc(f.properties.nama)}</option>`).join("");
  $("#legenda").innerHTML = Object.entries(KAT).map(([k, v]) => `<li><button data-kat="${k}" aria-pressed="false" title="Tampilkan hanya ${k}"><i class="s" style="--w:${v[0]}">${ik(v[1])}</i>${k}</button></li>`).join("");
  $("#tentang").innerHTML = `<h2>Tentang data</h2>
    <h3>Cara menentukan peringkat</h3><p>Ada empat pertimbangan: waktu tempuh (${des(M.bobot[0] * 100, 1)}%), biaya (${des(M.bobot[1] * 100, 1)}%), rating (${des(M.bobot[2] * 100, 1)}%), dan jumlah ulasan (${des(M.bobot[3] * 100, 1)}%). Besarnya ditentukan dari penilaian lima ahli dengan metode AHP, lalu dihitung dengan metode SAW.</p>
    <h3>Waktu tempuh</h3><p>Dihitung dari ${M.awal.nama} lewat jaringan jalan RBI dengan kecepatan ${M.kecepatan} km/jam. Waktu sebenarnya bisa lebih lama.</p>
    <h3>Biaya</h3><p>Tiket masuk dan makan rerata harga yang tertera.${M.n_makan_kira ? ` Di ${M.n_makan_kira} dari ${D.length} destinasi harga makan belum tercatat, jadi bagian makannya masih perkiraan.` : ""}</p>
    <h3>Perlu perhatian</h3><p>Disimpulkan dari rating, ulasan, waktu tempuh, dan kelengkapan data. Perlu dicek di lapangan sebelum dijadikan dasar keputusan.</p>
    <h3>Sumber</h3><p>Database Potensi Wisata (sebagian besar dari Google Maps), batas wilayah dan jalan RBI, serta peta dasar OpenStreetMap.</p>
    <p style="margin-top:14px;color:var(--redup)">Kelompok 21 PRGG · Teknik Geodesi Universitas Gadjah Mada · 2026</p><button class="tombol">Tutup</button>`;
  peta.fitBounds(kawasan, ruang()); gambar(true);
  let digeser = false; $("#peta").addEventListener("pointerdown", () => { digeser = true; });
  new ResizeObserver(() => { peta.invalidateSize(); if (!digeser && !st.pilih && !st.rute) muatkan(kawasan); }).observe($("#peta"));
})();
