import { getData, getForecastValue, loadTimeseries, toNumber } from "../js/store.js";

const canvas = document.querySelector("#chart-historical-forecast");
const historicalMeta = document.querySelector("#historical-meta");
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
        {
          label: "Historis",
          data: [],
          borderColor: "#1d6fa5",
          backgroundColor: "rgba(29, 111, 165, 0.08)",
          fill: true,
          pointRadius: 0,
          pointHoverRadius: 4,
          borderWidth: 2,
          tension: 0.25,
          spanGaps: true,
        },
        {
          label: "Prediksi test",
          data: [],
          borderColor: "#6d59a8",
          pointRadius: 1.8,
          pointHoverRadius: 4,
          borderWidth: 1.75,
          borderDash: [4, 3],
          tension: 0.2,
          spanGaps: true,
        },
        {
          label: "Forecast",
          data: [],
          borderColor: "#d95826",
          backgroundColor: "rgba(217, 88, 38, 0.08)",
          fill: true,
          pointRadius: 2.2,
          pointHoverRadius: 4.5,
          borderWidth: 2.2,
          borderDash: [6, 4],
          tension: 0.25,
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        title: { display: false },
        legend: {
          position: "bottom",
          labels: {
            boxWidth: 12,
            boxHeight: 3,
            padding: 16,
            color: "#334155",
            font: { family: "IBM Plex Sans, sans-serif", size: 12, weight: "500" },
          },
        },
        tooltip: {
          backgroundColor: "#121c26",
          padding: 10,
          cornerRadius: 6,
          callbacks: {
            label: (ctx) => {
              const v = ctx.parsed.y;
              return Number.isFinite(v) ? ` ${ctx.dataset.label}: ${v.toFixed(2)} °C` : null;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { color: "#e1e7ed" },
          ticks: {
            color: "#5f6f7e",
            maxTicksLimit: 10,
            font: { family: "IBM Plex Sans, sans-serif", size: 11 },
          },
        },
        y: {
          grid: { color: "#eef2f6" },
          border: { display: false },
          ticks: {
            color: "#5f6f7e",
            font: { family: "IBM Plex Sans, sans-serif", size: 11 },
            callback: (v) => `${v}°`,
          },
        },
      },
    },
  });
}

export async function update(filters = {}) {
  if (!chart) init();
  if (!chart) return;

  const { forecast, testPredictions } = getData();

  const { historical = [] } = await loadTimeseries(filters);
  const historicalByPeriod = new Map(
    historical.filter((p) => Number.isFinite(p.lst)).map((p) => [p.periode, p.lst]),
  );
  const forecastRows = forecast.filter((row) => {
    return !filters.region || filters.region === "all" ||
      String(row.kabkota).toLowerCase() === String(filters.region).toLowerCase();
  });
  const forecastByPeriod = meanByPeriod(forecastRows, "periode", (row) => getForecastValue(row, filters.model));

  const testModelKey = filters.model === "Model terpilih" ? null : filters.model;
  const testPredictionByPeriod = testModelKey
    ? meanByPeriod(testPredictions, "periode_target", (row) => toNumber(row[testModelKey]))
    : new Map();

  const labels = [...new Set([
    ...historicalByPeriod.keys(),
    ...testPredictionByPeriod.keys(),
    ...forecastByPeriod.keys(),
  ])].sort();

  chart.data.labels = labels;
  chart.data.datasets[0].data = labels.map((period) => historicalByPeriod.get(period) ?? null);
  chart.data.datasets[1].data = labels.map((period) => testPredictionByPeriod.get(period) ?? null);
  chart.data.datasets[2].data = labels.map((period) => forecastByPeriod.get(period) ?? null);
  chart.data.datasets[1].hidden = !testModelKey || testPredictionByPeriod.size === 0;
  chart.update();

  if (historicalMeta) {
    historicalMeta.textContent = filters.region && filters.region !== "all"
      ? filters.region
      : "Seluruh DIY";
  }
}
