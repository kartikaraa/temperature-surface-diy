import {
  getAvailableModels,
  getAvailablePeriods,
  getAvailableRegions,
  getData,
  getFilters,
  onFilterChange,
  setFilters,
} from "../js/store.js";

const regionSelect = document.querySelector("#filter-region");
const periodSelect = document.querySelector("#filter-period");
const modelSelect = document.querySelector("#filter-model");
const prevBtn = document.querySelector("#period-prev");
const nextBtn = document.querySelector("#period-next");
const modeBadge = document.querySelector("#period-mode-badge");

let sortedPeriods = [];
let forecastPeriodSet = new Set();

function fillSelect(select, options, selectedValue) {
  if (!select) return;
  select.replaceChildren();
  options.forEach(({ value, label }) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    option.selected = value === selectedValue;
    select.appendChild(option);
  });
}

function fillGroupedPeriods(select, periods, forecastSet, selectedValue) {
  if (!select) return;
  select.replaceChildren();

  const histPeriods = periods.filter((p) => !forecastSet.has(p));
  const fcPeriods = periods.filter((p) => forecastSet.has(p));

  const appendGroup = (label, items) => {
    if (!items.length) return;
    const group = document.createElement("optgroup");
    group.label = label;
    items.forEach((period) => {
      const option = document.createElement("option");
      option.value = period;
      option.textContent = period;
      option.selected = period === selectedValue;
      group.appendChild(option);
    });
    select.appendChild(group);
  };

  appendGroup("Historis", histPeriods);
  appendGroup("Forecast", fcPeriods);
}

function syncHeaderUI(filters) {
  if (regionSelect && filters.region !== undefined) {
    regionSelect.value = filters.region;
  }
  if (periodSelect && filters.period !== undefined && sortedPeriods.includes(filters.period)) {
    periodSelect.value = filters.period;
  }
  if (modelSelect && filters.model !== undefined) {
    modelSelect.value = filters.model;
  }

  const idx = sortedPeriods.indexOf(filters.period);
  if (prevBtn) prevBtn.disabled = idx <= 0;
  if (nextBtn) nextBtn.disabled = idx === -1 || idx >= sortedPeriods.length - 1;

  if (modeBadge) {
    const isForecast = forecastPeriodSet.has(filters.period);
    modeBadge.textContent = isForecast ? "Forecast" : "Historis";
    modeBadge.classList.toggle("is-forecast", isForecast);
    modeBadge.classList.toggle("is-historical", !isForecast);
  }
}

export async function init() {
  const { forecast } = getData();
  forecastPeriodSet = new Set(
    forecast.map((row) => String(row.periode || "").trim()).filter(Boolean),
  );
  sortedPeriods = getAvailablePeriods();

  const regions = [
    { value: "all", label: "Seluruh DIY" },
    ...getAvailableRegions().map((region) => ({ value: region, label: region })),
  ];

  const allowedModels = new Set([
    "Model terpilih",
    "ETS",
    "SAR",
    "LightGBM",
    "Random Forest",
    "ETS +lambda",
    "SAR +lambda",
    "LightGBM +lambda",
    "Random Forest +lambda",
  ]);
  const models = getAvailableModels()
    .filter((model) => allowedModels.has(model))
    .map((model) => ({ value: model, label: model }));

  const current = getFilters();
  const latestPeriod = sortedPeriods.at(-1) || "all";
  const initialModel = models.some((item) => item.value === current.model)
    ? current.model
    : (models.some((item) => item.value === "LightGBM") ? "LightGBM" : models[0]?.value || "");
  const initialPeriod = sortedPeriods.includes(current.period)
    ? current.period
    : latestPeriod;

  fillSelect(regionSelect, regions, "all");
  fillGroupedPeriods(periodSelect, sortedPeriods, forecastPeriodSet, initialPeriod);
  fillSelect(modelSelect, models, initialModel);

  const initialFilters = { region: "all", period: initialPeriod, model: initialModel };
  setFilters(initialFilters);
  syncHeaderUI(initialFilters);

  onFilterChange(syncHeaderUI);

  regionSelect?.addEventListener("change", () => setFilters({ region: regionSelect.value }));
  periodSelect?.addEventListener("change", () => setFilters({ period: periodSelect.value }));
  modelSelect?.addEventListener("change", () => setFilters({ model: modelSelect.value }));

  prevBtn?.addEventListener("click", () => {
    const idx = sortedPeriods.indexOf(getFilters().period);
    if (idx > 0) setFilters({ period: sortedPeriods[idx - 1] });
  });

  nextBtn?.addEventListener("click", () => {
    const idx = sortedPeriods.indexOf(getFilters().period);
    if (idx !== -1 && idx < sortedPeriods.length - 1) {
      setFilters({ period: sortedPeriods[idx + 1] });
    }
  });
}
