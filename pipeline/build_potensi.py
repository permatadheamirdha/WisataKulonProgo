# -*- coding: utf-8 -*-
"""
Hasil olahan QGIS -> data/potensi.js (dibaca index.html)

Sumber, semuanya di D:\\PRGG:
  02 PENGOLAHAN\\01 QGIS\\01 DATA\\01 VEKTOR\\03 SAW\\KLASTER_WISATA.gpkg   kriteria C1-C4, skor, peringkat, klaster
  02 PENGOLAHAN\\01 QGIS\\01 DATA\\01 VEKTOR\\03 SAW\\RUTE_WAKTU.gpkg       rute dari Stasiun Tugu
  02 PENGOLAHAN\\01 QGIS\\01 DATA\\01 VEKTOR\\01 WISATA\\TITIK_AWAL.gpkg
  02 PENGOLAHAN\\01 QGIS\\01 DATA\\01 VEKTOR\\02 BATAS ADMINISTRASI\\01 TIGA KECAMATAN\\ADM_KAL_TIGA_KEC.gpkg
  02 PENGOLAHAN\\02 WEBSITE\\01 DATA\\01 TABULAR\\Matriks AHP & SAW.xlsx    bobot AHP dan CR
  01 DATA\\01 BATAS ADMINISTRASI\\00 DIY\\JLN_DIY.shp                       jaringan jalan untuk paket rute
  01 DATA\\02 WISATA\\Database Potensi Wisata.csv                          jam dan hari buka
     (kolom jam_buka di gpkg berisi jam tutup, jadi tidak dipakai)

C2_BIAYA, SKOR_SAW, dan RANK_SAW dipakai apa adanya dari gpkg. Skrip ini tidak menghitung SAW sendiri.

Jalankan dari folder website:
  "C:\\Program Files\\QGIS 3.44.15\\bin\\python-qgis-ltr.bat" pipeline\\build_potensi.py
"""
import csv
import itertools
import json
import math
import os

import openpyxl
from osgeo import ogr, osr
from qgis.analysis import (QgsGraphAnalyzer, QgsGraphBuilder, QgsNetworkDistanceStrategy,
                           QgsVectorLayerDirector)
from qgis.core import QgsApplication, QgsPointXY, QgsVectorLayer

ogr.UseExceptions(); osr.UseExceptions()

# ------------------------------ PARAMETER ------------------------------
KECEPATAN = 40               # km/jam, sama dengan analisis rute di QGIS
KUNJUNGAN_MENIT = 60         # lama kunjungan per destinasi (asumsi)
BERANGKAT_MENIT = 9 * 60     # jam tiba di destinasi pertama
PAKET = [("H", 5 * 60, (3, 4)), ("S", 8 * 60, (4, 5))]   # kode, batas menit di kawasan, jumlah destinasi
# -----------------------------------------------------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.dirname(HERE)
INDUK = os.path.dirname(WEB)
PRGG = os.path.dirname(os.path.dirname(INDUK))
VEKTOR = os.path.join(PRGG, "02 PENGOLAHAN", "01 QGIS", "01 DATA", "01 VEKTOR")
SAW = os.path.join(VEKTOR, "03 SAW")
TIGA = os.path.join(VEKTOR, "02 BATAS ADMINISTRASI", "01 TIGA KECAMATAN")
SRC_CSV = os.path.join(PRGG, "01 DATA", "02 WISATA", "Database Potensi Wisata.csv")
SRC_JALAN = os.path.join(PRGG, "01 DATA", "01 BATAS ADMINISTRASI", "00 DIY", "JLN_DIY.shp")
SRC_AHP = os.path.join(INDUK, "01 DATA", "01 TABULAR", "Matriks AHP & SAW.xlsx")
OUT = os.path.join(WEB, "data", "potensi.js")
KAPANEWON = ["Girimulyo", "Kalibawang", "Samigaluh"]
HARI = ["senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "minggu"]

WGS = osr.SpatialReference(); WGS.ImportFromEPSG(4326)
WGS.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)


