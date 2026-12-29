# Data sources and model research

Where the data comes from, how models were tested, and why some are switched off.

## Data Sources & Scientific Provenance

| Source | Application |
|---|---|
| [Copernicus Sentinel](https://dataspace.copernicus.eu/) | Multispectral and radar satellite observations |
| [USGS Landsat](https://www.usgs.gov/landsat-missions) | Historical satellite imagery |
| [Open-Meteo](https://open-meteo.com/) | Weather forecasts and historical climate data |
| [MET Norway](https://api.met.no/) | Backup weather forecast when Open-Meteo is unavailable. Based on data from MET Norway, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); daily values are calculated by AgriVision |
| [ISRIC SoilGrids](https://soilgrids.org/) | Modeled soil properties |
| [AGMARKNET](https://agmarknet.gov.in/) | Agricultural market reports |
| [India Mandi API](https://api.dharun.dev/) | Third-party distribution of reported market prices |
| [India Data Portal](https://ckandev.indiadataportal.com/dataset/area-production-yield-apy) | District crop area, production and yield, 1997–2024 |
| [MandiLens](https://mandilens.vercel.app/data) | Historical market archive |
| [Tamil Nadu Department of Economics and Statistics](https://des.tn.gov.in/) | Official agricultural reports |
| [India Open Government Data Platform](https://data.gov.in/) | Agricultural production datasets |
| [Tamil Nadu Agricultural University](https://agritech.tnau.ac.in/) | Crop calendars and agricultural references |
| [NOAA](https://www.ncei.noaa.gov/) | Historical weather-station evaluation |
| [FAO](https://www.fao.org/) | Crop-water reference methodologies |
| [UCI Machine Learning Repository](https://archive.ics.uci.edu/) | Rice-leaf research benchmark |

External sources may have different update frequencies, geographic coverage, usage conditions and scientific limitations.

AgriVision distinguishes directly reported observations, historical archives, modeled estimates, research outputs and simulations.

External provider attribution and dataset-specific reuse conditions must be preserved.

## Agricultural Yield Intelligence

The yield-research pipeline uses regional historical agricultural records rather than unrestricted predictions from synthetic training samples.

```mermaid
flowchart TD
    A[Official Agricultural Reports] --> B[Source Verification]
    B --> C[Table and Record Extraction]
    C --> D[Crop, Season and Unit Normalization]
    D --> E[District Boundary Reconciliation]
    E --> F[Authorized Training Dataset]
    F --> G[Statistical Baseline and Ridge Regression]
    G --> H[Temporal and Geographic Evaluation]
    H --> I{Release Criteria Met?}
    I -->|Yes| J[Validated Model Artifact]
    I -->|No| K[Research Only]
```

### Research methodology

- Historical district-level agricultural records.
- Explicit dataset provenance and licensing.
- Unit and district validation.
- District-median reference baselines.
- Ridge regression.
- Chronological evaluation.
- Geographic holdout evaluation.
- Model artifact validation.
- Supported-domain checks.

### Historical model evaluation

The locally evaluated historical model reported:

| Metric | Result |
|---|---:|
| Temporal holdout MAE | 919.47 kg/ha |
| Temporal holdout RMSE | 1,191.62 kg/ha |
| Temporal holdout R² | 0.5106 |
| District-median baseline MAE | 981.11 kg/ha |
| Geographic holdout MAE | 932.31 kg/ha |

The existing validated reference is limited to **2014**.

### Recent-year evaluation

Openly licensed government district records for 1997–2024 were tested separately. Models were chosen on 2018–2020 and tested on 2021–2024, and again on districts left out of training. For all 10 crops, no model was reliably better than an average of recent years, so no current-season yield forecast is offered.

| Crop | Model error (MAE) | Best simple average (MAE) |
|---|---:|---:|
| Rice | 308 kg/ha | 325 kg/ha |
| Maize | 877 kg/ha | 769 kg/ha |
| Groundnut | 450 kg/ha | 433 kg/ha |

The rice difference is within chance. The full results are in [`district-yield-modern.json`](../ai-service/evaluations/district-yield-modern.json). The application shows what each district recorded in 2015–2024, labelled as a past record.

Model artifacts that are not authorized for redistribution are excluded from the public repository. A compatible validated artifact must be installed before yield estimation is available.

## Crop Image Research

AgriVision includes an experimental rice-leaf image classification research module.

### Research features

- Licensed benchmark images.
- Held-out evaluation.
- Candidate model comparison.
- Explicit abstention when model confidence is insufficient.
- Independent out-of-scope image assessment.
- Browser-side photograph validation.

Farmer-uploaded photographs remain in the browser during the current photo-check workflow.

A separately trained paddy disease classifier identified 91.7% of held-out images from its own source. On images from two other sources it identified only 34.0% of 433 and 8.8% of 80, so it is switched off.

### What was built, and what would change the decision

| | Paddy disease photo model | District yield models |
|---|---|---|
| Built | A classifier trained on one licensed photo collection, with abstention | Ridge regression, boosted trees and simple averages over 1997–2024 district records |
| Looked good on | Held-out photos from the same collection: 91.7% | Rice: 308 kg/ha error against 325 for the best average |
| Failed on | Two other collections: 34.0% of 433 and 8.8% of 80 | No crop beat the average by more than chance on 2021–2024 |
| Likely reason | It learned the camera and background of one collection | A district total hides the field, variety and irrigation that decide yield |
| Release would need | At least 300 expert-labelled photos per class from Tamil Nadu fields, from farms and phones not used in training; at least 85% correct on them in every class, and a tested "not sure" answer | Village or field yields for at least five seasons, used with permission; an error at least 10% below the simple average with a 95% interval that excludes zero, in years and districts left out of training |
| Today | Off | Off; past district records are shown |

The release figures are this project's own bar, set before any new data is collected. Meeting them would allow a supervised trial, not a diagnosis service.

The rice classification research module is not released as a field disease-diagnosis service. Independent expert-labeled field validation is required before operational use.
