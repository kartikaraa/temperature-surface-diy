// Section: Peta interaktif DIY
// Container: #map
// Endpoint : /api/map
//
// REQUIREMENT
// - Library: Leaflet (sudah di-load), container #map, pusat sekitar [-7.8, 110.4].
// - Poligon/choropleth kabupaten/kota DIY diwarnai berdasarkan LST, dengan popup/tooltip.
// - Perlu file GeoJSON batas wilayah; backend menyajikannya lewat /api/map.

import { fetchJSON, renderMessage } from "../store.js";

const el = document.querySelector("#map");

export function init() {
  // TODO: buat instance chart/peta di sini (sekali saja).
}

export async function update(filters) {
  // filters = { region, period, model }
  try {
    const data = await fetchJSON("/api/map", filters);
    // TODO: render data ke container
    console.log("[spatial-map]", data);
  } catch (err) {
    renderMessage(el, "Data tidak dapat dimuat.");
    throw err;
  }
}
