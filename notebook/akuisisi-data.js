// =====================================================================
// SUHU PERMUKAAN vs VEGETASI - DI YOGYAKARTA (Google Earth Engine)
// Batas wilayah: FAO GAUL 2025
// GRID PENUH 300 m (tanpa sampel), periode bulanan, Jan 2013 - Sep 2026
// LST dan NDVI sama-sama dari Landsat 8/9 Collection 2 Level 2
//
// VERSI 4. Perubahan terhadap v3:
//   - sampel acak 3000 sel 100 m diganti GRID PENUH 300 m (~35.000 sel)
//     yang menutupi seluruh provinsi (UTM zona 49S).
//   - nama kab/kota dicari lewat spatial join sekali (bukan filterBounds per sel).
//   - semua citra dimasker ke batas DIY, supaya sel di tepi provinsi/pantai
//     hanya menghitung piksel di dalam DIY. frak_valid sel tepi jadi < 1.
//   - nama Asset dan berkas ekspor diberi akhiran _v4 dan 300m.
//
// Output: 1 CSV per tahun (14 file), satu baris = satu sel 300 m x satu bulan
// Kolom : id_sel, kabkota, lon, lat, periode, tahun, bulan, n_citra,
//         LST_C, NDVI, luas_veg_ha, persen_veg, frak_valid, elevasi,
//         NDBI, NDWI, sd_LST, kemiringan, kelas_lahan,
//         frak_terbangun, frak_air
//
// Cara pakai (2 tahap):
//   TAHAP 1: PAKAI_ASSET_SEL = false -> Run -> periksa Console pada baris
//            'CEK contoh sel sebelum ekspor', pastikan kelas_lahan terisi
//            -> jalankan task 'sel_DIY_300m_v4' di tab Tasks.
//   TAHAP 2: PAKAI_ASSET_SEL = true  -> Run -> jalankan task export tahunan.
// Catatan: Landsat 8 baru tersedia mulai ~Maret/April 2013, jadi bulan-bulan
//          awal 2013 memang kosong (tidak ada baris).
// =====================================================================

// ---------------------------------------------------------------------
// 1. PARAMETER (ubah di sini)
// ---------------------------------------------------------------------
var NEGARA   = 'Indonesia';
var PROVINSI = 'Daerah Istimewa Yogyakarta';

var TAHUN_MULAI    = 2013;
var TAHUN_AKHIR    = 2026;
var BULAN_TERAKHIR = '2026-09';   // bulan terakhir yang sudah lengkap (Okt 2026 belum selesai)

var BULAN_PREVIEW  = '2024-08';   // bulan yang ditampilkan di peta (cek visual / video)
var CEK_JUMLAH_CITRA = false;     // true = tampilkan grafik jumlah citra per bulan (1 tahun saja)
var CEK_TAHUN        = 2024;      // tahun untuk grafik di atas (ganti satu per satu)

var UKURAN_SEL    = 300;    // sisi sel grid (meter). Uji coba cepat: 1000
var CRS_GRID      = 'EPSG:32749';   // UTM zona 49S, mencakup DIY
var NDVI_AMBANG   = 0.4;    // NDVI di atas nilai ini dihitung sebagai vegetasi
var SKALA         = 30;     // resolusi piksel yang dirata-ratakan (meter), resolusi Landsat
var SKALA_LAHAN   = 10;     // resolusi ESA WorldCover (meter), untuk kolom tutupan lahan
var LUAS_SEL_HA   = UKURAN_SEL * UKURAN_SEL / 10000;   // 9 ha

// Tumpukan tahunan berisi 7 band x 12 bulan = 84 band.
// Kalau muncul error memori di TAHAP 2, naikkan nilai ini ke 4 atau 8.
var TILE_SCALE    = 2;

// Sel disimpan sebagai Asset supaya tidak dihitung ulang tiap bulan (jauh lebih cepat)
var PAKAI_ASSET_SEL = false;  // TAHAP 1: false, TAHAP 2: true
var ASSET_SEL = 'projects/NAMA_PROYEK_ANDA/assets/sel_DIY_grid300m_v4';

// Akhiran nama berkas ekspor, supaya tidak bertabrakan dengan hasil lama
var AKHIRAN = '_v4';

// ---------------------------------------------------------------------
// 2. BATAS WILAYAH (FAO GAUL 2025)
// ---------------------------------------------------------------------
var provinsi = ee.FeatureCollection('FAO/GAUL/2025/level1')
  .filter(ee.Filter.eq('GAUL0_NAME', NEGARA))
  .filter(ee.Filter.eq('GAUL1_NAME', PROVINSI));
