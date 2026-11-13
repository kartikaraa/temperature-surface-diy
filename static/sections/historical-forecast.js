// Section: Line chart historis vs forecast
// Container: #historical-forecast
// Endpoint : /api/timeseries
//
// REQUIREMENT
// - Library: Chart.js (sudah di-load di index.html), canvas #chart-historical-forecast.
// - Dua garis: historis (--hist) dan forecast (--forecast, putus-putus).
// - Respons mengikuti filter region dan model; opsional: band interval kepercayaan.

import { fetchJSON, renderMessage } from "../store.js";

const el = document.querySelector("#historical-forecast");

export function init() {
  // TODO: buat instance chart/peta di sini (sekali saja).
}

export async function update(filters) {
  // filters = { region, period, model }
  try {
    const data = await fetchJSON("/api/timeseries", filters);
    // TODO: render data ke container
    console.log("[historical-forecast]", data);
  } catch (err) {
    renderMessage(el, "Data tidak dapat dimuat.");
    throw err;
  }
}
