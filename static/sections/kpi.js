import {
  getData,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

// Nama kolom nilai LST di data historis (parquet). Sesuaikan bila berbeda.
const COL_LST = "LST_C";

function format(value) {
  return Number.isFinite(value)
    ? `${value.toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} °C`
    : "-";
}

function setCard(card, label, value, description = "") {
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
  const cards = [...document.querySelectorAll(".kpi-card")];

  const { forecast } = getData();
  const forecastRows = filters.period && filters.period !== "all"
    ? forecast.filter((row) => row.periode === filters.period)
    : [];
  const isForecast = forecastRows.length > 0;

  let rows;
  try {
    // Periode forecast memakai data forecast; periode lain memakai data historis.
    rows = isForecast
      ? forecastRows
      : await loadHistory({ period: filters.period, region: "all" });
  } catch (error) {
    cards.forEach((card) => { card.textContent = "Data tidak dapat dimuat."; });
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

  // Loop biasa (bukan Math.min(...values)) agar aman untuk puluhan ribu titik.
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  values.forEach((value) => {
    sum += value;
    if (value < min) min = value;
    if (value > max) max = value;
  });
  const mean = values.length ? sum / values.length : NaN;
  if (!values.length) { min = NaN; max = NaN; }

  const periodShown = rows.find((row) => row.periode)?.periode ?? "-";
  const context = `${periodShown} · ${selectedRegion ?? "Seluruh DIY"}`;

  setCard(cards[0], "Rata-rata LST", format(mean), context);
  setCard(cards[1], "LST minimum", format(min), context);
  setCard(cards[2], "LST maksimum", format(max), context);
  setCard(cards[3], "Jumlah grid", values.length.toLocaleString("id-ID"), "Titik grid dengan nilai LST tersedia");
}