var roi = provinsi.geometry();

var kabkota = ee.FeatureCollection('FAO/GAUL/2025/level2')
  .filter(ee.Filter.eq('GAUL0_NAME', NEGARA))
  .filter(ee.Filter.eq('GAUL1_NAME', PROVINSI));

print('CEK batas provinsi (harus 1):', provinsi.size());
print('CEK jumlah kab/kota (harus 5):', kabkota.size());

Map.centerObject(provinsi, 10);

// Masker raster wilayah DIY: 1 di dalam provinsi, 0 di luar.
// Dipakai supaya sel di tepi provinsi/pantai hanya menghitung piksel di dalam DIY.
var MASK_ROI = ee.Image(0).paint(provinsi, 1);

// ---------------------------------------------------------------------
// 3. GRID PENUH: kotak UKURAN_SEL x UKURAN_SEL menutupi seluruh provinsi
//    Grid dibuat dari kotak pembatas (bounds) provinsi, bukan dari poligon
//    GAUL yang sangat detail, supaya ringan. Sel di luar DIY dibuang di
//    BAGIAN 4 memakai raster (frak_diy), bukan operasi vektor.
// ---------------------------------------------------------------------
var proyGrid  = ee.Projection(CRS_GRID).atScale(UKURAN_SEL);
var kotakGrid = roi.bounds(1).coveringGrid(proyGrid);

// Raster kode kab/kota: 1..5 di dalam kab/kota, 0 di luar
var daftarKab = kabkota.aggregate_array('GAUL2_NAME');
var kabBerkode = kabkota.map(function (f) {
  return f.set('kode', daftarKab.indexOf(f.get('GAUL2_NAME')).add(1));
});
var KAB_RASTER = ee.Image(0).paint(kabBerkode, 'kode');

// Melengkapi id_sel, lon, lat, kabkota setelah sel disaring
function lengkapiSel(f) {
  var pusat = f.geometry().centroid({maxError: 1, proj: 'EPSG:4326'});
  var xy = pusat.coordinates();
  var lon = ee.Number(xy.get(0));
  var lat = ee.Number(xy.get(1));
  var kode = ee.Number(ee.Algorithms.If(f.get('kode_kab'), f.get('kode_kab'), 0)).int();
  var namaKab = ee.Algorithms.If(kode.gt(0), daftarKab.get(kode.subtract(1)), 'tidak diketahui');
  var idSel = ee.String('g').cat(lon.format('%.5f')).cat('_').cat(lat.format('%.5f'));
  return f.set({
    id_sel: idSel,
    lon: lon,          // titik tengah sel
    lat: lat,
    kabkota: namaKab   // kab/kota yang paling luas di dalam sel
  });
}

// ---------------------------------------------------------------------
// 4. VARIABEL STATIS (pengontrol) -> dihitung sekali saja per sel
//    4a. frak_terbangun, frak_air, frak_diy (WorldCover 10 m, reduksi mean)
//        -> sel dengan frak_diy = 0 (di luar DIY) dibuang
//    4b. elevasi + kemiringan               (SRTM 30 m, reduksi mean)
//    4c. kelas_lahan + kode_kab             (10 m, reduksi mode)
//
//    CATATAN PENAMAAN KOLOM:
//    reduceRegions memberi nama kolom sesuai nama kanal bila citra masukan
//    memiliki DUA kanal atau lebih. Ketiga citra di bawah berisi 2-3 kanal,
//    jadi .setOutputs tidak diperlukan.
// ---------------------------------------------------------------------
var srtm = ee.Image('USGS/SRTMGL1_003').select('elevation');

// kemiringan dihitung sebelum dimasker, supaya piksel di tepi batas tetap punya nilai
var topografi = srtm.rename('elevasi')
  .addBands(ee.Terrain.slope(srtm).rename('kemiringan'))
  .updateMask(MASK_ROI);

// ESA WorldCover v200 (tahun dasar 2021). Kode kelas:
// 10 pohon, 20 semak, 30 rumput, 40 lahan pertanian, 50 terbangun,
// 60 lahan terbuka, 70 salju, 80 air, 90 rawa, 95 mangrove, 100 lumut.
var wc = ee.ImageCollection('ESA/WorldCover/v200').first().select('Map');
var wcDiy = wc.updateMask(MASK_ROI);

