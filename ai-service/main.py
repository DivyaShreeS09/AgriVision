import os
import hmac
from datetime import datetime, timedelta, timezone
from fastapi import FastAPI, Request, HTTPException, Query
from climate import compare_weather, rainfall_context, summarize_weather
from schemas import ClimateComparison, Coordinates, WeatherRequest, SatelliteSearch, SatelliteProcess, YieldPredictionRequest, GrowthForecastRequest
from providers import ProviderUnavailable, era5_daily, weather, soil, commodity
from satellite import discover, process, metadata
from forecasting import forecast
from yield_model import predict as predict_regional, artifact_path, domain
from rice_research import demonstration as rice_demonstration

def production():
    return os.getenv("AGRISPHERE_ENV", os.getenv("NODE_ENV","")).lower()=="production"

app=FastAPI(title="AgriVision scientific processing",version="2.0")
@app.middleware("http")
async def internal_only(request:Request,call_next):
    from starlette.responses import JSONResponse
    key=os.getenv("INTELLIGENCE_API_KEY")
    peer=request.client.host if request.client else ""
    signed = bool(key) and hmac.compare_digest(request.headers.get("x-intelligence-key","").encode(),key.encode())
    permits_local = not production() and not key and peer in ("127.0.0.1","::1","testclient")
    if request.url.path not in ("/","/health") and not ((signed and (not production() or len(key)>=32)) or permits_local):
        return JSONResponse(status_code=403,content={"status":"unavailable","reason":"Internal service access required"})
    return await call_next(request)

@app.exception_handler(ProviderUnavailable)
async def unavailable(request,exc):
    from starlette.responses import JSONResponse
    return JSONResponse(status_code=503,content={"status":"unavailable","reason":str(exc),"reason_code":exc.code})

@app.get("/")
@app.get("/health")
def health():
    if production() and len(os.getenv("INTELLIGENCE_API_KEY",""))<32:
        from starlette.responses import JSONResponse
        return JSONResponse(status_code=503,content={"status":"unavailable","reason":"Internal authentication is not configured"})
    return {"service":"AgriVision intelligence","status":"healthy","yield_artifact_present":artifact_path().is_file()}

@app.post("/weather")
def weather_endpoint(data:WeatherRequest):
    result = weather(data)
    if data.start_date is None or result.get("status") != "available":
        return result
    dates = [data.start_date + timedelta(days=i) for i in range((data.end_date - data.start_date).days + 1)]
    totals = summarize_weather(result.get("data", {}).get("daily"), dates)
    return {**result, "requested_water_balance": {
        "start": data.start_date, "end": data.end_date, "status": "available" if totals else "unavailable",
        **(totals or {"reason": "The selected interval has missing rainfall or reference ET values."}),
    }}
@app.post("/climate-comparison")
def climate_comparison(data:ClimateComparison): return compare_weather(data)

@app.post("/crop-weather-history")
def crop_weather_history(data:WeatherRequest):
    local_today = datetime.now(timezone(timedelta(hours=5,minutes=30))).date()
    start, end = data.start_date, data.end_date
    if not start or not end or (end-start).days>=90 or end>local_today-timedelta(days=7):
        raise HTTPException(status_code=422,detail="Select up to 90 archived days ending at least seven days ago.")
    variables = {"precipitation_sum":"mm","et0_fao_evapotranspiration":"mm"}
    daily, freshness = era5_daily(data.latitude,data.longitude,start,end,variables,indian_calendar=True)
    if not summarize_weather(daily,[start+timedelta(days=i) for i in range((end-start).days+1)]):
        raise ProviderUnavailable("One or more archived days are missing or invalid.","provider_no_coverage")
    return {"status":"available","kind":"modeled_reanalysis","period_kind":"archive","calendar_timezone":"Asia/Kolkata",
            "source":"Open-Meteo / ECMWF ERA5 reanalysis",
            "source_url":"https://open-meteo.com/en/docs/historical-weather-api",
            "nominal_grid_degrees":0.25,**freshness,"data":{"daily":daily}}

@app.post("/rainfall-context")
def rainfall_context_endpoint(data:Coordinates): return rainfall_context(data)

@app.post("/soil")
def soil_endpoint(data:Coordinates): return soil(data)
@app.post("/satellite/search")
def satellite_search(data:SatelliteSearch):
    items,truncated = discover(data)
    return {"status":"available" if items else "unavailable",
            "observations":[metadata(item,data.sensor) for item in items],
            "truncated":truncated,
            "reason":None if items else "No matching acquisitions in the searched catalogue pages.",
            "limitations":"Catalogue footprint and scene cloud cover are estimates; processing measures valid farm-level pixels."+(" The search was incomplete; narrow the date range." if truncated else "")}
@app.post("/satellite/process")
def satellite_process(data:SatelliteProcess): return process(data)
@app.get("/yield-domain")
def yield_domain(): return domain()

@app.get("/rice-research")
def rice_research(index: int = Query(0, ge=0, le=11)):
    return rice_demonstration(index, enabled=not production() and os.getenv("RICE_RESEARCH_ENABLED")=="true")

@app.post("/predict-yield")
def predict(data:YieldPredictionRequest):
    return predict_regional(data)
@app.post("/crop-health-analysis")
def health_analysis():
    return {"status":"unavailable","reason":"Use persisted real satellite observations. NDVI alone cannot diagnose disease, pests or nutrient deficiency."}
@app.post("/growth-forecast")
def growth(data:GrowthForecastRequest): return forecast(data)
@app.post("/credit-score")
def credit():
    raise HTTPException(status_code=410,detail="Real-person credit scoring removed. Educational fictional scenarios only.")
@app.get("/commodity")
def prices(
    state: str = Query(default="Tamil Nadu", min_length=1, max_length=100),
    crop: str | None = Query(default=None, min_length=1, max_length=100),
    offset: int = Query(default=0, ge=0, le=10000),
    district: str | None = Query(default=None, min_length=1, max_length=100),
    date: str | None = Query(default=None),
    check_coverage: bool = False
):
    if date is not None:
        from datetime import date as calendar_date
        try:
            parsed = calendar_date.fromisoformat(date)
            if parsed.isoformat() != date or parsed > datetime.now(timezone(timedelta(hours=5,minutes=30))).date():
                raise ValueError()
        except ValueError:
            raise HTTPException(
                status_code=422,
                detail="Expected a valid non-future date in YYYY-MM-DD format"
            )

    return commodity(state, crop, offset, district, date, check_coverage=check_coverage)


@app.get("/commodity/catalogue")
def catalogue(
    state: str = Query(
        default="Tamil Nadu",
        min_length=1,
        max_length=100
    )
):
    from providers import commodity_catalogue
    return commodity_catalogue(state)
