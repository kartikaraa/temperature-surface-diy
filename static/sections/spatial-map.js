import {
  getData,
  getFilters,
  getForecastValue,
  loadHistory,
  normalizeRegion,
  toNumber,
} from "../js/store.js";

const COL_LST = "LST_C";
const COL_LAT = "lat";
const COL_LON = "lon";
const BOUNDARY_URL = "/static/data/Batas_kabkota_DIY.geojson";

const mapElement = document.querySelector("#map");
const mapMeta = document.querySelector("#map-meta");
const layerSelect = document.querySelector("#map-layer");

let map = null;
let markerLayer = null;
let boundaryLayer = null;
let boundaryData = null;
let legendControl = null;
let lastKey = null;
let lastFittedRegion = null;
let currentFilters = {};

const LAYERS = {
  LST: {
    label: "LST",
    legendTitle: "LST (°C)",
    palette: [
      "#2c7bb6", "#00a6ca", "#00ccbc", "#90eb9d", "#ffff8c",
      "#f9d057", "#f29e2e", "#e76818", "#d7191c",
    ],
    scale: "minmax",
    format: (v) => `${v.toFixed(2)} °C`,
    legendFormat: (v) => `${v.toFixed(1)}°`,
  },
  NDVI: {
    label: "NDVI",
    legendTitle: "NDVI",
    palette: [
      "#a6611a", "#c9944d", "#e6d29d", "#d9ef8b",
      "#91cf60", "#4daf4a", "#1a9850", "#006837",
    ],
    scale: "quantile",
    format: (v) => v.toFixed(3),
    legendFormat: (v) => v.toFixed(2),
  },
  NDBI: {
    label: "NDBI",
    legendTitle: "NDBI",
    palette: [
      "#2b83ba", "#66c2a5", "#abdda4", "#e6f598",
      "#fee08b", "#fdae61", "#f46d43", "#d7191c",
    ],
    scale: "quantile",
    format: (v) => v.toFixed(3),
    legendFormat: (v) => v.toFixed(2),
  },
  elevasi: {
    label: "Elevasi",
    legendTitle: "Elevasi (m)",
    palette: [
      "#2c7fb8", "#7fcdbb", "#c7e9b4", "#fee391",
      "#fe9929", "#cc4c02", "#7f2704",
    ],
    scale: "zero-p98",
    format: (v) => `${Math.round(v).toLocaleString("id-ID")} m`,
    legendFormat: (v, isMax) => `${Math.round(v).toLocaleString("id-ID")}${isMax ? "+" : ""}`,
  },
  kemiringan: {
    label: "Kemiringan",
    legendTitle: "Kemiringan (°)",
    palette: [
      "#fef0d9", "#fdd49e", "#fdbb84", "#fc8d59",
      "#ef6548", "#d7301f", "#990000",
    ],
    scale: "zero-p98",
    format: (v) => `${v.toFixed(1)}°`,
    legendFormat: (v, isMax) => `${v.toFixed(0)}°${isMax ? "+" : ""}`,
  },
  frak_terbangun: {
    label: "Fraksi Terbangun",
    legendTitle: "Fraksi Terbangun (%)",
    palette: [
      "#e2e8f0", "#cbd5e1", "#fed976", "#feb24c",
      "#fd8d3c", "#f03b20", "#bd0026",
    ],
    scale: "unit",
    format: (v) => `${(v * 100).toFixed(1)}%`,
    legendFormat: (v) => `${Math.round(v * 100)}%`,
  },
};

function getActiveLayerKey(isForecast) {
  if (isForecast) return "LST";
  const key = layerSelect?.value;
  return LAYERS[key] ? key : "LST";
}

function computeScaleBounds(values, mode) {
  if (!values.length) return [NaN, NaN];
  if (mode === "unit") return [0, 1];

  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (mode === "minmax") return [sorted[0], sorted[n - 1]];

  const p02 = sorted[Math.floor((n - 1) * 0.02)];
  const p98 = sorted[Math.floor((n - 1) * 0.98)];
  if (mode === "zero-p98") return [0, p98 > 0 ? p98 : sorted[n - 1]];
  return p98 > p02 ? [p02, p98] : [sorted[0], sorted[n - 1]];
}