var frakLahan = wcDiy.eq(50).rename('frak_terbangun')
  .addBands(wcDiy.eq(80).rename('frak_air'))
  .addBands(MASK_ROI.rename('frak_diy'));      // 0-1, bagian sel di dalam DIY

var modeLahan = wcDiy.rename('kelas_lahan')
  .addBands(KAB_RASTER.updateMask(MASK_ROI).rename('kode_kab'));

function hitungStatis(kotak) {
  // 4a dulu, supaya sel di luar DIY dibuang sebelum reduksi berikutnya
  var s = frakLahan.reduceRegions({
    collection: kotak,
    reducer: ee.Reducer.mean(),
    scale: SKALA_LAHAN,
    tileScale: TILE_SCALE
  }).filter(ee.Filter.gt('frak_diy', 0));

  s = topografi.reduceRegions({
    collection: s,
    reducer: ee.Reducer.mean(),
    scale: SKALA,
    tileScale: TILE_SCALE
  });

  s = modeLahan.reduceRegions({
    collection: s,
    reducer: ee.Reducer.mode(),
    scale: SKALA_LAHAN,
    tileScale: TILE_SCALE
  });

  return s.map(lengkapiSel);
}

// Area uji kecil untuk pemeriksaan di Console (sekitar Tugu, Kota Yogyakarta).
// Grid area uji sejajar dengan grid utama karena memakai proyeksi yang sama.
var areaUji = ee.Geometry.Point([110.3671, -7.7829]).buffer(1000);

// TAHAP 1 -> simpan sel ke Asset, TAHAP 2 -> baca dari Asset
var sel;
if (PAKAI_ASSET_SEL) {
  sel = ee.FeatureCollection(ASSET_SEL);
  print('CEK jumlah sel dari Asset (300 m: sekitar 35.000):', sel.size());
  print('CEK kolom statis di Asset:', sel.first());
} else {
  var selHitung = hitungStatis(kotakGrid);
  sel = selHitung;

  // Pemeriksaan hanya di area uji, supaya Console tidak kena batas memori.
  // Kolom berikut harus terisi: elevasi, kemiringan, frak_terbangun,
  // frak_air, kelas_lahan, kabkota.
  var selUji = hitungStatis(areaUji.coveringGrid(proyGrid));
  print('CEK jumlah sel area uji:', selUji.size());
  print('CEK contoh sel (area uji):', selUji.first());
  print('CEK sebaran kelas_lahan (area uji):', selUji.aggregate_histogram('kelas_lahan'));

  Export.table.toAsset({
    collection: selHitung,
    description: 'sel_DIY_300m_v4',
    assetId: ASSET_SEL
  });
  print('TAHAP 1: jalankan task "sel_DIY_300m_v4" di tab Tasks, ' +
        'lalu ubah PAKAI_ASSET_SEL = true dan Run lagi.');
}

Map.addLayer(kabkota.style({color: '555555', fillColor: '00000000', width: 1}), {}, 'Batas kab/kota');
Map.addLayer(provinsi.style({color: 'black', fillColor: '00000000', width: 2}), {}, 'Batas provinsi');
Map.addLayer(areaUji.coveringGrid(proyGrid).style({color: 'red', fillColor: '00000000', width: 1}),
  {}, 'Grid sel (area uji)', false);

// ---------------------------------------------------------------------
// 5. FUNGSI PEMBANTU
// ---------------------------------------------------------------------

