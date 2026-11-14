// Pusat pengambilan data dashboard.
// Saat ini data dibaca dari CSV statis. Bagian visualisasi hanya menggunakan
// fungsi pada file ini sehingga sumber data dapat diganti ke FastAPI kemudian.

const DATA_URLS = {
  forecast: new URL("../data/forecast_final_per_sel.csv", import.meta.url),
  metrics: new URL("../data/metrik_gabungan.csv", import.meta.url),
  ablation: new URL("../data/ablasi.csv", import.meta.url),
  testPredictions: new URL("../data/prediksi_test.csv", import.meta.url),
  horizonMetrics: new URL("../data/rmse_per_horizon.csv", import.meta.url),
  history: new URL("../data/LST_NDVI_DIY_300m_bulanan_v4_2026_interpolated.csv", import.meta.url),
};

const MODEL_COLUMNS = [
  "Klimatologi mentah",
  "Klimatologi",
  "Persistence anomali",
  "ETS",
  "SAR",
  "LightGBM",
  "Random Forest",
  "ETS +lambda",
  "SAR +lambda",
  "LightGBM +lambda",
  "Random Forest +lambda",
];

const state = {
  data: null,
  filters: { region: "all", period: "all", model: "Model terpilih" },
  listeners: new Set(),
};

function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function cleanCSVValue(value) {
  return decodeEntities(value)
    .trim()
    .replace(/^\*+|\*+$/g, "");
}

function normalizeHeader(value) {
  return cleanCSVValue(String(value ?? "").replace(/^\uFEFF/, ""))
    .replace(/^\"|\"$/g, "");
}

// Parser CSV sederhana yang mendukung koma dan baris baru di dalam tanda kutip.
function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => String(value).trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((value) => String(value).trim() !== "")) rows.push(row);
  }

  if (!rows.length) return [];
  const headers = rows[0].map(normalizeHeader);

  return rows.slice(1).map((values) => {
    const record = {};
    headers.forEach((header, index) => {
      record[header] = cleanCSVValue(values[index] ?? "");
    });
    return record;
  });
}

async function readCSV(url, label, required = false) {
  const response = await fetch(url);
  if (!response.ok) {
    const message = `Gagal membaca ${label}: HTTP ${response.status} (${url.pathname})`;
    if (required) throw new Error(message);
    console.warn(message);
    return [];
  }
  return parseCSV(await response.text());
}

export async function loadDashboardData({ includeHistoricalData = true } = {}) {
  if (state.data) return state.data;

  const entries = await Promise.all([
    readCSV(DATA_URLS.forecast, "forecast_final_per_sel.csv", true),
    readCSV(DATA_URLS.metrics, "metrik_gabungan.csv", true),
    readCSV(DATA_URLS.ablation, "ablasi.csv"),
    includeHistoricalData ? readCSV(DATA_URLS.testPredictions, "prediksi_test.csv") : Promise.resolve([]),
    readCSV(DATA_URLS.horizonMetrics, "rmse_per_horizon.csv"),
    includeHistoricalData
      ? readCSV(DATA_URLS.history, "LST_NDVI_DIY_300m_bulanan.csv", true)
      : Promise.resolve([]),
  ]);

  const [forecast, metrics, ablation, testPredictions, horizonMetrics, history] = entries;
  if (!forecast.length) throw new Error("forecast_final_per_sel.csv tidak memiliki baris data.");

  state.data = { forecast, metrics, ablation, testPredictions, horizonMetrics, history };
  return state.data;
}

export function getData() {
  if (!state.data) throw new Error("Data belum dimuat. Jalankan loadDashboardData() terlebih dahulu.");
  return state.data;
}

export function toNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(number) ? number : null;
}

export function normalizeRegion(value) {
  if (!value || String(value).toLowerCase() === "all") return "all";
  const text = String(value).trim().toLowerCase().replace(/\s+/g, " ");
  const aliases = {
    "gunungkidul": "Gunungkidul",
    "gunung kidul": "Gunungkidul",
    "kulonprogo": "Kulon Progo",
    "kulon progo": "Kulon Progo",
    "sleman": "Sleman",
    "bantul": "Bantul",
    "kota yogyakarta": "Kota Yogyakarta",
    "yogyakarta": "Kota Yogyakarta",
  };
  return aliases[text] || String(value).trim();
}

export function getAvailableModels() {
  const { forecast } = getData();
  const headers = new Set(Object.keys(forecast[0] || {}));
  return ["Model terpilih", ...MODEL_COLUMNS.filter((model) => headers.has(model))];
}

export function getAvailableRegions() {
  const { forecast } = getData();
  return [...new Set(forecast.map((row) => normalizeRegion(row.kabkota)).filter(Boolean))]
    .filter((region) => region !== "all")
    .sort((a, b) => a.localeCompare(b, "id"));
}

export function getAvailablePeriods() {
  const { forecast } = getData();
  return [...new Set(forecast.map((row) => row.periode).filter(Boolean))].sort();
}

export function getFilters() {
  return { ...state.filters };
}

export function setFilters(nextFilters = {}) {
  state.filters = { ...state.filters, ...nextFilters };
  const filters = getFilters();
  state.listeners.forEach((listener) => listener(filters));
}

export function onFilterChange(callback) {
  state.listeners.add(callback);
  return () => state.listeners.delete(callback);
}

export function getFilteredForecastRows(filters = {}, includeRegion = true) {
  const { forecast } = getData();
  return forecast.filter((row) => {
    const periodMatches = !filters.period || filters.period === "all" || row.periode === filters.period;
    const selectedRegion = normalizeRegion(filters.region);
    const regionMatches = !includeRegion || selectedRegion === "all" ||
      normalizeRegion(row.kabkota) === selectedRegion;
    return periodMatches && regionMatches;
  });
}

export function getForecastValue(row, model) {
  const key = model === "Model terpilih" ? "LST_terpilih" : (model || "LightGBM");
  return toNumber(row[key]) ?? toNumber(row.LST_terpilih);
}
