// Pusat pengambilan data dashboard.
// Semua data diambil dari FastAPI (api.py). Bagian visualisasi hanya memakai
// fungsi yang diekspor di file ini. Dashboard harus dibuka lewat server
// FastAPI (uvicorn api:app), bukan dengan membuka file HTML langsung.

const API = {
  filters: "/api/filters",
  forecast: "/api/forecast",
  metrics: "/api/metrics",
  ablation: "/api/ablation",
  testPredictions: "/api/test-predictions",
  horizonMetrics: "/api/horizon-metrics",
  history: "/api/history",
  timeseries: "/api/timeseries",
  featureAnalysis: "/api/feature-analysis",
};

const HISTORY_CACHE_LIMIT = 5;

const state = {
  data: null,
  filters: { region: "all", period: "all", model: "Model terpilih" },
  listeners: new Set(),
  historyCache: new Map(),
  timeseriesCache: new Map(),
};

// GET JSON. Endpoint opsional (required=false) mengembalikan `fallback` bila gagal.
async function fetchJSON(path, { params = {}, label = path, required = false, fallback = [] } = {}) {
  const query = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== null && v !== undefined && v !== "")
  ).toString();

  let response;
  try {
    response = await fetch(query ? `${path}?${query}` : path);
  } catch (error) {
    const message = `Gagal menghubungi ${label}: ${error.message}`;
    if (required) throw new Error(message);
    console.warn(message);
    return fallback;
  }

  if (!response.ok) {
    let detail = "";
    try { detail = (await response.json()).detail ?? ""; } catch { /* bukan JSON */ }
    const message = `Gagal membaca ${label}: HTTP ${response.status}${detail ? ` (${detail})` : ""}`;
    if (required) throw new Error(message);
    console.warn(message);
    return fallback;
  }
  return response.json();
}

// includeHistoricalData=true juga memuat prediksi_test. Data historis per koordinat
// sangat besar sehingga tidak dimuat di sini; ambil per periode dengan loadHistory().
export async function loadDashboardData({ includeHistoricalData = true } = {}) {
  console.log(`Memuat data dashboard (includeHistoricalData=${includeHistoricalData})...`);
  // Cache hanya dipakai jika sudah memuat sebanyak yang diminta sekarang.
  if (state.data && (!includeHistoricalData || state.data.full)) return state.data;

  const [options, forecast, metrics, ablation, testPredictions, horizonMetrics] = await Promise.all([
    fetchJSON(API.filters, { label: "/api/filters", required: true, fallback: {} }),
    fetchJSON(API.forecast, { label: "forecast", required: true }),
    fetchJSON(API.metrics, { label: "metrik_gabungan", required: true }),
    fetchJSON(API.ablation, { label: "ablasi" }),
    includeHistoricalData
      ? fetchJSON(API.testPredictions, { label: "prediksi_test" })
      : Promise.resolve([]),
    fetchJSON(API.horizonMetrics, { label: "rmse_per_horizon" }),
  ]);

  if (!forecast.length) throw new Error("Data forecast kosong.");

  state.data = {
    options, forecast, metrics, ablation, testPredictions, horizonMetrics,
    full: includeHistoricalData,
  };
  return state.data;
}

// Data historis per koordinat untuk satu periode (wajib), opsional per wilayah.
export async function loadHistory(overrides = {}) {
  const { region } = { ...getFilters(), ...overrides };
  let { period } = { ...getFilters(), ...overrides };

  // Data per koordinat terlalu besar untuk "semua periode": pakai periode terbaru.
  if (!period || period === "all") {
    const periods = getAvailablePeriods();
    period = periods[periods.length - 1];
  }

  const key = `${period}|${normalizeRegion(region)}`;
  if (!state.historyCache.has(key)) {
    const request = fetchJSON(API.history, {
      params: { period, region },
      label: "data historis",
      required: true,
    }).catch((error) => {
      state.historyCache.delete(key); // jangan cache request yang gagal
      throw error;
    });
    state.historyCache.set(key, request);
    if (state.historyCache.size > HISTORY_CACHE_LIMIT) {
      state.historyCache.delete(state.historyCache.keys().next().value);
    }
  }
  return state.historyCache.get(key);
}

export async function loadTimeseries(overrides = {}) {
  const { region, model } = { ...getFilters(), ...overrides };
  const key = `${normalizeRegion(region)}|${model}`;
  if (!state.timeseriesCache.has(key)) {
    state.timeseriesCache.set(
      key,
      await fetchJSON(API.timeseries, {
        params: { region, model },
        label: "deret waktu",
        required: true,
        fallback: {},
      })
    );
  }
  return state.timeseriesCache.get(key);
}

export async function loadFeatureAnalysis(overrides = {}) {
  const { region, period } = { ...getFilters(), ...overrides };
  return fetchJSON(API.featureAnalysis, {
    params: { region, period },
    label: "nilai variabel",
    required: true,
  });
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

// Opsi filter berasal dari /api/filters (periode dari data historis).
export function getAvailableModels() {
  return getData().options.models ?? ["Model terpilih"];
}

export function getAvailableRegions() {
  return getData().options.regions ?? [];
}

export function getAvailablePeriods() {
  const { options, forecast } = getData();
  const periods = new Set(options.periods ?? []);
  forecast.forEach((row) => {
    if (row.periode) periods.add(String(row.periode).trim());
  });
  return [...periods].filter(Boolean).sort();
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