// Landsat 8/9 Collection 2 Level 2 -> 4 band:
//   LST_C (suhu, °C), NDVI, NDBI, NDWI
// Awan dibuang lewat QA_PIXEL, keempat band memakai mask yang sama.
function olahLandsat(img) {
  var qa = img.select('QA_PIXEL');
  var bersih = qa.bitwiseAnd(1 << 1).eq(0)    // dilated cloud
    .and(qa.bitwiseAnd(1 << 2).eq(0))         // cirrus
    .and(qa.bitwiseAnd(1 << 3).eq(0))         // cloud
    .and(qa.bitwiseAnd(1 << 4).eq(0));        // cloud shadow

  // suhu: DN * 0.00341802 + 149.0 = Kelvin, lalu ke °C
  var lst = img.select('ST_B10').multiply(0.00341802).add(149.0).subtract(273.15);
  var wajar = lst.gt(10).and(lst.lt(65));     // buang nilai tidak masuk akal

  // reflektansi permukaan: DN * 0.0000275 - 0.2
  // B3 = hijau, B4 = merah, B5 = NIR, B6 = SWIR1
  var green = img.select('SR_B3').multiply(0.0000275).add(-0.2);
  var red   = img.select('SR_B4').multiply(0.0000275).add(-0.2);
  var nir   = img.select('SR_B5').multiply(0.0000275).add(-0.2);
  var swir  = img.select('SR_B6').multiply(0.0000275).add(-0.2);

  var ndvi = nir.subtract(red).divide(nir.add(red)).rename('NDVI');
  var ndbi = swir.subtract(nir).divide(swir.add(nir)).rename('NDBI');
  var ndwi = green.subtract(nir).divide(green.add(nir)).rename('NDWI');

  return lst.rename('LST_C').addBands(ndvi).addBands(ndbi).addBands(ndwi)
    .updateMask(bersih.and(wajar))
    .toFloat()
    .copyProperties(img, ['system:time_start']);
}

// Citra kosong (semua piksel ter-mask) supaya bulan tanpa citra tetap
// punya keempat band dan tidak membuat error.
var KOSONG = ee.Image.constant([0, 0, 0, 0])
  .rename(['LST_C', 'NDVI', 'NDBI', 'NDWI']).toFloat()
  .updateMask(ee.Image(0));

var l8 = ee.ImageCollection('LANDSAT/LC08/C02/T1_L2');
var l9 = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2');
var landsatSemua = l8.merge(l9).filterBounds(roi);

function dua(n) { return (n < 10 ? '0' : '') + n; }

function koleksiBulan(p) {
  return landsatSemua
    .filterDate(p.awal, p.akhir)
    .filter(ee.Filter.lt('CLOUD_COVER', 70));
}

// median semua citra bersih dalam satu bulan (per piksel),
// ditambah sd_LST = simpangan baku LST antarcitra dalam bulan yang sama.
// sd_LST bernilai 0 pada piksel yang hanya punya satu perekaman bersih.
// Hasil dimasker ke DIY, jadi piksel di luar provinsi tidak ikut dihitung.
function kompositBulan(p) {
  var koleksi = koleksiBulan(p).map(olahLandsat)
    .merge(ee. ImageCollection([KOSONG]));
  var median = koleksi.median();
  var sd = koleksi.select('LST_C').reduce(ee.Reducer.stdDev()).rename('sd_LST');
  return median.addBands(sd).updateMask(MASK_ROI);
}

// ---------------------------------------------------------------------
// 6. DAFTAR BULAN OTOMATIS
// ---------------------------------------------------------------------
function daftarBulan(tahun) {
  var hasil = [];
  for (var m = 1; m <= 12; m++) {
    var nama = tahun + '-' + dua(m);
    if (nama > BULAN_TERAKHIR) { continue; }
    var akhir = (m === 12) ? (tahun + 1) + '-01-01' : tahun + '-' + dua(m + 1) + '-01';
    hasil.push({nama: nama, tahun: tahun, bulan: m, awal: nama + '-01', akhir: akhir});
  }
  return hasil;
}

// ---------------------------------------------------------------------
// 7. HITUNG
// ---------------------------------------------------------------------

// Mengubah satu hasil reduce menjadi satu baris output (dipakai 7a dan 7b)
function bentukBaris(f, p, nCitra, akhiran) {
  var frakValid = ee.Number(ee.Algorithms.If(f.get('frak_valid' + akhiran),
    f.get('frak_valid' + akhiran), 0));
  var frakVeg = f.get('veg_frak' + akhiran);
  var persen = ee.Algorithms.If(frakVeg, ee.Number(frakVeg).multiply(100), null);
  var luasVeg = ee.Algorithms.If(frakVeg,
    ee.Number(frakVeg).multiply(frakValid).multiply(LUAS_SEL_HA), null);
  return ee.Feature(null, {
    id_sel: f.get('id_sel'),
    kabkota: f.get('kabkota'),
    lon: f.get('lon'),
    lat: f.get('lat'),
    periode: p.nama,
    tahun: p.tahun,
    bulan: p.bulan,
    n_citra: nCitra,                     // jumlah citra Landsat yang masuk komposit bulan itu
    LST_C: f.get('LST_C' + akhiran),
    NDVI: f.get('NDVI' + akhiran),
    luas_veg_ha: luasVeg,                // luas vegetasi terukur dalam sel (ha, maks 9)
    persen_veg: persen,                  // % vegetasi dari piksel yang valid
    frak_valid: frakValid,               // 0-1, bagian sel di dalam DIY yang tidak tertutup awan
    elevasi: f.get('elevasi'),
    // --- kolom bulanan ---
    NDBI: f.get('NDBI' + akhiran),               // indeks lahan terbangun, -1 sampai 1
    NDWI: f.get('NDWI' + akhiran),               // indeks air, -1 sampai 1
    sd_LST: f.get('sd_LST' + akhiran),           // simpangan baku LST antarcitra, °C
    // --- kolom statis, dibaca dari Asset sel ---
    kemiringan: f.get('kemiringan'),             // derajat
    kelas_lahan: f.get('kelas_lahan'),           // kode WorldCover, lihat catatan BAGIAN 4
    frak_terbangun: f.get('frak_terbangun'),     // 0-1, proporsi kelas 50 dalam sel
    frak_air: f.get('frak_air')                  // 0-1, proporsi kelas 80 dalam sel
  });
}