function getColor(value, min, max, palette) {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max)) return "#bdbdbd";
  const ratio = max === min ? 0.5 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  return palette[Math.min(palette.length - 1, Math.floor(ratio * palette.length))];
}

function updateLegend(min, max, layerCfg) {
  if (!map) return;
  if (legendControl) map.removeControl(legendControl);
  legendControl = L.control({ position: "bottomright" });
  legendControl.onAdd = () => {
    const box = L.DomUtil.create("div", "lst-map-legend");
    const title = document.createElement("span");
    title.className = "lst-map-legend-title";
    title.textContent = layerCfg.legendTitle;

    const ramp = document.createElement("div");
    ramp.className = "lst-map-legend-ramp";
    layerCfg.palette.forEach((color) => {
      const item = document.createElement("span");
      item.style.background = color;
      ramp.appendChild(item);
    });

    const labels = document.createElement("div");
    labels.className = "lst-map-legend-labels";
    const minText = document.createElement("span");
    minText.textContent = Number.isFinite(min) ? layerCfg.legendFormat(min, false) : "-";
    const maxText = document.createElement("span");
    maxText.textContent = Number.isFinite(max) ? layerCfg.legendFormat(max, true) : "-";
    labels.append(minText, maxText);

    box.append(title, ramp, labels);
    return box;
  };
  legendControl.addTo(map);
}