# ---------- Pembacaan ----------
def baca(*path):
    ds = ogr.Open(os.path.join(*path)); lyr = ds.GetLayer(0)
    src = lyr.GetSpatialRef(); src.SetAxisMappingStrategy(osr.OAMS_TRADITIONAL_GIS_ORDER)
    tr = osr.CoordinateTransformation(src, WGS)
    hasil = []
    for f in lyr:
        g = f.GetGeometryRef()
        if g is None or g.IsEmpty():
            continue
        g = g.Clone(); g.FlattenTo2D(); hasil.append((f.items(), g))
    return hasil, tr


def bulat(c):
    return [round(c[0], 5), round(c[1], 5)] if isinstance(c[0], (int, float)) else [bulat(x) for x in c]


def geojson(g, tr, toleransi):
    g = g.SimplifyPreserveTopology(toleransi); g.Transform(tr)
    gj = json.loads(g.ExportToJson()); gj["coordinates"] = bulat(gj["coordinates"])
    return gj


def angka(v):
    s = str(v if v is not None else "").strip().replace(",", "")
    return float(s) if s else None


def menit(v):
    s = str(v or "").strip()
    return int(s.split(":")[0]) * 60 + int(s.split(":")[1]) if s else None


def ya(v):
    s = str(v or "").strip()
    return None if s == "" else s in ("1", "1.0", "true", "True")


def rapi(s):
    """Nama yang seluruhnya huruf besar ditulis dengan huruf besar di awal kata saja."""
    s = " ".join(s.split())
    return s.title() if s.isupper() else s


def baca_bobot():
    ws = openpyxl.load_workbook(SRC_AHP, data_only=True)["AHP"]
    assert [ws.cell(row=18 + i, column=1).value for i in range(4)] == ["C1", "C2", "C3", "C4"]
    w = [float(ws.cell(row=18 + i, column=8).value) for i in range(4)]
    assert abs(sum(w) - 1) < 1e-6
    return w, float(ws["M21"].value)


def baca_destinasi():
    with open(SRC_CSV, encoding="utf-8-sig", errors="replace") as fh:
        asal = {r["id_wisata"].strip(): r for r in csv.DictReader(fh)}
    baris, tr = baca(SAW, "KLASTER_WISATA.gpkg")
    D = []
    for a, g in baris:
        c = g.Centroid(); x, y = c.GetX(), c.GetY(); c.Transform(tr)
        s = asal[a["id_wisata"]]
        D.append({
            "id": a["id_wisata"], "nama": rapi(a["NAMA_WISATA"]), "kapanewon": a["kapanewon"],
            "kalurahan": a["ADM_NAMOBJ"], "kategori": " ".join(a["kategori"].split()),
            "deskripsi": " ".join((s["deskripsi"] or "").split()),
            "lat": round(c.GetY(), 6), "lon": round(c.GetX(), 6), "_xy": (x, y),
            "rating": a["C3_RATING"] or None, "ulasan": a["C4_ULASAN"] or 0,
            "tiket": angka(a["harga_masu"]) or 0, "biaya": a["C2_BIAYA"], "_makan": a["AVG_MAKAN"],
            "waktu": round(a["C1_WAKTU"], 1), "jarak": round(a["JARAK_KM"], 1), "klaster": a["KODE_KLS"],
            "skor": round(a["SKOR_SAW"], 4), "rank": a["RANK_SAW"],
            "_n": [float(a[k]) for k in ("N_C1_WAKTU", "N_C2_BIAYA", "N_C3_RATING", "N_C4_ULASAN")],
            "buka": menit(s["jam_buka"]), "tutup": menit(s["jam_tutup"]), "hari": [ya(s[h]) for h in HARI],
        })
    D.sort(key=lambda d: d["rank"])
    return D, [rapi(r["nama_wisata"]) for i, r in asal.items() if i not in {d["id"] for d in D}]


