from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from shapely.geometry import shape

# Users pick dates by the Indian calendar, which turns five and a half hours before UTC.
def india_today():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


Finite = Annotated[float, Field(allow_inf_nan=False)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Coordinates(Strict):
    latitude: Finite = Field(ge=-85, le=85)
    longitude: Finite = Field(ge=-180, le=180)


class WeatherRequest(Coordinates):
    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def dates(self):
        if bool(self.start_date) != bool(self.end_date):
            raise ValueError("Both historical dates are required")
        if self.start_date and (
            self.end_date < self.start_date
            or (self.end_date - self.start_date).days > 366
            or self.end_date >= date.today()
        ):
            raise ValueError("Historical interval must end before today and span at most 366 days")
        return self


class ClimateComparison(WeatherRequest):
    start_date: date
    end_date: date
    baseline_year: int = Field(ge=1940)

    @model_validator(mode="after")
    def compare_dates(self):
        if self.baseline_year >= self.start_date.year or self.start_date.year != self.end_date.year:
            raise ValueError("Compare a period within one calendar year against an earlier year")
        return self


class Polygon(Strict):
    type: Literal["Polygon"] = "Polygon"
    coordinates: list[list[tuple[Finite, Finite]]]

    @model_validator(mode="after")
    def valid(self):
        if len(self.coordinates) != 1 or not 4 <= len(self.coordinates[0]) <= 501:
            raise ValueError("One closed exterior ring of 4 to 501 positions required")
        r = self.coordinates[0]
        if r[0] != r[-1] or any(abs(x) > 180 or abs(y) > 85 for x, y in r):
            raise ValueError("Invalid WGS84 ring")
        p = shape(self.model_dump())
        if not p.is_valid or p.area <= 0 or p.bounds[2] - p.bounds[0] > 2 or p.bounds[3] - p.bounds[1] > 2:
            raise ValueError("Invalid or oversized farm geometry")
        return self


class SatelliteSearch(Strict):
    geometry: Polygon
    sensor: Literal["sentinel-2", "landsat"] = "sentinel-2"
    start_date: date
    end_date: date
    max_cloud: Finite = Field(default=30, ge=0, le=100)

    @model_validator(mode="after")
    def interval(self):
        if (
            self.end_date < self.start_date
            or (self.end_date - self.start_date).days > 366
            or self.end_date > india_today()
        ):
            raise ValueError("Search interval must be historical and at most 366 days")
        return self


class SatelliteProcess(SatelliteSearch):
    item_id: str = Field(min_length=1, max_length=180, pattern=r"^[A-Za-z0-9_.-]+$")
    include_spatial: bool = False


class RadarSearch(Strict):
    geometry: Polygon
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def interval(self):
        if (
            self.end_date < self.start_date
            or (self.end_date - self.start_date).days > 31
            or self.end_date > india_today()
        ):
            raise ValueError("Use a past radar interval of at most 31 days")
        return self


class RadarProcess(Strict):
    geometry: Polygon
    item_id: str = Field(min_length=1, max_length=180, pattern=r"^[A-Za-z0-9_.-]+$")


class YieldPredictionRequest(Strict):
    crop_type: str = Field(min_length=1, max_length=80)
    region: str = Field(min_length=1, max_length=100)
    season: str = Field(min_length=1, max_length=50)
    year: int = Field(ge=1960, le=2100)
    rainfall_mm: Finite | None = Field(default=None, ge=0, le=15000)
    temperature_c: Finite | None = Field(default=None, ge=-30, le=60)
    area_hectares: Finite = Field(gt=0, le=100000)


class Observation(Strict):
    acquired_at: datetime
    ndvi: Finite = Field(ge=-1, le=1)
    valid_coverage: Finite = Field(ge=0, le=1)
    source: str = Field(min_length=1, max_length=200)

    @field_validator("acquired_at")
    @classmethod
    def aware(cls, value):
        if value.tzinfo is None or value > datetime.now(value.tzinfo):
            raise ValueError("Observation needs an actual past timezone-aware acquisition")
        return value


class GrowthForecastRequest(Strict):
    latitude: Finite | None = Field(default=None, ge=-85, le=85)
    longitude: Finite | None = Field(default=None, ge=-180, le=180)
    farm_id: str = Field(max_length=100)
    observations: list[Observation] = Field(max_length=1000)
    as_of: date | None = None
    forecast_days: int = Field(default=7, ge=1, le=30)
