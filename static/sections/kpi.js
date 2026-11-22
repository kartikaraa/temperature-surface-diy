import {
  getData,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

const COL_LST = "LST_C";

function format(value) {
  return Number.isFinite(value)
    ? `${value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} °C`
    : "-";
}

function setCard(card, label, value, sub = "") {
  if (!card) return;
  const labelEl = document.createElement("span");
  labelEl.className = "kpi-label";
  labelEl.textContent = label;
  const valueEl = document.createElement("strong");
  valueEl.className = "kpi-value";
  valueEl.textContent = value;

  if (sub) {
    const subEl = document.createElement("span");
    subEl.className = "kpi-sub";
    subEl.textContent = sub;
    card.replaceChildren(labelEl, valueEl, subEl);
  } else {
    card.replaceChildren(labelEl, valueEl);
  }
}

export function init() {
  const labels = ["Rata-rata LST", "Minimum", "Maksimum", "Titik Grid"];
  document.querySelectorAll(".kpi-card").forEach((card, index) => {
    setCard(card, labels[index] || "-", "-");
  });
}

export async function update(filters = {}) {
  const cards = [...document.querySelectorAll(".kpi-card")];

  const { forecast } = getData();
  const forecastRows = filters.period && filters.period !== "all"
    ? forecast.filter((row) => row.periode === filters.period)
    : [];
  const isForecast = forecastRows.length > 0;

  let rows;
  try {
    rows = isForecast
      ? forecastRows
      : await loadHistory({ period: filters.period, region: "all" });
  } catch (error) {
    cards.forEach((card) => setCard(card, "Error", "-"));
    throw error;
  }

  const selectedRegion = filters.region && filters.region !== "all"
    ? normalizeRegion(filters.region)
    : null;
  const values = rows
    .filter((row) => !selectedRegion || normalizeRegion(row.kabkota) === selectedRegion)
    .map((row) => isForecast
      ? getForecastValue(row, filters.model)
      : toNumber(row[COL_LST]))
    .filter((value) => Number.isFinite(value));

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  values.forEach((value) => {
    sum += value;
    if (value < min) min = value;
    if (value > max) max = value;
  });
  const mean = values.length ? sum / values.length : NaN;
  if (!values.length) {
    min = NaN;
    max = NaN;
  }

  const periodShown = rows.find((row) => row.periode)?.periode ?? "-";
  const spread = Number.isFinite(min) && Number.isFinite(max)
    ? `Rentang ${(max - min).toLocaleString("id-ID", { maximumFractionDigits: 1 })} °C`
    : "";

  setCard(cards[0], "Rata-rata LST", format(mean), selectedRegion ?? "Seluruh DIY");
  setCard(cards[1], "Minimum", format(min));
  setCard(cards[2], "Maksimum", format(max), spread);
  setCard(cards[3], "Titik Grid", values.length.toLocaleString("id-ID"), periodShown);
}
