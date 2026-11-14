import {
  getFilteredForecastRows,
  getForecastValue,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

const mapElement = document.querySelector("#map");
let map = null;
let markerLayer = null;
let legendControl = null;

const PALETTE = [
  "#2c7bb6", "#00a6ca", "#00ccbc", "#90eb9d", "#ffff8c",
  "#f9d057", "#f29e2e", "#e76818", "#d7191c",
];

function getColor(value, min, max) {
  if (!Number.isFinite(value)) return "#bdbdbd";
  const ratio = max === min ? 0.5 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  return PALETTE[Math.min(PALETTE.length - 1, Math.floor(ratio * PALETTE.length))];
}

function updateLegend(min, max) {
  if (!map) return;
  if (legendControl) map.removeControl(legendControl);
  legendControl = L.control({ position: "bottomright" });
  legendControl.onAdd = () => {
    const box = L.DomUtil.create("div", "lst-map-legend");
    box.style.cssText = "background:#fff;padding:8px 10px;border-radius:6px;box-shadow:0 1px 5px #0003;font-size:12px;";
    const title = document.createElement("strong");
    title.textContent = "LST (°C)";
    const ramp = document.createElement("div");
    ramp.style.cssText = "display:flex;gap:2px;margin:6px 0;";
    PALETTE.forEach((color) => {
      const item = document.createElement("span");
      item.style.cssText = `display:block;width:17px;height:9px;background:${color};`;
      ramp.appendChild(item);
    });
    const labels = document.createElement("div");
    labels.style.cssText = "display:flex;justify-content:space-between;gap:25px;";
    const minText = document.createElement("span");
    minText.textContent = Number.isFinite(min) ? min.toFixed(1) : "-";
    const maxText = document.createElement("span");
    maxText.textContent = Number.isFinite(max) ? max.toFixed(1) : "-";
    labels.append(minText, maxText);
    box.append(title, ramp, labels);
    return box;
  };
  legendControl.addTo(map);
}

function popupContent(row, value, filters) {
  const container = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = row.kabkota || "Titik grid";
  const lines = [
    `LST: ${value.toFixed(2)} °C`,
    `Periode: ${row.periode || filters.period || "-"}`,
    `Model: ${filters.model === "Model terpilih" ? (row.model_terpilih || "Model terpilih") : (filters.model || "-")}`,
    `Koordinat: ${toNumber(row.lat)?.toFixed(5) ?? "-"}, ${toNumber(row.lon)?.toFixed(5) ?? "-"}`,
  ];
  container.appendChild(title);
  lines.forEach((line) => {
    const paragraph = document.createElement("div");
    paragraph.textContent = line;
    container.appendChild(paragraph);
  });
  return container;
}

export function init() {
  if (!mapElement) {
    console.error("Container #map tidak ditemukan.");
    return;
  }
  if (map) return;
  if (typeof L === "undefined") {
    mapElement.textContent = "Leaflet belum dimuat. Periksa library Leaflet pada index.html.";
    return;
  }

  map = L.map(mapElement).setView([-7.8, 110.4], 9);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  }).addTo(map);
}

export async function update(filters = {}) {
  if (!map) init();
  if (!map) return;

  const rows = getFilteredForecastRows(filters).filter((row) =>
    Number.isFinite(toNumber(row.lon)) && Number.isFinite(toNumber(row.lat))
  );
  const points = rows.map((row) => ({ row, value: getForecastValue(row, filters.model) }))
    .filter((item) => Number.isFinite(item.value));
  let min = Infinity;
  let max = -Infinity;
  points.forEach(({ value }) => {
    min = Math.min(min, value);
    max = Math.max(max, value);
  });
  if (!points.length) {
    min = NaN;
    max = NaN;
  }

  if (markerLayer) map.removeLayer(markerLayer);
  markerLayer = L.layerGroup();
  const renderer = L.canvas({ padding: 0.5 });

  points.forEach(({ row, value }) => {
    const region = normalizeRegion(row.kabkota);
    const selectedRegion = filters.region && filters.region !== "all"
      ? normalizeRegion(filters.region)
      : null;
    const selected = selectedRegion && region === selectedRegion;
    const marker = L.circleMarker([toNumber(row.lat), toNumber(row.lon)], {
      renderer,
      radius: selected ? 4 : 3,
      fillColor: getColor(value, min, max),
      stroke: false,
      fillOpacity: selectedRegion && !selected ? 0.25 : 0.82,
    });
    marker.bindTooltip(`${row.kabkota || "Titik grid"}: ${value.toFixed(2)} °C`);
    marker.bindPopup(popupContent(row, value, filters));
    markerLayer.addLayer(marker);
  });

  markerLayer.addTo(map);
  updateLegend(min, max);

  if (points.length) {
    const bounds = L.latLngBounds(points.map(({ row }) => [toNumber(row.lat), toNumber(row.lon)]));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [18, 18], maxZoom: 11 });
  }
  map.invalidateSize();

  let note = mapElement.parentElement?.querySelector(".map-data-note");
  if (!note && mapElement.parentElement) {
    note = document.createElement("p");
    note.className = "map-data-note";
    mapElement.parentElement.appendChild(note);
  }
  if (note) {
    note.textContent = `${points.length.toLocaleString("id-ID")} titik grid ditampilkan. Setiap titik merepresentasikan koordinat pusat grid dari CSV forecast.`;
  }
}
