"""Backend FastAPI untuk dashboard LST DIY (sumber data untuk store.js).

Jalankan:  uvicorn api:app --reload      lalu buka http://127.0.0.1:8000

ASUMSI yang perlu dicek (ubah konstanta di bawah bila beda):
  - semua file ada di DATA_DIR (default: folder `data/` di samping api.py)
  - forecast_final_per_sel.csv punya kolom `kabkota`, `periode`, `LST_terpilih`
    dan kolom model (lihat MODEL_COLUMNS)
  - all_interpolated_new.parquet punya kolom periode (salah satu dari PERIOD_KEYS)
    dan kolom `kabkota`
"""
import html
import math
import os
from functools import lru_cache
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

BASE = Path(__file__).parent
DATA_DIR = Path(os.environ.get("DATA_DIR", BASE / "static/data"))

FILES = {
    "forecast": "forecast_final_per_sel.csv",
    "metrics": "metrik_gabungan.csv",
    "ablation": "ablasi.csv",
    "test_predictions": "prediksi_test.csv",
    "horizon_metrics": "rmse_per_horizon.csv",
    "history": "all_interpolated_regression_krigging.parquet",
}
REQUIRED = {"forecast", "metrics"}  # history dicek saat diakses (lihat history_path)

COL_REGION, COL_PERIOD, COL_LST = "kabkota", "periode", "LST_C"
PERIOD_KEYS = ["periode", "tanggal", "date", "bulan"]
MODEL_COLUMNS = [
    "ETS", "SAR", "LightGBM", "Random Forest",
    "ETS +lambda", "SAR +lambda", "LightGBM +lambda", "Random Forest +lambda",
]
REGION_ALIASES = {
    "gunungkidul": "Gunungkidul", "gunung kidul": "Gunungkidul",
    "kulonprogo": "Kulon Progo", "kulon progo": "Kulon Progo",
    "sleman": "Sleman", "bantul": "Bantul",
    "kota yogyakarta": "Kota Yogyakarta", "yogyakarta": "Kota Yogyakarta",
}
FEATURE_COLUMNS = {
    "NDVI": "Indeks vegetasi (NDVI)",
    "NDBI": "Indeks lahan terbangun (NDBI)",
    "elevasi": "Elevasi",
    "kemiringan": "Kemiringan",
    "frak_terbangun": "Fraksi lahan terbangun",
}
FEATURE_UNITS = {
    "NDVI": "indeks",
    "NDBI": "indeks",
    "elevasi": "m",
    "kemiringan": "derajat",
    "frak_terbangun": "proporsi",
}

app = FastAPI(title="Dashboard LST DIY")


# ---------- Pembersihan data ----------
def clean_value(v):
    if not isinstance(v, str):
        return v
    return html.unescape(v).strip().strip("*").strip()


def normalize_region(v) -> str:
    if v is None or str(v).strip().lower() == "all":
        return "all"
    text = " ".join(str(v).strip().lower().split())
    return REGION_ALIASES.get(text, str(v).strip())


def records(df: pd.DataFrame):
    return df.astype(object).where(df.notna(), None).to_dict("records")


