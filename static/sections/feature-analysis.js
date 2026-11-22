import { loadFeatureAnalysis } from "../js/store.js";

const section = document.querySelector("#feature-analysis");
const cards = document.querySelector("#feature-cards");
const featureMeta = document.querySelector("#feature-meta");
const activeLabel = document.querySelector("#scenario-active-label");
const resetBtn = document.querySelector("#scenario-reset");
const scenarioInput = document.querySelector("#feature-scenario");
const scenarioValue = document.querySelector("#feature-scenario-value");
const rangeMin = document.querySelector("#feature-range-min");
const rangeMax = document.querySelector("#feature-range-max");
const baselineFeatureValue = document.querySelector("#scenario-baseline-value");
const baselineLST = document.querySelector("#scenario-baseline-lst");
const estimatedLST = document.querySelector("#scenario-estimated-lst");
const changeLST = document.querySelector("#scenario-change-lst");
const scenarioStatus = document.querySelector("#feature-scenario-status");

const FEATURES = {
  NDVI: { label: "NDVI", unit: "" },
  NDBI: { label: "NDBI", unit: "" },
  elevasi: { label: "Elevasi", unit: "m" },
  kemiringan: { label: "Kemiringan", unit: "°" },
  frak_terbangun: { label: "Fraksi Terbangun", unit: "%" },
};

const REQUIRED_ELEMENTS = [
  ["#feature-analysis", section],
  ["#feature-cards", cards],
  ["#scenario-active-label", activeLabel],
  ["#scenario-reset", resetBtn],
  ["#feature-scenario", scenarioInput],
  ["#feature-scenario-value", scenarioValue],
  ["#feature-range-min", rangeMin],
  ["#feature-range-max", rangeMax],
  ["#scenario-baseline-value", baselineFeatureValue],
  ["#scenario-baseline-lst", baselineLST],
  ["#scenario-estimated-lst", estimatedLST],
  ["#scenario-change-lst", changeLST],
  ["#feature-scenario-status", scenarioStatus],
];

let analysisByFeature = new Map();
let selectedFeature = "NDVI";
let currentFilters = {};
let requestId = 0;
let initialized = false;

function formatNumber(value, digits = 2, fixed = false) {
  if (!Number.isFinite(value)) return "-";
  return value.toLocaleString("id-ID", {
    minimumFractionDigits: fixed ? digits : 0,
    maximumFractionDigits: digits,
  });
}

function formatFeatureValue(value, feature) {
  if (!Number.isFinite(value)) return "-";
  if (feature === "frak_terbangun") {
    return `${formatNumber(value * 100, 1)}%`;
  }
  if (feature === "elevasi") {
    return `${formatNumber(value, 0)} m`;
  }
  if (feature === "kemiringan") {
    return `${formatNumber(value, 1)}°`;
  }
  return formatNumber(value, 3);
}

function renderCards(features) {
  cards.replaceChildren();
  features.forEach((analysis) => {
    const isActive = analysis.feature === selectedFeature;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `variable-card${isActive ? " is-active" : ""}`;
    btn.dataset.feature = analysis.feature;
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(isActive));

    const name = document.createElement("span");
    name.className = "variable-card-name";
    name.textContent = FEATURES[analysis.feature]?.label || analysis.label;

    const value = document.createElement("span");
    value.className = "variable-card-value";
    value.textContent = formatFeatureValue(analysis.mean_x, analysis.feature);

    btn.append(name, value);
    btn.addEventListener("click", () => {
      if (selectedFeature === analysis.feature) return;
      selectedFeature = analysis.feature;
      syncActiveCard();
      renderScenario(true);
    });
    cards.appendChild(btn);
  });
}

function syncActiveCard() {
  cards.querySelectorAll(".variable-card").forEach((el) => {
    const isActive = el.dataset.feature === selectedFeature;
    el.classList.toggle("is-active", isActive);
    el.setAttribute("aria-selected", String(isActive));
  });
}