def cek_saw(D, w):
    """Hanya memeriksa gpkg dan memberi peringatan; nilainya tidak diubah."""
    beda = [d["id"] for d in D if abs(sum(a * b for a, b in zip(w, d["_n"])) - d["skor"]) > 0.0005]
    print("  SKOR_SAW cocok dengan bobot AHP" if not beda else f"  PERINGATAN: SKOR_SAW tidak cocok dengan bobot AHP: {beda}")
    if any(a["skor"] < b["skor"] for a, b in zip(D, D[1:])):
        print("  PERINGATAN: urutan RANK_SAW tidak sesuai SKOR_SAW, hitung ulang peringkat di QGIS")

# ---------- Paket rute pada jaringan jalan QGIS ----------
def jaringan(D, awal):
    """Jarak (m) dan garis antardestinasi satu klaster; algoritma sama dengan Shortest Path QGIS."""
    app = QgsApplication([], False); app.initQgis()
    lyr = QgsVectorLayer(SRC_JALAN, "jalan", "ogr"); assert lyr.isValid()
    arah = QgsVectorLayerDirector(lyr, -1, "", "", "", QgsVectorLayerDirector.DirectionBoth)
    arah.addStrategy(QgsNetworkDistanceStrategy())
    b = QgsGraphBuilder(lyr.crs(), True, 0, "EPSG:7030")
    titik = [QgsPointXY(*d["_xy"]) for d in D] + [QgsPointXY(*awal)]
    ikat = arah.makeGraph(b, titik); G = b.graph()
    v = [G.findVertex(p) for p in ikat]
    J, garis = {}, {}
    _, biaya = QgsGraphAnalyzer.dijkstra(G, v[-1], 0)
    selisih = max(abs(biaya[v[i]] / 1000 - d["jarak"]) for i, d in enumerate(D))
    print(f"  jarak dari Stasiun Tugu: selisih terbesar dengan RUTE_WAKTU.gpkg {selisih:.2f} km")
    for i, a in enumerate(D):
        pohon, biaya = QgsGraphAnalyzer.dijkstra(G, v[i], 0)
        for j, c in enumerate(D):
            if i == j or a["klaster"] != c["klaster"]:
                continue
            assert not math.isinf(biaya[v[j]]), (a["id"], c["id"])
            J[a["id"], c["id"]] = biaya[v[j]]
            k = v[j]; pts = [G.vertex(k).point()]
            while k != v[i]:
                k = G.edge(pohon[k]).fromVertex(); pts.append(G.vertex(k).point())
            garis[a["id"], c["id"]] = [(p.x(), p.y()) for p in reversed(pts)]
    return J, garis


def paket(D, J):
    """Per klaster: destinasi dengan total skor tertinggi yang muat batas waktu dan jam buka."""
    hasil = []
    for k in sorted({d["klaster"] for d in D}):
        A = [d for d in D if d["klaster"] == k and d["buka"] is not None]
        for kode, batas, jumlah in PAKET:
            best = None
            for S in itertools.chain.from_iterable(itertools.combinations(A, m) for m in jumlah):
                skor = sum(d["skor"] for d in S)
                if best and skor < best[0] - 1e-9:
                    continue
                for U in itertools.permutations(S):
                    t = BERANGKAT_MENIT; tiba = []; m = 0
                    for i, d in enumerate(U):
                        if i:
                            s = J[U[i - 1]["id"], d["id"]]; m += s; t += s / 1000 / KECEPATAN * 60
                        if t < d["buka"] or t + KUNJUNGAN_MENIT > d["tutup"]:
                            break
                        tiba.append(round(t)); t += KUNJUNGAN_MENIT
                    else:
                        if t - BERANGKAT_MENIT > batas:
                            continue
                        total = m / 1000 + U[0]["jarak"] + U[-1]["jarak"]     # termasuk dari/ke Stasiun Tugu
                        if best is None or skor > best[0] + 1e-9 or total < best[1]:
                            best = (skor, total, U, tiba, t - BERANGKAT_MENIT, m)
            if best:
                skor, _, U, tiba, lama, m = best
                hasil.append({"klaster": k, "lama": kode, "ids": [d["id"] for d in U], "tiba": tiba, "menit": round(lama),
                              "km": round(m / 1000, 1), "tiket": sum(d["tiket"] for d in U)})
    return hasil


