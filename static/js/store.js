// Shared state filter + helper fetch. Dipakai oleh semua section.
// Jangan ubah isi file ini tanpa memberi tahu tim.

const state = { region: "all", period: "all", model: null };
const listeners = new Set();

export const getFilters = () => ({ ...state });

export function setFilters(patch) {
  Object.assign(state, patch);
  listeners.forEach((fn) => fn(getFilters()));
}

export function onFilterChange(fn) {
  listeners.add(fn);
}

// GET /api/... dengan query params dari filter. Nilai "all" dikirim apa adanya;
// backend menafsirkannya sebagai tanpa filter.
export async function fetchJSON(path, params = {}) {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== null && v !== undefined)
  );
  const res = await fetch(`${path}?${qs}`);
  if (!res.ok) throw new Error(`${path} gagal (${res.status})`);
  return res.json();
}

export function renderMessage(el, text) {
  el.innerHTML = `<p class="state-msg">${text}</p>`;
}
