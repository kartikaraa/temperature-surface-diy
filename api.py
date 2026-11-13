"""Backend FastAPI untuk dashboard LST DIY.

Jalankan:  uvicorn api:app --reload
Buka    :  http://127.0.0.1:8000

ASUMSI SKEMA CSV (sesuaikan bila berbeda, cukup ubah konstanta di bawah):
  data/historical.csv : date, region, lst
  data/forecast.csv   : date, region, model, lst_forecast
"""
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

BASE = Path(__file__).parent
HIST_CSV = BASE / "data" / "historical.csv"
FCST_CSV = BASE / "data" / "forecast.csv"

COL_DATE, COL_REGION, COL_MODEL = "date", "region", "model"
COL_LST, COL_LST_FC = "lst", "lst_forecast"

app = FastAPI(title="Dashboard LST DIY")

# ---------- Data ----------
hist = pd.read_csv(HIST_CSV, parse_dates=[COL_DATE])
fcst = pd.read_csv(FCST_CSV, parse_dates=[COL_DATE])


def filter_df(df: pd.DataFrame, region: str = "all", period: str = "all",
              model: str | None = None) -> pd.DataFrame:
    """Helper bersama: terapkan filter header ke DataFrame."""
    if region != "all":
        df = df[df[COL_REGION] == region]
    if period != "all":  # format "YYYY-MM"
        df = df[df[COL_DATE].dt.strftime("%Y-%m") == period]
    if model and COL_MODEL in df.columns:
        df = df[df[COL_MODEL] == model]
    return df


# ---------- API ----------
@app.get("/api/filters")
def get_filters():
    """Opsi dropdown header (sudah berfungsi)."""
    dates = pd.concat([hist[COL_DATE], fcst[COL_DATE]]).dt.to_period("M").sort_values().unique()
    return {
        "regions": [{"value": r, "label": r} for r in sorted(hist[COL_REGION].unique())],
        "periods": [{"value": str(p), "label": p.strftime("%b %Y")} for p in dates],
        "models": [{"value": m, "label": m} for m in sorted(fcst[COL_MODEL].unique())],
    }


# Semua endpoint di bawah menerima filter yang sama: region, period, model.
@app.get("/api/kpi")
def get_kpi(region: str = "all", period: str = Query("all"), model: str | None = None):
    # TODO (section KPI): hitung 4 metrik ringkasan
    return {}


@app.get("/api/timeseries")
def get_timeseries(region: str = "all", period: str = Query("all"), model: str | None = None):
    # TODO (section historis vs forecast): { dates:[...], historical:[...], forecast:[...] }
    return {}


@app.get("/api/map")
def get_map(region: str = "all", period: str = Query("all"), model: str | None = None):
    # TODO (section peta): GeoJSON batas wilayah + nilai LST per wilayah
    return {}


@app.get("/api/regional")
def get_regional(region: str = "all", period: str = Query("all"), model: str | None = None):
    # TODO (section perbandingan): { regions:[...], values:[...] }
    return {}


@app.get("/api/model-performance")
def get_model_performance(region: str = "all", period: str = Query("all"), model: str | None = None):
    # TODO (section performa model): metrik evaluasi per model
    return {}


# ---------- Frontend ----------
app.mount("/static", StaticFiles(directory=BASE / "static"), name="static")


@app.get("/")
def index():
    return FileResponse(BASE / "static" / "index.html")