// 7 band per bulan: LST_C, NDVI, NDBI, NDWI, sd_LST, frak_valid, veg_frak
function bandBulan(p) {
  var komposit = kompositBulan(p);
  var lst  = komposit.select('LST_C');
  var ndvi = komposit.select('NDVI');
  var ndbi = komposit.select('NDBI');
  var ndwi = komposit.select('NDWI');
  var sd   = komposit.select('sd_LST');
  // bagian sel yang datanya valid (0-1): rata-rata dari mask piksel
  var valid = ndvi.mask().unmask(0).rename('frak_valid');
  // bagian vegetasi dari piksel yang valid (0-1)
  var veg = ndvi.gt(NDVI_AMBANG).rename('veg_frak');
  return lst.addBands(ndvi).addBands(ndbi).addBands(ndwi).addBands(sd)
    .addBands(valid).addBands(veg);
}

var BAND_BULAN = ['LST_C', 'NDVI', 'NDBI', 'NDWI', 'sd_LST', 'frak_valid', 'veg_frak'];

// 7a. Satu bulan (untuk uji cepat / contoh baris)
function hitungBulan(p) {
  var hasil = bandBulan(p).reduceRegions({
    collection: sel,
    reducer: ee.Reducer.mean(),
    scale: SKALA,
    tileScale: TILE_SCALE
  });
  var nCitra = koleksiBulan(p).size();
  return hasil.map(function (f) {
    return bentukBaris(f, p, nCitra, '');
  }).filter(ee.Filter.notNull(['LST_C']));
}

// 7b. Satu tahun sekaligus: semua bulan ditumpuk jadi 1 citra multi-band,
//     di-reduce SEKALI, lalu dipecah lagi menjadi 1 baris = 1 sel x 1 bulan.
//     Hasilnya sama persis dengan menjalankan hitungBulan tiap bulan, tapi jauh lebih cepat.
function hitungTahun(th) {
  var bulanBulan = daftarBulan(th);

  var tumpukan = ee.Image.cat(bulanBulan.map(function (p) {
    var a = '_' + dua(p.bulan);
    var namaBand = BAND_BULAN.map(function (b) { return b + a; });
    return bandBulan(p).rename(namaBand);
  }));

  var lebar = tumpukan.reduceRegions({
    collection: sel,
    reducer: ee.Reducer.mean(),
    scale: SKALA,
    tileScale: TILE_SCALE
  });

  return ee.FeatureCollection(bulanBulan.map(function (p) {
    var a = '_' + dua(p.bulan);
    var nCitra = koleksiBulan(p).size();
    return lebar.map(function (f) {
      return bentukBaris(f, p, nCitra, a);
    });
  })).flatten().filter(ee.Filter.notNull(['LST_C']));
}

// ---------------------------------------------------------------------
// 8. PREVIEW PETA (satu bulan, untuk cek visual / video tutorial)
// ---------------------------------------------------------------------
var tPrev = parseInt(BULAN_PREVIEW.slice(0, 4), 10);
var bPrev = parseInt(BULAN_PREVIEW.slice(5, 7), 10);
var pPrev = {
  nama: BULAN_PREVIEW,
  tahun: tPrev,
  bulan: bPrev,
  awal: BULAN_PREVIEW + '-01',
  akhir: (bPrev === 12) ? (tPrev + 1) + '-01-01' : tPrev + '-' + dua(bPrev + 1) + '-01'
};
var kompPrev = kompositBulan(pPrev);
print('Jumlah citra Landsat ' + BULAN_PREVIEW + ':', koleksiBulan(pPrev).size());
Map.addLayer(kompPrev.select('LST_C').clip(roi),
  {min: 22, max: 40, palette: ['0000ff', '00ffff', 'ffff00', 'ff8000', 'ff0000']},
  'LST ' + BULAN_PREVIEW + ' (°C)');
