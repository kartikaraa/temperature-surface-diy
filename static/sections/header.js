import {
  getAvailableModels,
  getAvailablePeriods,
  getAvailableRegions,
  getFilters,
  setFilters,
} from "../js/store.js";

const regionSelect = document.querySelector("#filter-region");
const periodSelect = document.querySelector("#filter-period");
const modelSelect = document.querySelector("#filter-model");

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

export async function init() {
  const regions = [
    { value: "all", label: "Semua wilayah" },
    ...getAvailableRegions().map((region) => ({ value: region, label: region })),
  ];
  const periods = [
    { value: "all", label: "Semua periode" },
    ...getAvailablePeriods().map((period) => ({ value: period, label: period })),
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
  const latestPeriod = getAvailablePeriods().at(-1) || "all";
  const initialModel = models.some((item) => item.value === current.model)
    ? current.model
    : (models.some((item) => item.value === "LightGBM") ? "LightGBM" : models[0]?.value || "");
  const initialPeriod = periods.some((item) => item.value === current.period) && current.period !== "all"
    ? current.period
    : latestPeriod;

  fillSelect(regionSelect, regions, "all");
  fillSelect(periodSelect, periods, initialPeriod);
  fillSelect(modelSelect, models, initialModel);
  setFilters({ region: "all", period: initialPeriod, model: initialModel });

  regionSelect?.addEventListener("change", () => setFilters({ region: regionSelect.value }));
  periodSelect?.addEventListener("change", () => setFilters({ period: periodSelect.value }));
  modelSelect?.addEventListener("change", () => setFilters({ model: modelSelect.value }));
}