function renderScenario(resetToAverage = false) {
  changeLST.classList.remove("is-warmer", "is-cooler");
  const analysis = analysisByFeature.get(selectedFeature);
  const meta = FEATURES[selectedFeature];
  activeLabel.textContent = meta?.label || selectedFeature;

  if (!analysis || !analysis.count) {
    scenarioInput.disabled = true;
    resetBtn.disabled = true;
    scenarioValue.textContent = "-";
    rangeMin.textContent = "-";
    rangeMax.textContent = "-";
    baselineFeatureValue.textContent = "-";
    baselineLST.textContent = "-";
    estimatedLST.textContent = "-";
    changeLST.textContent = "-";
    scenarioStatus.textContent = "Data tidak tersedia.";
    return;
  }

  baselineFeatureValue.textContent = formatFeatureValue(analysis.mean_x, analysis.feature);
  baselineLST.textContent = `${formatNumber(analysis.mean_lst, 2, true)} °C`;
  rangeMin.textContent = formatFeatureValue(analysis.min_x, analysis.feature);
  rangeMax.textContent = formatFeatureValue(analysis.max_x, analysis.feature);

  const hasRange = Number.isFinite(analysis.min_x) &&
    Number.isFinite(analysis.max_x) &&
    analysis.max_x > analysis.min_x;
  const hasSlope = Number.isFinite(analysis.slope);
  scenarioInput.disabled = !hasRange || !hasSlope;

  const clampedMean = Math.min(analysis.max_x, Math.max(analysis.min_x, analysis.mean_x));

  if (hasRange) {
    scenarioInput.min = String(analysis.min_x);
    scenarioInput.max = String(analysis.max_x);
    scenarioInput.step = String(analysis.step || Math.max((analysis.max_x - analysis.min_x) / 200, 0.0001));
    if (resetToAverage || !Number.isFinite(Number(scenarioInput.value))) {
      scenarioInput.value = String(clampedMean);
    }
  } else {
    scenarioInput.value = String(analysis.mean_x);
  }

  const value = Number(scenarioInput.value);
  scenarioValue.textContent = formatFeatureValue(value, analysis.feature);

  const stepSize = Number(scenarioInput.step) || 0.01;
  resetBtn.disabled = scenarioInput.disabled || Math.abs(value - clampedMean) < stepSize * 0.6;

  if (!hasSlope) {
    estimatedLST.textContent = "-";
    changeLST.textContent = "-";
    scenarioStatus.textContent = "Variasi data belum cukup untuk simulasi.";
    return;
  }

  const estimate = analysis.mean_lst + analysis.slope * (value - analysis.mean_x);
  const rawChange = estimate - analysis.mean_lst;
  const displayChange = Math.abs(rawChange) < 0.005 ? 0 : rawChange;
  estimatedLST.textContent = `${formatNumber(estimate, 2, true)} °C`;
  changeLST.textContent = `${displayChange > 0 ? "+" : ""}${formatNumber(displayChange, 2, true)} °C`;
  changeLST.classList.toggle("is-warmer", displayChange > 0);
  changeLST.classList.toggle("is-cooler", displayChange < 0);
  scenarioStatus.textContent = "Estimasi linear · variabel lain tetap";
}

export function init() {
  const missingElements = REQUIRED_ELEMENTS
    .filter(([, element]) => !element)
    .map(([selector]) => selector);
  if (missingElements.length) {
    console.error(`Elemen analisis fitur tidak ditemukan: ${missingElements.join(", ")}`);
    return;
  }
  scenarioInput.addEventListener("input", () => renderScenario(false));
  resetBtn.addEventListener("click", () => renderScenario(true));
  initialized = true;
}

export async function update(filters = {}) {
  if (!initialized) init();
  if (!initialized) return;

  currentFilters = { ...filters };
  const thisRequest = ++requestId;
  scenarioInput.disabled = true;
  resetBtn.disabled = true;

  try {
    const result = await loadFeatureAnalysis(currentFilters);
    if (thisRequest !== requestId) return;

    if (featureMeta) {
      featureMeta.textContent = result.period_used || "-";
    }
    analysisByFeature = new Map(result.features.map((analysis) => [analysis.feature, analysis]));
    if (!analysisByFeature.has(selectedFeature) && result.features.length) {
      selectedFeature = result.features[0].feature;
    }
    renderCards(result.features);
    renderScenario(true);
  } catch (error) {
    if (thisRequest !== requestId) return;
    if (featureMeta) featureMeta.textContent = "-";
    scenarioStatus.textContent = `Gagal memuat: ${error.message}`;
    scenarioInput.disabled = true;
    resetBtn.disabled = true;
  }
}
