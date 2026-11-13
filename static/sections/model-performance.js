// Section: Performa model forecast
// Container: #model-performance-content
// Endpoint : /api/model-performance
//
// REQUIREMENT
// - Container #model-performance-content (kosong, bebas dirancang).
// - Tampilkan metrik evaluasi model terpilih (contoh: MAE, RMSE, MAPE, R²),
//   idealnya perbandingan antar model dalam tabel atau chart.

import { fetchJSON, renderMessage } from "../store.js";

const el = document.querySelector("#model-performance-content");

export function init() {
  // TODO: buat instance chart/peta di sini (sekali saja).
}

export async function update(filters) {
  // filters = { region, period, model }
  try {
    const data = await fetchJSON("/api/model-performance", filters);
    // TODO: render data ke container
    console.log("[model-performance]", data);
  } catch (err) {
    renderMessage(el, "Data tidak dapat dimuat.");
    throw err;
  }
}