function popupContent({ row, value, lat, lon, isForecast, layerKey, layerCfg }) {
  const container = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = row.kabkota || "Titik grid";
  container.appendChild(title);

  const metricLabel = layerKey === "LST"
    ? (isForecast ? "LST Forecast" : "LST Historis")
    : layerCfg.label;

  [
    `${metricLabel}: ${layerCfg.format(value)}`,
    `Periode: ${row.periode ?? "-"}`,
    `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
  ].forEach((line) => {
    const paragraph = document.createElement("div");
    paragraph.textContent = line;
    container.appendChild(paragraph);
  });
  return container;
}

function boundaryStyle(feature, selectedRegion) {
  const name = normalizeRegion(feature?.properties?.GAUL2_NAME || feature?.properties?.kabkota);
  if (selectedRegion) {
    if (name === selectedRegion) {
      return {
        color: "#0f172a",
        weight: 2.4,
        opacity: 0.95,
        fill: false,
      };
    }
    return {
      color: "#475569",
      weight: 1.1,
      opacity: 0.45,
      dashArray: "4 4",
      fill: false,
    };
  }
  return {
    color: "#1e293b",
    weight: 1.5,
    opacity: 0.78,
    fill: false,
  };
}

function renderBoundaries(selectedRegion = null) {
  if (!boundaryLayer || !boundaryData) return;
  boundaryLayer.clearLayers();
  L.geoJSON(boundaryData, {
    pane: "boundaryPane",
    interactive: false,
    style: (feature) => boundaryStyle(feature, selectedRegion),
  }).addTo(boundaryLayer);
}

async function ensureBoundaries(selectedRegion = null) {
  if (boundaryData) {
    renderBoundaries(selectedRegion);
    return;
  }
  try {
    const res = await fetch(BOUNDARY_URL);
    if (!res.ok) return;
    boundaryData = await res.json();
    renderBoundaries(selectedRegion);
  } catch (error) {
    console.warn("Batas kab/kota gagal dimuat:", error);
  }
}

export function init() {
  if (!mapElement) {
    console.error("Container #map tidak ditemukan.");
    return;
  }
  if (map) return;
  if (typeof L === "undefined") {
    mapElement.textContent = "Leaflet belum dimuat.";
    return;
  }

  map = L.map(mapElement, {
    zoomControl: true,
    minZoom: 4,
    maxZoom: 18,
  }).setView([-7.85, 110.4], 9);

  const boundaryPane = map.createPane("boundaryPane");
  boundaryPane.style.zIndex = "450";
  boundaryPane.style.pointerEvents = "none";

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  }).addTo(map);

  markerLayer = L.layerGroup().addTo(map);
  boundaryLayer = L.layerGroup().addTo(map);

  L.control.layers(
    null,
    {
      "Sebaran data": markerLayer,
      "Batas Kab/Kota": boundaryLayer,
    },
    { position: "topright" },
  ).addTo(map);

  layerSelect?.addEventListener("change", () => {
    lastKey = null;
    update(Object.keys(currentFilters).length ? currentFilters : getFilters());
  });

  ensureBoundaries(null);
}

export async function update(filters = {}) {
  if (!map) init();
  if (!map) return;

  currentFilters = { ...filters };

  const { forecast } = getData();
  const forecastRows = filters.period && filters.period !== "all"
    ? forecast.filter((row) => row.periode === filters.period)
    : [];
  const isForecast = forecastRows.length > 0;

  if (layerSelect) {
    if (isForecast) layerSelect.value = "LST";
    layerSelect.disabled = isForecast;
  }

  const layerKey = getActiveLayerKey(isForecast);
  const layerCfg = LAYERS[layerKey];
  const regionKey = filters.region || "all";
  const key = `${layerKey}|${filters.period}|${regionKey}|${isForecast ? filters.model : "historical"}`;
  if (key === lastKey) return;

  const rows = isForecast
    ? forecastRows
    : await loadHistory({ period: filters.period, region: "all" });
  lastKey = key;

  const points = rows
    .map((row) => ({
      row,
      value: layerKey === "LST"
        ? (isForecast ? getForecastValue(row, filters.model) : toNumber(row[COL_LST]))
        : toNumber(row[layerKey]),
      lat: toNumber(row[COL_LAT]),
      lon: toNumber(row[COL_LON]),
    }))
    .filter((p) => Number.isFinite(p.value) && Number.isFinite(p.lat) && Number.isFinite(p.lon));

  const [scaleMin, scaleMax] = computeScaleBounds(
    points.map((p) => p.value),
    layerCfg.scale,
  );

  const selectedRegion = filters.region && filters.region !== "all"
    ? normalizeRegion(filters.region)
    : null;
  const isSelected = (p) => selectedRegion && normalizeRegion(p.row.kabkota) === selectedRegion;

  markerLayer.clearLayers();
  const renderer = L.canvas({ padding: 0.5 });

  points.forEach((p) => {
    const selected = isSelected(p);
    const marker = L.circleMarker([p.lat, p.lon], {
      renderer,
      radius: selected ? 4 : 3.2,
      fillColor: getColor(p.value, scaleMin, scaleMax, layerCfg.palette),
      stroke: false,
      fillOpacity: selectedRegion && !selected ? 0.2 : 0.84,
    });
    marker.bindTooltip(() => `${p.row.kabkota || "Grid"}: ${layerCfg.format(p.value)}`);
    marker.bindPopup(() => popupContent({
      ...p,
      isForecast,
      layerKey,
      layerCfg,
    }));
    markerLayer.addLayer(marker);
  });

  ensureBoundaries(selectedRegion);
  updateLegend(scaleMin, scaleMax, layerCfg);

  if (lastFittedRegion !== regionKey) {
    const focus = selectedRegion ? points.filter(isSelected) : points;
    const target = focus.length ? focus : points;
    if (target.length) {
      const bounds = L.latLngBounds(target.map((p) => [p.lat, p.lon]));
      if (bounds.isValid()) {
        map.fitBounds(bounds, {
          padding: selectedRegion ? [24, 24] : [36, 36],
          maxZoom: selectedRegion ? 11 : 10,
        });
      }
    }
    lastFittedRegion = regionKey;
  }
  map.invalidateSize();

  const periodShown = points[0]?.row.periode ?? "-";
  if (mapMeta) {
    mapMeta.textContent = `${periodShown} · ${points.length.toLocaleString("id-ID")} grid`;
  }
}