def read_csv(key: str) -> pd.DataFrame:
    path = DATA_DIR / FILES[key]
    print(f"Membaca {key} dari {path}")
    if not path.exists():
        if key in REQUIRED:
            raise FileNotFoundError(f"File wajib tidak ditemukan: {path}")
        return pd.DataFrame()
    df = pd.read_csv(path, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    df.columns = [clean_value(c).strip('"') for c in df.columns]
    df = df.apply(lambda col: col.map(clean_value))
    for c in df.columns:  # kolom yang seluruh isinya angka dijadikan numerik
        nums = pd.to_numeric(df[c].str.replace(",", "", regex=False), errors="coerce")
        if nums.notna().sum() == (df[c] != "").sum() and nums.notna().any():
            df[c] = nums
    return df


# ---------- Forecast (dimuat sekali saat start) ----------
forecast = read_csv("forecast")
if COL_REGION in forecast.columns:
    forecast[COL_REGION] = forecast[COL_REGION].map(normalize_region)


# ---------- Historis (parquet) ----------
def history_path() -> Path:
    path = DATA_DIR / FILES["history"]
    print(path)
    if not path.exists():
        raise HTTPException(500, f"File historis tidak ditemukan: {path}")
    return path


def find_period_key(names) -> str:
    key = next((c for c in names if str(c).lower() in PERIOD_KEYS), None)
    if key is None:
        raise HTTPException(500, f"Kolom periode tidak ditemukan. Kolom yang ada: {list(names)}")
    return key


def to_period(col: pd.Series) -> pd.Series:
    """Seragamkan periode menjadi 'YYYY-MM' bila bertipe tanggal; selain itu string bersih."""
    if pd.api.types.is_datetime64_any_dtype(col):
        return col.dt.strftime("%Y-%m")
    return col.astype(str).map(clean_value)


@lru_cache(maxsize=1)
def history_periods() -> list[str]:
    """Daftar periode: hanya kolom periode yang dibaca dari parquet (murah)."""
    path = history_path()
    key = find_period_key(pq.read_schema(path).names)
    col = pd.read_parquet(path, columns=[key])[key]
    return sorted(to_period(col).dropna().unique())


@lru_cache(maxsize=1)
def read_history() -> pd.DataFrame:
    """Seluruh data historis, di-cache di memori setelah request pertama.
    Perhatian: ukuran memori ~ ukuran file parquet (terdekompresi)."""
    print(f"Membaca historis dari {history_path()}")
    path = history_path()
    df = pd.read_parquet(path)
    key = find_period_key(df.columns)
    df[COL_PERIOD] = to_period(df[key])
    if COL_REGION in df.columns:
        df[COL_REGION] = df[COL_REGION].map(normalize_region)
    return df


@lru_cache(maxsize=32)
def history_series(region: str) -> list[dict]:
    """Rata-rata LST historis per periode (seluruh koordinat dalam wilayah)."""
    df = read_history()
    if COL_LST not in df.columns:
        raise HTTPException(500, f"Kolom `{COL_LST}` tidak ada di data historis. Kolom: {list(df.columns)}")
    if region != "all":
        df = df[df[COL_REGION] == region]
    s = df.groupby(COL_PERIOD)[COL_LST].mean().sort_index()
    return [{"periode": p, "lst": None if pd.isna(v) else round(float(v), 3)} for p, v in s.items()]


def forecast_series(region: str, model: str) -> list[dict]:
    """Rata-rata LST forecast per periode untuk model yang dipilih."""
    df = forecast if region == "all" else forecast[forecast[COL_REGION] == region]
    col = "LST_terpilih" if model == "Model terpilih" else model
    if col not in df.columns:  # sama seperti getForecastValue() di store.js
        col = "LST_terpilih"
    s = pd.to_numeric(df[col], errors="coerce").groupby(df[COL_PERIOD]).mean().sort_index()
    return [{"periode": p, "lst": None if pd.isna(v) else round(float(v), 3)} for p, v in s.items()]


# ---------- Batas simulasi fitur (keseluruhan data) ----------
def calculate_nice_bounds(feature: str, raw_min: float, raw_max: float) -> tuple[float, float, float]:
    """Menghitung batas min, max yang rapi dan step untuk simulasi skenario variabel."""
    f_lower = feature.lower()
    if f_lower in ("ndvi", "ndbi"):
        return -1.0, 1.0, 0.01

    if "frak" in f_lower or (raw_min >= 0 and raw_max <= 1.0 and raw_max > 0):
        return 0.0, 1.0, 0.01

    span = raw_max - raw_min
    if span <= 0:
        return float(raw_min), float(raw_max), 0.01

    if span > 1000:
        unit = 100.0
        step = 10.0
    elif span > 200:
        unit = 50.0
        step = 5.0
    elif span > 50:
        unit = 10.0
        step = 0.5
    elif span > 10:
        unit = 5.0
        step = 0.1
    elif span > 2:
        unit = 1.0
        step = 0.05
    else:
        unit = 0.1
        step = 0.01

    nice_min = math.floor(raw_min / unit) * unit
    if raw_min >= 0:
        nice_min = max(0.0, nice_min)
    nice_max = math.ceil(raw_max / unit) * unit

    if nice_min == int(nice_min):
        nice_min = int(nice_min)
    if nice_max == int(nice_max):
        nice_max = int(nice_max)

    return float(nice_min), float(nice_max), float(step)


@lru_cache(maxsize=1)
def global_feature_bounds() -> dict[str, dict[str, float]]:
    """Batas simulasi min, max, dan step dari keseluruhan data historis."""
    df = read_history()
    bounds = {}
    for feature in FEATURE_COLUMNS:
        if feature in df.columns:
            s = pd.to_numeric(df[feature], errors="coerce").dropna()
            raw_min = float(s.min()) if not s.empty else 0.0
            raw_max = float(s.max()) if not s.empty else 1.0
        else:
            raw_min, raw_max = 0.0, 1.0

        nice_min, nice_max, step = calculate_nice_bounds(feature, raw_min, raw_max)
        bounds[feature] = {
            "min_x": nice_min,
            "max_x": nice_max,
            "step": step,
        }
    return bounds


# ---------- API ----------
@app.get("/api/filters")
def get_filters():
    """Opsi dropdown header."""
    models = [m for m in MODEL_COLUMNS if m in forecast.columns]
    forecast_periods = (
        forecast[COL_PERIOD].dropna().astype(str).str.strip().unique().tolist()
        if COL_PERIOD in forecast.columns
        else []
    )
    periods = sorted(set(history_periods()) | set(forecast_periods))
    return {
        "regions": sorted(r for r in forecast[COL_REGION].unique() if r),
        "periods": periods,
        "models": ["Model terpilih", *models],
    }


@app.get("/api/timeseries")
def get_timeseries(region: str = "all", model: str = "Model terpilih"):
    """Deret waktu historis dan forecast; tidak terpengaruh filter periode."""
    region = normalize_region(region)
    return {"historical": history_series(region), "forecast": forecast_series(region, model)}


@app.get("/api/forecast")
def get_forecast(region: str = "all", period: str = "all"):
    """Baris forecast, difilter seperti getFilteredForecastRows() di store.js."""
    df = forecast
    if period != "all":
        df = df[df[COL_PERIOD] == period]
    if normalize_region(region) != "all":
        df = df[df[COL_REGION] == normalize_region(region)]
    return records(df)


@app.get("/api/history")
def get_history(period: str = "all", region: str = "all"):
    """Baris historis (per koordinat) untuk satu periode, opsional per wilayah."""
    df = read_history()
    df = df[df[COL_PERIOD] == period]
    if normalize_region(region) != "all":
        if COL_REGION not in df.columns:
            raise HTTPException(500, f"Kolom `{COL_REGION}` tidak ada di data historis.")
        df = df[df[COL_REGION] == normalize_region(region)]
    return records(df)


@app.get("/api/feature-analysis")
def get_feature_analysis(
    period: str = "all",
    region: str = "all",
):
    """Nilai fitur historis dan garis skenario linear satu fitur."""
    df = read_history()
    available_periods = sorted(df[COL_PERIOD].dropna().astype(str).unique())
    if not available_periods:
        raise HTTPException(500, "Data historis tidak memiliki periode.")
    if period == "all":
        period_used = available_periods[-1]
    elif period in available_periods:
        period_used = period
    else:
        prior_periods = [value for value in available_periods if value <= period]
        period_used = prior_periods[-1] if prior_periods else available_periods[0]

    rows = df[df[COL_PERIOD] == period_used]
    normalized_region = normalize_region(region)
    if normalized_region != "all":
        if COL_REGION not in rows.columns:
            raise HTTPException(500, f"Kolom `{COL_REGION}` tidak ada di data historis.")
        rows = rows[rows[COL_REGION] == normalized_region]

    global_bounds = global_feature_bounds()
    feature_summaries = []
    for feature, label in FEATURE_COLUMNS.items():
        if feature not in rows.columns or COL_LST not in rows.columns:
            raise HTTPException(500, f"Kolom `{feature}` atau `{COL_LST}` tidak ada di data historis.")

        interpolation_columns = ["LST_C_interp", f"{feature}_interp"]
        interpolation_columns = list(dict.fromkeys(
            column for column in interpolation_columns if column in rows.columns
        ))
        interpolated = pd.Series(False, index=rows.index)
        for column in interpolation_columns:
            flag = rows[column]
            if pd.api.types.is_bool_dtype(flag):
                interpolated |= flag.fillna(True)
            else:
                interpolated |= flag.astype(str).str.strip().str.lower().isin({"true", "1", "yes"})
        values = rows.loc[~interpolated, [feature, COL_LST]].copy()
        values[feature] = pd.to_numeric(values[feature], errors="coerce")
        values[COL_LST] = pd.to_numeric(values[COL_LST], errors="coerce")
        values = values.replace([float("inf"), float("-inf")], pd.NA).dropna(subset=[feature, COL_LST])

        count = len(values)
        x = values[feature]
        y = values[COL_LST]
        variance = x.var(ddof=0) if count else 0
        slope = x.cov(y) / x.var() if count > 1 and variance > 0 else None

        bounds = global_bounds.get(
            feature,
            {"min_x": -1.0 if feature in ("NDVI", "NDBI") else 0.0, "max_x": 1.0, "step": 0.01},
        )

        feature_summaries.append({
            "feature": feature,
            "label": label,
            "unit": FEATURE_UNITS[feature],
            "count": count,
            "excluded_interpolated": int(interpolated.sum()),
            "mean_x": float(x.mean()) if count else None,
            "mean_lst": float(y.mean()) if count else None,
            "min_x": bounds["min_x"],
            "max_x": bounds["max_x"],
            "step": bounds["step"],
            "slope": float(slope) if slope is not None and pd.notna(slope) else None,
        })

    return {
        "period_requested": period,
        "period_used": period_used,
        "region": normalized_region,
        "features": feature_summaries,
    }


@app.get("/api/metrics")
def get_metrics():
    return records(read_csv("metrics"))


@app.get("/api/ablation")
def get_ablation():
    return records(read_csv("ablation"))


@app.get("/api/horizon-metrics")
def get_horizon_metrics():
    return records(read_csv("horizon_metrics"))


@app.get("/api/test-predictions")
def get_test_predictions():
    return records(read_csv("test_predictions"))


# ---------- Frontend ----------
STATIC_DIR = BASE / "static"
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8000)
