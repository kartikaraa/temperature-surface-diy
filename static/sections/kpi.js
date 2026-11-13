// Section: KPI cards
// Container: #kpi-section .kpi-grid
// Endpoint : /api/kpi
//
// REQUIREMENT
// - 4 kartu (.kpi-card[data-kpi=1..4]) dalam grid 2x2 (sudah ada di CSS).
// - Isi tiap kartu: label, nilai, satuan (°C), dan perubahan dibanding periode sebelumnya.
// - Tentukan 4 metrik dengan tim (contoh: LST rata-rata, maksimum, minimum, anomali).

import { fetchJSON, renderMessage } from "../store.js";

const el = document.querySelector("#kpi-section .kpi-grid");

export function init() {
  // TODO: buat instance chart/peta di sini (sekali saja).
}

export async function update(filters) {
  // filters = { region, period, model }
  try {
    const data = await fetchJSON("/api/kpi", filters);
    // TODO: render data ke container
    console.log("[kpi]", data);
  } catch (err) {
    renderMessage(el, "Data tidak dapat dimuat.");
    throw err;
  }
}
