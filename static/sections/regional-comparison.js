// Section: Bar chart LST per kabupaten/kota
// Container: #regional-comparison
// Endpoint : /api/regional
//
// REQUIREMENT
// - Chart.js bar chart pada canvas #chart-regional.
// - Satu bar per kabupaten/kota (Sleman, Bantul, Kulon Progo, Gunungkidul, Kota Yogyakarta).
// - Mengikuti filter periode; sorot wilayah yang sedang dipilih di filter.

import { fetchJSON, renderMessage } from "../store.js";

const el = document.querySelector("#regional-comparison");

export function init() {
  // TODO: buat instance chart/peta di sini (sekali saja).
}

export async function update(filters) {
  // filters = { region, period, model }
  try {
    const data = await fetchJSON("/api/regional", filters);
    // TODO: render data ke container
    console.log("[regional-comparison]", data);
  } catch (err) {
    renderMessage(el, "Data tidak dapat dimuat.");
    throw err;
  }
}
