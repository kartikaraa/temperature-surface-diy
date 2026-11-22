import { loadFeatureAnalysis } from "../js/store.js";

const section = document.querySelector("#feature-analysis");
const cards = document.querySelector("#feature-cards");
const featureSelect = document.querySelector("#scenario-feature");
const scenarioInput = document.querySelector("#feature-scenario");
const scenarioValue = document.querySelector("#feature-scenario-value");
const rangeMin = document.querySelector("#feature-range-min");
const rangeMax = document.querySelector("#feature-range-max");
const baselineFeatureValue = document.querySelector("#scenario-baseline-value");
const baselineLST = document.querySelector("#scenario-baseline-lst");
const estimatedLST = document.querySelector("#scenario-estimated-lst");
const changeLST = document.querySelector("#scenario-change-lst");
const summary = document.querySelector("#feature-analysis-summary");
const scenarioStatus = document.querySelector("#feature-scenario-status");

const FEATURES = {
  NDVI: { label: "NDVI", unit: "indeks" },
  NDBI: { label: "NDBI", unit: "indeks" },
  elevasi: { label: "Elevasi", unit: "m" },
  kemiringan: { label: "Kemiringan", unit: "derajat" },
  frak_terbangun: { label: "Fraksi lahan terbangun", unit: "proporsi" },
};

const REQUIRED_ELEMENTS = [
  ["#feature-analysis", section],
  ["#feature-cards", cards],
  ["#scenario-feature", featureSelect],
  ["#feature-scenario", scenarioInput],
  ["#feature-scenario-value", scenarioValue],
  ["#feature-range-min", rangeMin],
  ["#feature-range-max", rangeMax],
  ["#scenario-baseline-value", baselineFeatureValue],
  ["#scenario-baseline-lst", baselineLST],
  ["#scenario-estimated-lst", estimatedLST],
  ["#scenario-change-lst", changeLST],
  ["#feature-analysis-summary", summary],
  ["#feature-scenario-status", scenarioStatus],
];

let analysisByFeature = new Map();
let currentFilters = {};
let currentPeriod = "-";
let requestId = 0;
let initialized = false;

function formatNumber(value, digits = 2) {
  return Number.isFinite(value)
    ? value.toLocaleString("id-ID", { maximumFractionDigits: digits })
    : "-";
}

function formatFeatureValue(value, feature) {
  if (!Number.isFinite(value)) return "-";
  if (feature === "frak_terbangun") {
    return `${formatNumber(value * 100, 1)}%`;
  }
  return `${formatNumber(value, 3)} ${FEATURES[feature].unit}`;
}

function renderCards(features, period) {
  cards.replaceChildren();
  features.forEach((analysis) => {
    const card = document.createElement("article");
    card.className = "variable-card";

    const label = document.createElement("h3");
    label.textContent = analysis.label;
    const value = document.createElement("p");
    value.className = "variable-card-value";
    value.textContent = formatFeatureValue(analysis.mean_x, analysis.feature);
    const detail = document.createElement("p");
    detail.className = "variable-card-detail";
    detail.textContent = analysis.count
      ? `${analysis.count.toLocaleString("id-ID")} grid terukur`
      : "Tidak ada data terukur";

    card.append(label, value, detail);
    cards.appendChild(card);
  });
  summary.textContent =
    `Rata-rata nilai variabel pada ${period}. Baris interpolasi dikecualikan dari perhitungan.`;
}

function renderScenario(resetToAverage = false) {
  changeLST.classList.remove("is-warmer", "is-cooler");
  const analysis = analysisByFeature.get(featureSelect.value);
  if (!analysis || !analysis.count) {
    scenarioInput.disabled = true;
    scenarioValue.textContent = "-";
    rangeMin.textContent = "-";
    rangeMax.textContent = "-";
    baselineFeatureValue.textContent = "-";
    baselineLST.textContent = "-";
    estimatedLST.textContent = "-";
    changeLST.textContent = "-";
    scenarioStatus.textContent = "Tidak ada data terukur untuk variabel ini.";
    return;
  }

  baselineFeatureValue.textContent = formatFeatureValue(analysis.mean_x, analysis.feature);
  baselineLST.textContent = `${formatNumber(analysis.mean_lst)} °C`;
  rangeMin.textContent = formatFeatureValue(analysis.min_x, analysis.feature);
  rangeMax.textContent = formatFeatureValue(analysis.max_x, analysis.feature);

  const hasRange = Number.isFinite(analysis.min_x) &&
    Number.isFinite(analysis.max_x) &&
    analysis.max_x > analysis.min_x;
  const hasSlope = Number.isFinite(analysis.slope);
  scenarioInput.disabled = !hasRange || !hasSlope;

  if (hasRange) {
    scenarioInput.min = String(analysis.min_x);
    scenarioInput.max = String(analysis.max_x);
    scenarioInput.step = String(analysis.step || Math.max((analysis.max_x - analysis.min_x) / 200, 0.0001));
    if (resetToAverage || !Number.isFinite(Number(scenarioInput.value))) {
      scenarioInput.value = String(Math.min(
        analysis.max_x,
        Math.max(analysis.min_x, analysis.mean_x),
      ));
    }
  } else {
    scenarioInput.value = String(analysis.mean_x);
  }

  const value = Number(scenarioInput.value);
  scenarioValue.textContent = formatFeatureValue(value, analysis.feature);
  if (!hasSlope) {
    estimatedLST.textContent = "-";
    changeLST.textContent = "-";
    scenarioStatus.textContent = "Data belum cukup bervariasi untuk menghitung skenario.";
    return;
  }

  const estimate = analysis.mean_lst + analysis.slope * (value - analysis.mean_x);
  const change = estimate - analysis.mean_lst;
  estimatedLST.textContent = `${formatNumber(estimate)} °C`;
  changeLST.textContent = `${change > 0 ? "+" : ""}${formatNumber(change)} °C`;
  changeLST.classList.toggle("is-warmer", change > 0.005);
  changeLST.classList.toggle("is-cooler", change < -0.005);
  scenarioStatus.textContent =
    `Skenario ${FEATURES[analysis.feature].label} ${formatFeatureValue(value, analysis.feature)} ` +
    `dibandingkan dengan rata-rata historis periode ${currentPeriod}.`;
}

export function init() {
  const missingElements = REQUIRED_ELEMENTS
    .filter(([, element]) => !element)
    .map(([selector]) => selector);
  if (missingElements.length) {
    console.error(`Elemen analisis fitur tidak ditemukan: ${missingElements.join(", ")}`);
    return;
  }
  featureSelect.addEventListener("change", () => renderScenario(true));
  scenarioInput.addEventListener("input", () => renderScenario());
  initialized = true;
}

export async function update(filters = {}) {
  if (!initialized) init();
  if (!initialized) return;

  currentFilters = { ...filters };
  const thisRequest = ++requestId;
  summary.textContent = "Memuat nilai variabel...";
  scenarioStatus.textContent = "Memuat data skenario...";
  scenarioInput.disabled = true;

  try {
    const result = await loadFeatureAnalysis(currentFilters);
    if (thisRequest !== requestId) return;

    currentPeriod = result.period_used || "-";
    analysisByFeature = new Map(result.features.map((analysis) => [analysis.feature, analysis]));
    renderCards(result.features, result.period_used);
    renderScenario(true);
  } catch (error) {
    if (thisRequest !== requestId) return;
    summary.textContent = `Nilai variabel gagal dimuat: ${error.message}`;
    scenarioStatus.textContent = "Simulasi tidak tersedia karena data analisis gagal dimuat.";
    scenarioInput.disabled = true;
  }
}
