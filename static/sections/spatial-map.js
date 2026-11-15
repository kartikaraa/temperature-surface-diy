import {
  getData,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

// Nama kolom di data historis (parquet). Sesuaikan bila berbeda.
const COL_LST = "LST_C";
const COL_LAT = "lat";
const COL_LON = "lon";

const mapElement = document.querySelector("#map");
let map = null;
let markerLayer = null;
let legendControl = null;
let lastKey = null;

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
    box.style.cssText = "background:#fff;color:#1b2530;padding:8px 10px;border-radius:6px;box-shadow:0 1px 5px #0003;font-size:12px;";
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

function popupContent({ row, value, lat, lon, isForecast }) {
  const container = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = row.kabkota || "Titik grid";
  container.appendChild(title);
  [
    `${isForecast ? "LST forecast" : "LST historis"}: ${value.toFixed(2)} °C`,
    `Periode: ${row.periode ?? "-"}`,
    `Koordinat: ${lat.toFixed(5)}, ${lon.toFixed(5)}`,
  ].forEach((line) => {
    const paragraph = document.createElement("div");
    paragraph.textContent = line;
    container.appendChild(paragraph);
  });
  return container;
}

function setNote(text) {
  let note = mapElement.parentElement?.querySelector(".map-data-note");
  if (!note && mapElement.parentElement) {
    note = document.createElement("p");
    note.className = "map-data-note";
    mapElement.parentElement.appendChild(note);
  }
  if (note) note.textContent = text;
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

  const { forecast } = getData();
  const forecastRows = filters.period && filters.period !== "all"
    ? forecast.filter((row) => row.periode === filters.period)
    : [];
  const isForecast = forecastRows.length > 0;
  const key = `${filters.period}|${filters.region}|${isForecast ? filters.model : "historical"}`;
  if (key === lastKey) return;

  // Periode forecast diambil dari CSV forecast; periode lain tetap memakai data historis.
  const rows = isForecast
    ? forecastRows
    : await loadHistory({ period: filters.period, region: "all" });
  lastKey = key;

  const points = rows
    .map((row) => ({
      row,
      value: isForecast
        ? getForecastValue(row, filters.model)
        : toNumber(row[COL_LST]),
      lat: toNumber(row[COL_LAT]),
      lon: toNumber(row[COL_LON]),
    }))
    .filter((p) => Number.isFinite(p.value) && Number.isFinite(p.lat) && Number.isFinite(p.lon));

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

  const selectedRegion = filters.region && filters.region !== "all"
    ? normalizeRegion(filters.region)
    : null;
  const isSelected = (p) => selectedRegion && normalizeRegion(p.row.kabkota) === selectedRegion;

  if (markerLayer) map.removeLayer(markerLayer);
  markerLayer = L.layerGroup();
  const renderer = L.canvas({ padding: 0.5 });

  points.forEach((p) => {
    const selected = isSelected(p);
    const marker = L.circleMarker([p.lat, p.lon], {
      renderer,
      radius: selected ? 4 : 3,
      fillColor: getColor(p.value, min, max),
      stroke: false,
      fillOpacity: selectedRegion && !selected ? 0.25 : 0.82,
    });
    // Konten dibuat saat dibuka (function), bukan untuk puluhan ribu titik sekaligus.
    marker.bindTooltip(() => `${p.row.kabkota || "Titik grid"}: ${p.value.toFixed(2)} °C`);
    marker.bindPopup(() => popupContent({ ...p, isForecast }));
    markerLayer.addLayer(marker);
  });

  markerLayer.addTo(map);
  updateLegend(min, max);

  const focus = selectedRegion ? points.filter(isSelected) : points;
  const target = focus.length ? focus : points;
  if (target.length) {
    const bounds = L.latLngBounds(target.map((p) => [p.lat, p.lon]));
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [18, 18], maxZoom: 11 });
  }
  map.invalidateSize();

  const periodShown = points[0]?.row.periode ?? "-";
  setNote(`${isForecast ? "LST forecast" : "LST historis"} periode ${periodShown}: ${points.length.toLocaleString("id-ID")} titik grid ditampilkan.`);
}