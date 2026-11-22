import { getData } from "../js/store.js";

const container = document.querySelector("#model-performance-content");
const modelMeta = document.querySelector("#model-meta");

function numberOrNull(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function format(value, digits = 3) {
  const number = numberOrNull(value);
  return number === null
    ? "-"
    : number.toLocaleString("id-ID", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

function renderMetrics(row) {
  const cards = document.createElement("div");
  cards.className = "model-performance-cards";
  [
    { label: "RMSE", value: `${format(row.RMSE)} °C` },
    { label: "MAE", value: `${format(row.MAE)} °C` },
    { label: "Bias", value: `${format(row.Bias)} °C` },
    { label: "R²", value: format(row["R2 LST"]) },
  ].forEach((item) => {
    const card = document.createElement("div");
    card.className = "model-metric-card";
    const label = document.createElement("span");
    label.className = "model-metric-label";
    label.textContent = item.label;
    const value = document.createElement("strong");
    value.className = "model-metric-value";
    value.textContent = item.value;
    card.append(label, value);
    cards.appendChild(card);
  });
  container.appendChild(cards);
}

export function init() {
  if (!container) {
    console.error("Container #model-performance-content tidak ditemukan.");
    return;
  }
  container.replaceChildren();
}

export async function update(filters = {}) {
  if (!container) return;
  const { metrics, forecast } = getData();
  container.replaceChildren();

  let selectedMetricModel = filters.model;
  if (selectedMetricModel === "Model terpilih") {
    const counts = new Map();
    forecast.forEach((row) => {
      const model = row.model_terpilih;
      if (model) counts.set(model, (counts.get(model) || 0) + 1);
    });
    selectedMetricModel = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "LightGBM";
  }

  const selected = metrics.find((row) => row.model === selectedMetricModel)
    || metrics.find((row) => row.model === "LightGBM")
    || metrics[0];

  if (modelMeta) {
    modelMeta.textContent = selected?.model || "-";
  }

  if (!selected) {
    const empty = document.createElement("p");
    empty.className = "state-msg";
    empty.textContent = "Metrik tidak tersedia.";
    container.appendChild(empty);
    return;
  }
  renderMetrics(selected);
}