def main():
    w, cr = baca_bobot()
    D, luar = baca_destinasi(); cek_saw(D, w)
    print(len(D), "destinasi; bobot AHP", [round(x, 4) for x in w])

    awal, tr_awal = baca(VEKTOR, "01 WISATA", "TITIK_AWAL.gpkg"); g0 = awal[0][1]
    J, garis = jaringan(D, (g0.GetX(), g0.GetY()))
    P = paket(D, J)
    g0.Transform(tr_awal)

    rute, tr = baca(SAW, "RUTE_WAKTU.gpkg")
    RUTE = {a["id_wisata"]: geojson(g, tr, 15)["coordinates"] for a, g in rute}
    for p in P:
        ls = ogr.Geometry(ogr.wkbLineString)
        for a, b in zip(p["ids"], p["ids"][1:]):
            for x, y in garis[a, b]:
                ls.AddPoint_2D(x, y)
        p["garis"] = geojson(ls, tr, 4)["coordinates"]

    kal, tr = baca(TIGA, "ADM_KAL_TIGA_KEC.gpkg")
    KAL, gab = [], {}
    for a, g in kal:
        if a["WADMKC"] not in KAPANEWON:
            print("  di luar kawasan, dilewati:", a["NAMOBJ"], f"({a['WADMKC']})"); continue
        gab.setdefault(a["WADMKC"], []).append(g)
        KAL.append({"type": "Feature", "geometry": geojson(g, tr, 8), "properties": {"nama": a["NAMOBJ"], "kapanewon": a["WADMKC"]}})

    def satukan(L):
        u = L[0].Buffer(1)
        for g in L[1:]:
            u = u.Union(g.Buffer(1))
        return u
    KAP = [{"type": "Feature", "geometry": geojson(satukan(L), tr, 8), "properties": {"nama": k}} for k, L in gab.items()]
    kawasan = geojson(satukan([g for L in gab.values() for g in L]), tr, 8)

    n_kira = sum(d["_makan"] is None and d["biaya"] > d["tiket"] for d in D)    # C2 memuat perkiraan harga makan
    for d in D:
        for k in ("_xy", "_n", "_makan"):
            d.pop(k)
    meta = {"bobot": [round(x, 4) for x in w], "CR": round(cr, 3), 
            "kunjungan": KUNJUNGAN_MENIT, "berangkat": BERANGKAT_MENIT, "kecepatan": KECEPATAN,
            "n_makan_kira": n_kira, "luar": luar,
            "awal": {"nama": "Stasiun Tugu", "lat": round(g0.GetY(), 6), "lon": round(g0.GetX(), 6)}}
    fc = lambda F: {"type": "FeatureCollection", "features": F}
    isi = {"meta": meta, "destinasi": D, "paket": P, "rute": RUTE, "kalurahan": fc(KAL), "kapanewon": fc(KAP), "kawasan": kawasan}
    with open(OUT, "w", encoding="utf-8") as fh:
        fh.write("// Dibangun otomatis oleh pipeline/build_potensi.py — jangan disunting manual.\nwindow.POTENSI = {\n")
        fh.write(",\n".join(k + ":" + json.dumps(v, ensure_ascii=False, separators=(",", ":")) for k, v in isi.items()) + "\n};\n")

    nm = {d["id"]: d["nama"][:20] for d in D}
    for k in sorted({d["kalurahan"] for d in D}):
        A = [d["skor"] for d in D if d["kalurahan"] == k]; print(f"  {k}: {len(A)} destinasi, rata-rata {sum(A)/len(A):.3f}")
    for p in P:
        print(" ", p["klaster"], p["lama"], p["menit"], "mnt", p["km"], "km |", " > ".join(nm[i] for i in p["ids"]))
    print("Selesai ->", OUT, round(os.path.getsize(OUT) / 1024), "KB")


if __name__ == "__main__":
    main()
