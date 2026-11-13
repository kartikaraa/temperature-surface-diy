// Section: header + filter (wilayah, periode, model). Sudah berfungsi.
// Opsi diambil dari GET /api/filters.

import { fetchJSON, setFilters } from "../store.js";

const fill = (select, items, allLabel) => {
  select.innerHTML = "";
  if (allLabel) select.add(new Option(allLabel, "all"));
  items.forEach((it) => select.add(new Option(it.label, it.value)));
};

export async function init() {
  const region = document.getElementById("filter-region");
  const period = document.getElementById("filter-period");
  const model = document.getElementById("filter-model");

  try {
    const opts = await fetchJSON("/api/filters");
    // { regions:[{value,label}], periods:[{value:"2024-05",label:"May 2024"}], models:[{value,label}] }
    fill(region, opts.regions, "Semua wilayah");
    fill(period, opts.periods, "Semua periode");
    fill(model, opts.models);
    setFilters({ model: model.value || null });
  } catch (err) {
    console.error("Gagal memuat opsi filter:", err);
  }

  region.addEventListener("change", () => setFilters({ region: region.value }));
  period.addEventListener("change", () => setFilters({ period: period.value }));
  model.addEventListener("change", () => setFilters({ model: model.value }));
}

export function update() {} // header tidak bereaksi terhadap filter
