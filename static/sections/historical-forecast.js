import { getData, getForecastValue, toNumber } from "../js/store.js";

const canvas = document.querySelector("#chart-historical-forecast");
let chart = null;

function meanByPeriod(rows, periodKey, valueGetter) {
  const grouped = new Map();
  rows.forEach((row) => {
    const period = row[periodKey];
    const value = valueGetter(row);
    if (!period || !Number.isFinite(value)) return;
    if (!grouped.has(period)) grouped.set(period, []);
    grouped.get(period).push(value);
  });
  return new Map([...grouped.entries()].map(([period, values]) => [
    period,
    values.reduce((sum, value) => sum + value, 0) / values.length,
  ]));
}

export function init() {
  if (!canvas) {
    console.error("Canvas #chart-historical-forecast tidak ditemukan.");
    return;
  }
  if (typeof Chart === "undefined") {
    console.error("Chart.js belum dimuat.");
    return;
  }
  if (chart) return;

  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        { label: "LST historis", data: [], borderColor: "#2878b5", backgroundColor: "rgba(40,120,181,.12)", pointRadius: 0, borderWidth: 2, tension: 0.2, spanGaps: true },
        { label: "Aktual data test", data: [], borderColor: "#268c65", pointRadius: 2, borderWidth: 2, tension: 0.15, spanGaps: true },
        { label: "Prediksi data test", data: [], borderColor: "#8756a5", pointRadius: 2, borderWidth: 1.8, borderDash: [4, 3], tension: 0.15, spanGaps: true },
        { label: "LST forecast", data: [], borderColor: "#e67e22", backgroundColor: "rgba(230,126,34,.12)", pointRadius: 2, borderWidth: 2, borderDash: [6, 4], tension: 0.2, spanGaps: true },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { position: "bottom" } },
      scales: {
        x: { title: { display: true, text: "Periode" } },
        y: { title: { display: true, text: "LST (°C)" } },
      },
    },
  });
}

export async function update(filters = {}) {
  if (!chart) init();
  if (!chart) return;

  const { history, forecast, testPredictions } = getData();
  const historyHasRegion = history.some((row) => Object.prototype.hasOwnProperty.call(row, "kabkota"));
  const historicalRows = history.filter((row) => {
    if (filters.region && filters.region !== "all" && historyHasRegion) {
      return String(row.kabkota).toLowerCase() === String(filters.region).toLowerCase();
    }
    return true;
  });
  const historicalByPeriod = meanByPeriod(historicalRows, "periode", (row) => toNumber(row.LST_C));

  const forecastRows = forecast.filter((row) => {
    return !filters.region || filters.region === "all" ||
      String(row.kabkota).toLowerCase() === String(filters.region).toLowerCase();
  });
  const forecastByPeriod = meanByPeriod(forecastRows, "periode", (row) => getForecastValue(row, filters.model));

  const testActualByPeriod = meanByPeriod(testPredictions, "periode_target", (row) => toNumber(row.y_true));
  const testModelKey = filters.model === "Model terpilih" ? null : filters.model;
  const testPredictionByPeriod = testModelKey
    ? meanByPeriod(testPredictions, "periode_target", (row) => toNumber(row[testModelKey]))
    : new Map();

  const labels = [...new Set([
    ...historicalByPeriod.keys(),
    ...testActualByPeriod.keys(),
    ...testPredictionByPeriod.keys(),
    ...forecastByPeriod.keys(),
  ])].sort();
  chart.data.labels = labels;
  chart.data.datasets[0].data = labels.map((period) => historicalByPeriod.get(period) ?? null);
  chart.data.datasets[1].data = labels.map((period) => testActualByPeriod.get(period) ?? null);
  chart.data.datasets[2].data = labels.map((period) => testPredictionByPeriod.get(period) ?? null);
  chart.data.datasets[3].data = labels.map((period) => forecastByPeriod.get(period) ?? null);
  chart.options.plugins.title = {
    display: true,
    text: `Rata-rata LST historis dan forecast${filters.region && filters.region !== "all" ? ` | ${filters.region}` : " | DIY"}`,
  };
  chart.update();

  const section = document.querySelector("#historical-forecast");
  let note = section?.querySelector(".historical-data-note");
  if (section && !note) {
    note = document.createElement("p");
    note.className = "historical-data-note";
    section.appendChild(note);
  }
  if (note) {
    const notes = [];
    if (!historyHasRegion && filters.region && filters.region !== "all") {
      notes.push("CSV historis tidak memiliki kolom kabkota sehingga seri historis tetap menampilkan seluruh DIY.");
    }
    if (!testModelKey && testPredictions.length) {
      notes.push("Seri prediksi data test tidak ditampilkan saat pilihan model menggunakan Model terpilih karena CSV test tidak memiliki kolom LST_terpilih.");
    }
    notes.push("Semua nilai pada grafik merupakan rata-rata per periode.");
    note.textContent = notes.join(" ");
  }
}
