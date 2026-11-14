import { getFilteredForecastRows, getForecastValue } from "../js/store.js";

function format(value) {
  return Number.isFinite(value)
    ? `${value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} °C`
    : "-";
}

function setCard(card, label, value, description) {
  if (!card) return;
  const labelEl = document.createElement("span");
  labelEl.className = "kpi-label";
  labelEl.textContent = label;
  const valueEl = document.createElement("strong");
  valueEl.className = "kpi-value";
  valueEl.textContent = value;
  const detailEl = document.createElement("small");
  detailEl.className = "kpi-description";
  detailEl.textContent = description;
  card.replaceChildren(labelEl, valueEl, detailEl);
}

export function init() {
  document.querySelectorAll(".kpi-card").forEach((card) => {
    card.textContent = "Memuat data...";
  });
}

export async function update(filters = {}) {
  const rows = getFilteredForecastRows(filters);
  const values = rows.map((row) => getForecastValue(row, filters.model)).filter(Number.isFinite);
  const mean = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : NaN;
  const min = values.length ? Math.min(...values) : NaN;
  const max = values.length ? Math.max(...values) : NaN;
  const regionLabel = filters.region === "all" ? "Seluruh DIY" : filters.region;

  const cards = [...document.querySelectorAll(".kpi-card")];
  setCard(cards[0], "Rata-rata LST prediksi", format(mean), `${filters.period || "Semua periode"} · ${regionLabel}`);
  setCard(cards[1], "LST prediksi minimum", format(min), `Model: ${filters.model || "-"}`);
  setCard(cards[2], "LST prediksi maksimum", format(max), `Model: ${filters.model || "-"}`);
  setCard(cards[3], "Jumlah grid", values.length.toLocaleString("id-ID"), "Titik grid dengan nilai prediksi tersedia");
}
