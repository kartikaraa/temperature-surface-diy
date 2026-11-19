// Entry point: inisialisasi semua section dan hubungkan ke filter.

import { getFilters, loadDashboardData, onFilterChange } from "./store.js";

import * as header from "../sections/header.js";
import * as spatialMap from "../sections/spatial-map.js";
import * as regionalComparison from "../sections/regional-comparison.js";
import * as modelPerformance from "../sections/model-performance.js";
import * as historicalForecast from "../sections/historical-forecast.js";
import * as kpi from "../sections/kpi.js";
import * as featureAnalysis from "../sections/feature-analysis.js";

const sections = [
    { name: "Spatial map", module: spatialMap },
    { name: "Regional comparison", module: regionalComparison },
    { name: "Model performance", module: modelPerformance },
    { name: "Historical vs forecast", module: historicalForecast },
    { name: "KPI", module: kpi },
    { name: "Feature analysis", module: featureAnalysis },
];

// Memperbarui seluruh section setiap kali filter berubah
async function refreshAll(filters) {

    const results = await Promise.allSettled(
        sections.map(({ module }) => module.update(filters))
    );

    results.forEach((r, i) => {
        if (r.status === "rejected") {
            console.error(`Section ${sections[i].name} gagal diperbarui:`, r.reason);
        }
    });
}

// Inisialisasi dashboard
async function start() {
    await loadDashboardData({ includeHistoricalData: false });

    await header.init();
    sections.forEach(({ module }) => module.init());

    // Menghubungkan perubahan filter dengan seluruh section
    onFilterChange(refreshAll);

    // Memuat data awal
    await refreshAll(getFilters());

    loadDashboardData({ includeHistoricalData: true })
        .then(() => historicalForecast.update(getFilters()))
        .catch((error) => {
            console.error("Prediksi test belum dapat dimuat:", error);
        });
}

start().catch((error) => {
  console.error("Dashboard gagal diinisialisasi:", error);
  const message = document.createElement("p");
  message.className = "dashboard-error";
  message.textContent = `Dashboard gagal memuat data: ${error.message}. Periksa lokasi CSV dan jalankan dashboard melalui server lokal.`;
  document.querySelector("main")?.prepend(message);
});