Map.addLayer(kompPrev.select('NDVI').clip(roi),
  {min: 0, max: 0.9, palette: ['ffffff', 'ce7e45', 'fcd163', '66a000', '207401', '011301']},
  'NDVI ' + BULAN_PREVIEW, false);
Map.addLayer(kompPrev.select('NDBI').clip(roi),
  {min: -0.5, max: 0.3, palette: ['1a9641', 'ffffbf', 'd7191c']},
  'NDBI ' + BULAN_PREVIEW, false);
Map.addLayer(kompPrev.select('NDVI').gt(NDVI_AMBANG).selfMask().clip(roi),
  {palette: ['00aa00']}, 'Vegetasi (NDVI > ' + NDVI_AMBANG + ') ' + BULAN_PREVIEW, false);
Map.addLayer(wc.clip(roi), {}, 'Tutupan lahan WorldCover', false);

// Contoh baris hasil: BERAT, jangan diaktifkan dengan grid penuh di Console.
// Aktifkan hanya untuk uji dengan UKURAN_SEL besar (misalnya 1000):
// print('Contoh baris:', hitungBulan(pPrev).limit(5));

// ---------------------------------------------------------------------
// 9. CEK KETERSEDIAAN: jumlah citra Landsat per bulan (grafik, 1 tahun)
// ---------------------------------------------------------------------
if (CEK_JUMLAH_CITRA) {
  var jumlahCitra = ee.FeatureCollection(daftarBulan(CEK_TAHUN).map(function (p) {
    return ee.Feature(null, {periode: p.nama, jumlah_citra: koleksiBulan(p).size()});
  }));
  print(ui.Chart.feature.byFeature(jumlahCitra, 'periode', 'jumlah_citra')
    .setChartType('ColumnChart')
    .setOptions({title: 'Jumlah citra Landsat per bulan, ' + CEK_TAHUN + ' (DI Yogyakarta)',
                 legend: {position: 'none'}, hAxis: {slantedText: true, slantedTextAngle: 90}}));
}

// ---------------------------------------------------------------------
// 10. EXPORT: satu file CSV per tahun (hanya di TAHAP 2)
// ---------------------------------------------------------------------
var KOLOM = ['id_sel', 'kabkota', 'lon', 'lat', 'periode', 'tahun', 'bulan', 'n_citra',
             'LST_C', 'NDVI', 'luas_veg_ha', 'persen_veg', 'frak_valid', 'elevasi',
             'NDBI', 'NDWI', 'sd_LST', 'kemiringan', 'kelas_lahan',
             'frak_terbangun', 'frak_air'];

if (PAKAI_ASSET_SEL) {
  for (var th = TAHUN_MULAI; th <= TAHUN_AKHIR; th++) {
    if (daftarBulan(th).length === 0) { continue; }
    Export.table.toDrive({
      collection: hitungTahun(th),
      description: 'LST_NDVI_DIY_300m_bulanan' + AKHIRAN + '_' + th,
      folder: 'GEE_Export',
      fileFormat: 'CSV',
      selectors: KOLOM
    });
  }

  // Tabel sel statis (~35.000 baris). Berguna untuk pemeriksaan cepat
  // dan untuk penggabungan di Python bila diperlukan.
  Export.table.toDrive({
    collection: sel,
    description: 'Sel_DIY_300m_statis' + AKHIRAN,
    folder: 'GEE_Export',
    fileFormat: 'CSV',
    selectors: ['id_sel', 'kabkota', 'lon', 'lat', 'elevasi', 'kemiringan',
                'kelas_lahan', 'frak_terbangun', 'frak_air']
  });
}

// Opsional: batas kab/kota untuk peta di dashboard (hapus tanda komentar bila perlu)
// Export.table.toDrive({
//   collection: kabkota.select(['GAUL2_NAME']),
//   description: 'Batas_kabkota_DIY',
//   folder: 'GEE_Export',
//   fileFormat: 'GeoJSON'
// });