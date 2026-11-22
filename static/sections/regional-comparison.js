import {
  getData,
  getFilters,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  setFilters,
  toNumber,
} from "../js/store.js";

const COL_LST = "LST_C";

const section = document.querySelector("#regional-comparison");
const regionalMeta = document.querySelector("#regional-meta");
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
    message.className = "state-msg";
    message.textContent = "Chart.js belum dimuat.";
    section.appendChild(message);
    return;
  }
  const canvas = ensureCanvas();
  if (!canvas || chart) return;

  chart = new Chart(canvas, {
    type: "bar",
    data: {
      labels: [],
      datasets: [{
        label: "Rata-rata LST",
        data: [],
        backgroundColor: [],
        borderRadius: 6,
        barThickness: 28,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { right: 54, left: 2, top: 4, bottom: 2 } },
      onHover: (event, elements) => {
        if (event.native?.target) {
          event.native.target.style.cursor = elements.length ? "pointer" : "default";
        }
      },
      onClick: (_event, elements) => {
        if (!elements.length) return;
        const clickedRegion = chart.data.labels[elements[0].index];
        if (!clickedRegion) return;
        const current = normalizeRegion(getFilters().region);
        setFilters({ region: current === clickedRegion ? "all" : clickedRegion });
      },
      plugins: {
        legend: { display: false },
        title: { display: false },
        tooltip: {
          backgroundColor: "#121c26",
          padding: 10,
          cornerRadius: 6,
          displayColors: false,
          callbacks: {
            label: (ctx) => `${Number(ctx.parsed.x).toFixed(2)} °C (klik untuk filter)`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: "#eef2f6" },
          border: { display: false },
          ticks: {
            color: "#5f6f7e",
            font: { family: "IBM Plex Sans, sans-serif", size: 11 },
            callback: (v) => `${v}°`,
          },
          grace: "10%",
        },
        y: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: "#121c26",
            font: { family: "IBM Plex Sans, sans-serif", size: 12, weight: "500" },
          },
        },
      },
    },
    plugins: [{
      id: "regional-bar-value-labels",
      afterDatasetsDraw(chartInstance) {
        const dataset = chartInstance.data.datasets[0];
        const meta = chartInstance.getDatasetMeta(0);
        const ctx = chartInstance.ctx;
        ctx.save();
        ctx.fillStyle = "#121c26";
        ctx.font = "600 12px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        meta.data.forEach((bar, index) => {
          const value = dataset.data[index];
          if (Number.isFinite(value)) {
            ctx.fillText(`${Number(value).toFixed(2)} °C`, bar.x + 8, bar.y);
          }
        });
        ctx.restore();
      },
    }],
  });
}

export async function update(filters = {}) {
  if (!chart) init();
  if (!chart) return;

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
  chart.data.datasets[0].backgroundColor = summary.map((item) => {
    if (selectedRegion) {
      return item.region === selectedRegion ? "#d95826" : "rgba(29, 111, 165, 0.25)";
    }
    return isForecast ? "rgba(217, 88, 38, 0.82)" : "rgba(29, 111, 165, 0.82)";
  });
  chart.update();

  if (regionalMeta) {
    regionalMeta.textContent = periodShown;
  }
}
