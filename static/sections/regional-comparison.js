import {
  getData,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

// Nama kolom nilai LST di data historis (parquet). Sesuaikan bila berbeda.
const COL_LST = "LST_C";

const section = document.querySelector("#regional-comparison");
let chart = null;

function aggregateRegion(rows, isForecast, model) {
  const groups = new Map();
  rows.forEach((row) => {
    const region = normalizeRegion(row.kabkota);
    const value = isForecast
      ? getForecastValue(row, model)
      : toNumber(row[COL_LST]);
    if (region === "all" || !Number.isFinite(value)) return;
    if (!groups.has(region)) groups.set(region, []);
    groups.get(region).push(value);
  });
  return [...groups.entries()].map(([region, values]) => ({
    region,
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
  })).sort((a, b) => b.mean - a.mean);
}

function ensureCanvas() {
  if (!section) return null;
  let canvas = section.querySelector("#chart-regional");
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "chart-regional";
    section.querySelector(".chart-box")?.appendChild(canvas);
  }
  return canvas;
}

export function init() {
  if (!section) {
    console.error("Container #regional-comparison tidak ditemukan.");
    return;
  }
  if (typeof Chart === "undefined") {
    const message = document.createElement("p");
    message.textContent = "Chart.js belum dimuat.";
    section.appendChild(message);
    return;
  }
  const canvas = ensureCanvas();
  if (!canvas || chart) return;

  chart = new Chart(canvas, {
    type: "bar",
    data: { labels: [], datasets: [{ label: "Rata-rata LST", data: [], backgroundColor: [], borderColor: [], borderWidth: 1, borderRadius: 5 }] },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        title: { display: true, text: "Rata-rata LST historis per Kabupaten/Kota" },
        tooltip: { enabled: false },
      },
      scales: {
        x: { title: { display: true, text: "LST (°C)" }, grace: "12%" },
        y: { grid: { display: false } },
      },
    },
    plugins: [{
      id: "regional-bar-value-labels",
      afterDatasetsDraw(chartInstance) {
        const dataset = chartInstance.data.datasets[0];
        const meta = chartInstance.getDatasetMeta(0);
        const context = chartInstance.ctx;
        context.save();
        context.fillStyle = getComputedStyle(chartInstance.canvas).color;
        context.font = "600 12px sans-serif";
        context.textAlign = "left";
        context.textBaseline = "middle";
        meta.data.forEach((bar, index) => {
          const value = dataset.data[index];
          if (Number.isFinite(value)) {
            context.fillText(`${Number(value).toFixed(2)} °C`, bar.x + 7, bar.y);
          }
        });
        context.restore();
      },
    }],
  });
}

export async function update(filters = {}) {
  if (!chart) init();
  if (!chart) return;

  // Perbandingan tetap menampilkan semua kabupaten/kota; filter wilayah hanya memberi
  // penanda warna. Memakai data yang sama dengan peta (cache per periode di store.js),
  // dan periode "all" diganti periode terbaru oleh loadHistory().
  const { forecast } = getData();
  const forecastRows = filters.period && filters.period !== "all"
    ? forecast.filter((row) => row.periode === filters.period)
    : [];
  const isForecast = forecastRows.length > 0;
  const rows = isForecast
    ? forecastRows
    : await loadHistory({ period: filters.period, region: "all" });
  const summary = aggregateRegion(rows, isForecast, filters.model);
  const periodShown = rows.find((row) => row.periode)?.periode ?? "-";
  const selectedRegion = filters.region && filters.region !== "all"
    ? normalizeRegion(filters.region)
    : null;

  chart.data.labels = summary.map((item) => item.region);
  chart.data.datasets[0].data = summary.map((item) => item.mean);
  chart.data.datasets[0].backgroundColor = summary.map((item) =>
    selectedRegion && item.region === selectedRegion ? "rgba(230,126,34,.9)" : "rgba(45,130,210,.72)"
  );
  chart.data.datasets[0].borderColor = summary.map((item) =>
    selectedRegion && item.region === selectedRegion ? "#b85d16" : "#2878b5"
  );
  chart.options.plugins.title.text =
    `Rata-rata LST ${isForecast ? "forecast" : "historis"} per Kabupaten/Kota | ${periodShown}`;
  chart.update();
}