// Entry point: inisialisasi semua section dan hubungkan ke filter.
// Setiap section di static/js/sections/ wajib mengekspor:
//   init()            -> dipanggil sekali saat halaman dimuat
//   update(filters)   -> dipanggil setiap filter berubah (dan sekali di awal)

import { getFilters, onFilterChange } from "./store.js";
import * as header from "./sections/header.js";
import * as kpi from "./sections/kpi.js";
import * as historicalForecast from "./sections/historical-forecast.js";
import * as spatialMap from "./sections/spatial-map.js";
import * as regionalComparison from "./sections/regional-comparison.js";
import * as modelPerformance from "./sections/model-performance.js";

const sections = [kpi, historicalForecast, spatialMap, regionalComparison, modelPerformance];

async function refreshAll(filters) {
  // allSettled: error di satu section tidak mematikan section lain
  const results = await Promise.allSettled(sections.map((s) => s.update(filters)));
  results.forEach((r, i) => {
    if (r.status === "rejected") console.error(`Section #${i} gagal update:`, r.reason);
  });
}

async function start() {
  await header.init();                 // header mengisi opsi filter & state awal
  sections.forEach((s) => s.init());
  onFilterChange(refreshAll);
  refreshAll(getFilters());
}

start();
