<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/logo-dark.webp">
  <img src="frontend/public/brand/logo-light.webp" alt="AgriVision" width="440">
</picture>

**Beyond the field. Ahead of the future.**

### AI-Powered Agricultural Intelligence & Digital Farming Ecosystem

An integrated agricultural intelligence and digital farming platform designed around the needs of Tamil Nadu's agricultural ecosystem.

AgriVision brings together satellite-based field monitoring, weather and climate analytics, soil intelligence, crop planning, market insights, farm economics and evidence-driven decision support within a unified bilingual platform.

It combines geospatial computing, agricultural data engineering, machine learning research and full-stack development to translate complex agricultural information into practical, understandable decisions.

**Monitor · Understand · Predict · Plan · Trade · Act**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

[![Explore the live application](https://img.shields.io/badge/Explore_the_live_application-007D63?style=for-the-badge&logo=vercel&logoColor=white)](https://agrivision-tn.vercel.app/)

**Built with a Tamil Nadu-first approach to intelligent and sustainable agriculture.**

</div>

---

## 🌍 Overview

Agriculture is an interconnected ecosystem involving land, crops, climate, water, markets, logistics and financial decisions.

AgriVision brings these elements together within a unified digital platform, transforming agricultural observations into understandable insights and actionable farm-management workflows.

The platform combines geospatial computing, machine learning, historical agricultural records, external data services and structured decision support to help farmers understand their fields and make better-informed decisions.

Its purpose is to turn agricultural observations into field checks, informed seasonal decisions and practical farm work.

A satellite passes over the whole field every few days and keeps every date. That shows which part differs and where to walk first. It does not replace a field visit, a soil test or an agricultural expert.

**Try it without an account:** choose **Explore demo** on the [live site](https://agrivision-tn.vercel.app/). It opens a sample farm, read-only. The farm, diary and costs are sample entries; the weather, satellite images and market prices are real.

![Landing page: one field on two satellite dates, with its measured green cover](docs/screenshots/landing-evidence.webp)

```mermaid
flowchart TD
    A[AgriVision] --> B[Farm Intelligence]
    A --> C[Climate Intelligence]
    A --> D[Market Intelligence]
    A --> E[Financial Planning]
    B --> F[Satellite Observations]
    B --> G[Crop and Soil Analysis]
    C --> H[Weather and Rainfall]
    C --> I[Crop Water Balance]
    D --> J[Commodity Prices]
    D --> K[Buyer Matching and Auctions]
    E --> L[Profitability Scenarios]
    F --> M[Farm Digital Twin]
    G --> M
    H --> M
    I --> M
    J --> M
    L --> M
    M --> N[Adaptive Action Plans]
    N --> O[Farmer Decision Support]
```

---

## 🎯 Project Objectives

- Digitize agricultural land and farm-management workflows.
- Make satellite-derived agricultural observations accessible to farmers.
- Integrate weather, climate, soil and market evidence into farm assessments.
- Support scientifically responsible agricultural machine learning.
- Help farmers explore crop profitability and market opportunities.
- Convert agricultural intelligence into practical action plans.
- Improve accessibility through English and Tamil interfaces.
- Contribute to sustainable agriculture and climate adaptation.

---

## ✨ Core Capabilities

| Module | Capabilities |
|---|---|
| Farm Management | Interactive maps, field boundaries, area calculation and crop profiles |
| Satellite Intelligence | Sentinel-2 and Landsat observations, Sentinel-1 radar, spectral indices and temporal comparisons |
| Crop Intelligence | Seasonal crop calendars, planting profiles and vegetation trends |
| Climate Intelligence | Weather forecasts, historical climate comparisons and rainfall context |
| Soil Intelligence | Soil properties, texture classification and uncertainty |
| Water Intelligence | Rainfall, evapotranspiration and crop-water balance analysis |
| Yield Intelligence | Recorded district yields for 2015–2024 and yield-model testing |
| Farm Digital Twin | Evidence snapshots, farmer notes and adaptive action plans |
| Market Intelligence | Dated commodity prices, historical arrivals and market comparisons |
| Agricultural Marketplace | Listings, buyer matching, reservations and auctions |
| Supply Chain | Simulated order traceability and fulfillment records |
| Financial Education | Seasonal budgets, profitability and break-even calculations |
| Collaboration | Action rooms, meetings, tasks and decision tracking |
| Notifications | In-app alerts and optional email workflows |
| Accessibility | Responsive layouts and English/Tamil language support |

![Dashboard with weather, field findings and checks](docs/screenshots/dashboard-light.webp)

*Screenshots come from a demonstration account. Weather, satellite, price and scheme data are from the named providers; field records, listings and bids are sample entries.*

---

## 🌾 Intelligent Farm Management

AgriVision provides an interactive environment for managing agricultural fields.

### Key features

- Farm creation and ownership management.
- Interactive geographic field mapping.
- Polygon-based boundary drawing.
- Server-side area calculation.
- Crop identification and planting profiles.
- Farm-specific soil and environmental information.
- Historical observations and field notes.
- Personalized farm assessments.

Each farm becomes the foundation for its own intelligence workspace.

```text
Farm Boundary
      ↓
Geographic Coordinates
      ↓
Crop Profile + Environmental Evidence
      ↓
Farm Assessment
      ↓
Personalized Action Plan
```

![Field map with registered demonstration fields](docs/screenshots/farm-fields.webp)

---

## 🛰️ Satellite & Remote Sensing Intelligence

AgriVision processes genuine publicly accessible satellite acquisitions rather than generating artificial vegetation measurements.

### Supported satellite missions

| Mission | Application |
|---|---|
| Sentinel-2 | High-resolution vegetation and environmental monitoring |
| Landsat | Historical and multi-temporal land observation |
| Sentinel-1 | Cloud-independent radar backscatter for a field, calibrated and terrain-height corrected |

### Supported spectral indices

| Index | Full Name | Application |
|---|---|---|
| NDVI | Normalized Difference Vegetation Index | Vegetation activity and greenness |
| NDWI | Normalized Difference Water Index | Surface-water identification |
| NDMI | Normalized Difference Moisture Index | Vegetation moisture characteristics |
| EVI | Enhanced Vegetation Index | Vegetation monitoring |
| SAVI | Soil-Adjusted Vegetation Index | Vegetation analysis accounting for soil background |
| NDBI | Normalized Difference Built-up Index | Built-up surface characteristics |

### Processing pipeline

```mermaid
flowchart LR
    A[Farm Boundary] --> B[Satellite Catalogue]
    B --> C[Acquisition Selection]
    C --> D[Multispectral Raster Processing]
    D --> E[Cloud and Invalid Pixel Masking]
    E --> F[Spatial Alignment and Clipping]
    F --> G[Spectral Index Calculation]
    G --> H[Field Statistics]
    G --> I[Geospatial Preview]
    H --> J[Historical Monitoring]
    I --> J
```

### Advanced monitoring

- Satellite acquisition discovery.
- Cloud and shadow masking.
- Farm-boundary raster clipping.
- Valid-pixel coverage assessment.
- Per-index statistics.
- Georeferenced map overlays.
- Date-based satellite filtering.
- Side-by-side acquisition comparison.
- A "Where to look" layer that ranks the parts of one field in one image. It gives the measured NDVI range, says that a lower rank is not a sign of poor health, and ranks nothing when the field is even or too few pixels are clear.
- Independent map zoom controls.
- Paginated historical observations.
- Persistent satellite collection checkpoints.
- Owner-controlled scheduled collection.

Satellite indicators provide evidence for field investigation. They are not standalone diagnoses of crop diseases, pests or nutrient deficiencies.

![Sentinel-2 NDVI map with spectral indices and acquisition timeline](docs/screenshots/satellite-studio.webp)

![The Where to look layer: least green, middle and greenest third of one field](docs/screenshots/where-to-look.webp)

---

## 🌦️ Weather & Climate Intelligence

AgriVision combines current modeled weather, forecasts and historical climate information.

### Weather insights

- Temperature.
- Relative humidity.
- Rainfall and precipitation.
- Wind conditions.
- Hourly and daily weather estimates.
- Historical weather observations from reanalysis products.
- Crop-linked weather history.

### Climate analytics

- Matched historical climate periods.
- Rainfall differences and shortfalls.
- One-, three- and six-month rainfall comparisons.
- Historical rainfall percentiles.
- Seasonal climate context.
- Historical station-based evaluation.

ERA5 climate estimates have been independently compared against historical NOAA station observations in Chennai and Coimbatore.

These comparisons help communicate regional biases and uncertainty rather than presenting modeled estimates as exact farm-level measurements.

![Current modelled weather and seven-day outlook](docs/screenshots/weather.webp)

---

## 💧 Crop Water Intelligence

AgriVision connects rainfall and reference evapotranspiration with agricultural planning.

### Capabilities

- Seven-day and thirty-day rainfall summaries.
- Reference evapotranspiration analysis.
- Crop-water balance calculations.
- Planting-linked weather history.
- Crop-specific reference coefficients.
- Flooded-rice reference water-use calculations.
- Rainfall shortfall and heavy-rain field checks.

Water-balance results require sufficiently complete source observations.

The resulting estimates support field inspection and planning rather than prescribing irrigation quantities without local validation.

![Estimated crop water use against forecast rainfall](docs/screenshots/crop-water.webp)

---

## 🌱 Soil Intelligence

Soil information is retrieved from ISRIC SoilGrids.

### Supported soil properties

- Soil pH.
- Sand content.
- Silt content.
- Clay content.
- Soil organic carbon.
- Soil texture classification.
- Property uncertainty intervals.
- A 250 m map grid, which is wider than most fields.

The platform distinguishes modeled soil estimates from directly measured soil samples and does not fabricate values when provider coverage is unavailable.

---

## 📅 Crop Planning & Growth Intelligence

AgriVision integrates crop-specific agricultural references into seasonal planning.

Features include:

- Tamil Nadu-oriented crop calendars.
- Planting and estimated growth-stage dates.
- Crop-specific water requirements.
- Crop suitability that states how much water a crop needs beyond average rain. Irrigation counts only when its amount is known.
- Historical vegetation trends.
- Satellite-derived growth monitoring.
- NDVI forecasting with historical evaluation.
- Weather-linked crop planning.

Forecasts are withheld when observations are insufficient, stale or fail the implemented evaluation requirements.

Crop calendar references include publicly available agricultural guidance from Tamil Nadu Agricultural University.

![Crop suitability comparison for a field](docs/screenshots/crop-planning.webp)

---

## 📈 Agricultural Yield Intelligence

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

The rice difference is within chance. The full results are in [`district-yield-modern.json`](ai-service/evaluations/district-yield-modern.json). The application shows what each district recorded in 2015–2024, labelled as a past record.

Model artifacts that are not authorized for redistribution are excluded from the public repository. A compatible validated artifact must be installed before yield estimation is available.

---

## 🧠 Farm Digital Twin & Adaptive Decision Support

The farm digital twin maintains a structured representation of farm evidence and decisions.

### Evidence sources

- Satellite observations.
- Crop profiles.
- Rainfall and weather information.
- Crop-water estimates.
- Compatible market reports.
- Farmer-recorded observations.

### Adaptive planning workflow

```mermaid
flowchart TD
    A[Farm Evidence] --> B[Evidence Snapshot]
    B --> C[Farm Assessment]
    C --> D[Prioritized Field Checks]
    D --> E[Farmer Review]
    E --> F[Approve / Dismiss / Complete]
    F --> G[Decision History]
    G --> H[Updated Evidence]
    H --> B
```

### Key features

- Private farm evidence snapshots.
- Farmer notes and observation history.
- Prioritized field checks.
- Approval, dismissal and completion workflows.
- Adaptive reassessment when relevant evidence changes.
- Stale-evidence detection.
- Opt-in notifications.
- Persistent decision history.
- Questions in English, Tamil or a mix of both, read by a hosted language model.
- Answers worded by code from records, with sums worked out by code.
- Fixed-rule fallback, marked as limited mode, when the model is unavailable.

The system preserves farmer decisions and associates recommendations with attributable evidence.

### How Ask AgriVision answers

1. The server removes phone numbers, email addresses, identity numbers, coordinates, the account name and the field name from the question where it recognises them.
2. A language model, SEA-LION v4 on the free plan of Cloudflare Workers AI, turns the question into a structured request: topic, crop, district, dates and any sum. It receives the question, the one before it, the field's crop and district, and the date. It never receives farm records and never writes the answer.
3. Code checks that request, looks up the records and works out any sum from the farmer's own numbers.
4. Every statement is worded by code with its source and date. Pesticide doses, diagnoses, loan decisions, and price or yield predictions are declined with fixed text.

Cloudflare states that it does not train on this content or keep it after the reply. Daily limits keep use inside the free allowance. When the allowance, a limit or the service runs out, fixed rules answer instead and the page says so.

![Ask AgriVision answering from field evidence](docs/screenshots/assistant.webp)

---

## 🔬 Crop Image Research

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

The rice classification research module is not released as a field disease-diagnosis service. Independent expert-labeled field validation is required before operational use.

![A recorded crop symptom case, held for review without a diagnosis](docs/screenshots/crop-health.webp)

---

## 📊 Agricultural Market Intelligence

AgriVision integrates dated agricultural market reports and historical market archives.

### Live and historical market insights

- Reported minimum, modal and maximum wholesale prices.
- Commodity discovery.
- State and district filtering.
- Historical market observations.
- Market-specific price comparisons.
- Variety and grade compatibility.
- INR per quintal and INR per kilogram conversions.
- Historical arrival comparisons.
- Transport-adjusted market price comparisons.
- Source attribution and observation dates.
- The latest report from the previous 14 days, with its date, when a crop has no report today.

### Historical Tamil Nadu market dataset

| Metric | Coverage |
|---|---:|
| Underlying daily reports | 20,131 |
| Commodities | 12 |
| Markets | 26 |
| Districts | 15 |
| Archive coverage through | 28 September 2026 |

The distributed historical market summary is checksum-verified and derived from attributable source reports.

Market arrivals represent quantities arriving at markets. They are not equivalent to completed sales or actual traded volumes.

Price and arrival forecasts are released only when applicable validation requirements are satisfied.

| Latest reported prices | Historical prices and arrivals |
|---|---|
| ![Latest reported prices](docs/screenshots/market-prices.webp) | ![Historical prices and arrivals](docs/screenshots/market-history.webp) |

---

## 🛒 Agricultural Marketplace

The marketplace connects farmer inventory with buyer requirements.

### Features

- Agricultural crop listings.
- Farm-linked inventory.
- Buyer discovery.
- Consent-based buyer recommendations.
- Crop, district and grade matching.
- Inventory reservations.
- Order status tracking.
- Authorized cancellation and stock restoration.
- Marketplace notifications.

```mermaid
flowchart LR
    A[Farmer] --> B[Crop Listing]
    B --> C[Buyer Discovery]
    C --> D[Reservation]
    D --> E[Order Workflow]
    E --> F[Dispatch]
    F --> G[Delivery Record]
```

Marketplace transactions currently operate as simulated workflows. They do not execute actual commercial payments.

![Listings, simulated order and traceability](docs/screenshots/marketplace-listings.webp)

---

## 🔨 Agricultural Auctions

AgriVision supports interactive auction workflows for agricultural listings.

- Auction creation.
- Buyer participation.
- Bid submission.
- Concurrent bid handling.
- Current highest-bid tracking.
- Auction status filtering.
- Real-time updates through Socket.IO.

Auction functionality demonstrates digital agricultural trading without transferring actual funds.

![Simulated auction lots](docs/screenshots/auctions.webp)

---

## 🚚 Supply Chain Traceability

The supply-chain module provides structured event histories for simulated agricultural orders.

Traceable events include:

- Listing creation.
- Inventory reservations.
- Order updates.
- Dispatch.
- Delivery.
- Cancellation.
- Stock restoration.

Authorized event tracking and idempotent updates help prevent duplicate records and repeated inventory restoration.

---

## 💰 Financial Planning & Economic Intelligence

AgriVision helps users explore agricultural economic scenarios.

### Farm-specific profitability

- Cultivated area.
- Compatible market price references.
- User-entered production costs.
- User-entered yield assumptions.
- Transportation expenses.
- Expected revenue.
- Gross margin.
- Break-even price.
- Break-even yield.

### Financial education

- Conservative, reference and favorable scenarios.
- Fictional repayment schedules.
- Interest calculations.
- Document-completeness exercises.
- Illustrative financial institution dashboards.

These modules are educational planning tools and do not offer actual lending decisions, banking credit scores, financial transfers or regulated payment services.

![Season accounts from sample diary entries](docs/screenshots/farm-accounts.webp)

---

## 🤝 Collaboration & Action Rooms

AgriVision supports structured collaboration between platform users.

### Action Room capabilities

- Dedicated collaborative workspaces.
- Action items and assigned tasks.
- Decision records.
- Meeting coordination.
- Task completion.
- Shared agricultural planning.
- Account-scoped access control.

Insights can be converted into structured activities, supporting the transition from agricultural data to practical decisions.

![Action room with tasks and a recorded decision](docs/screenshots/action-rooms.webp)

---

## 🔔 Notifications & Communication

- Real-time in-app notifications.
- Farm-plan change notifications.
- Unread count and saved read status.
- Account-scoped event delivery.
- Optional email verification.
- Optional password recovery.
- Consent-based farm-plan email.
- Durable email recovery queue.

Email delivery requires an appropriately configured transport. The live site has no email sender yet, so password recovery there says that email is switched off. Local Mailpit support is provided for development and testing.

![Official alerts and government schemes](docs/screenshots/alerts-schemes.webp)

---

## 🎨 User Experience

AgriVision uses a modern agriculture-focused visual identity designed to make complex information more approachable.

### Interface characteristics

- Responsive multi-page workspace.
- Interactive field maps.
- Geospatial satellite overlays.
- Data visualization and comparative charts.
- Light and dark themes.
- Motion-enhanced navigation.
- English and Tamil interfaces.
- Keyboard-accessible controls and chart tables.
- Source, observation-date and uncertainty disclosures.
- Explicit loading, unavailable-data and error states.

The interface is designed to communicate agricultural evidence without requiring users to interpret raw API responses.

Full native-language and assistive-technology acceptance remain ongoing.

| Farmer view | Professional view |
|---|---|
| ![Farmer view](docs/screenshots/farmer-view.webp) | ![Professional view](docs/screenshots/professional-view.webp) |

| Dark mode | Tamil |
|---|---|
| ![Dark mode](docs/screenshots/dashboard-dark.webp) | ![Tamil](docs/screenshots/dashboard-tamil.webp) |

---

## 🌐 Sustainable Development Goals

AgriVision's capabilities relate to eight United Nations Sustainable Development Goals.

| SDG | Goal | AgriVision's Contribution |
|---|---|---|
| 2 | Zero Hunger | Crop planning, field monitoring and agricultural productivity research |
| 4 | Quality Education | Bilingual crop guidance and clearly labelled practice finance exercises |
| 6 | Clean Water and Sanitation | Rainfall, evapotranspiration and crop-water balance analysis |
| 8 | Decent Work and Economic Growth | Market information, buyer discovery and profitability planning |
| 12 | Responsible Consumption and Production | Production planning and simulated distribution traceability |
| 13 | Climate Action | Weather intelligence, historical climate context and adaptation planning |
| 15 | Life on Land | Vegetation monitoring, soil intelligence and land observation |
| 17 | Partnerships for the Goals | Private rooms where groups share decisions and tasks |

These connections describe the platform's intended contribution. Measurable farm-level sustainability outcomes require field studies.

Source: [United Nations Sustainable Development Goals](https://sdgs.un.org/goals)

![Sustainable Development Goals on the landing page](docs/screenshots/sustainability.webp)

---

## 🏗️ System Architecture

AgriVision follows a modular three-service architecture.

```mermaid
flowchart TB
    U[Farmers and Agricultural Users]
    U --> F[Next.js Frontend]

    F -->|REST API / Socket.IO| B[Node.js and Express Backend]

    B --> D[(MongoDB)]
    B -->|Authenticated Internal Requests| I[FastAPI Scientific Service]

    B --> W[Background Workers]
    W --> D
    W --> I

    I --> S[Satellite Processing]
    I --> C[Weather and Climate]
    I --> SO[Soil Intelligence]
    I --> Y[Yield and Forecast Models]
    I --> M[Commodity Providers]

    S --> E[External Data Sources]
    C --> E
    SO --> E
    M --> E

    B --> A[Farm Assessment and Decision Support]
    A --> D
```

### Architecture principles

- Separation of presentation, application and scientific-processing layers.
- Authenticated internal intelligence requests.
- Persistent database-backed workflows.
- Independent scientific validation.
- Source-attributed agricultural data.
- Modular external-provider integration.
- Explicit handling of missing evidence.
- Controlled background processing.

---

## 🧩 Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| Next.js 16 | Application framework |
| React 19 | Interactive interfaces |
| TypeScript | Type-safe development |
| Tailwind CSS | Responsive styling |
| Framer Motion | Interface transitions and animation |
| Leaflet | Interactive maps |
| Recharts | Data visualization |
| Axios | HTTP requests |
| Socket.IO Client | Real-time communication |
| Lucide React | Interface icons |

### Backend

| Technology | Purpose |
|---|---|
| Node.js | Application runtime |
| Express 5 | REST API framework |
| MongoDB | Persistent data storage |
| Mongoose | Data modeling |
| JWT | Session authentication |
| bcrypt | Password hashing |
| Helmet | HTTP security headers |
| Zod | Request validation |
| Socket.IO | Real-time event delivery |
| Nodemailer | Optional email communication |

### Scientific Intelligence

| Technology | Purpose |
|---|---|
| Python | Scientific computing |
| FastAPI | Scientific service API |
| Scikit-learn | Machine learning |
| NumPy | Numerical computation |
| Pandas | Agricultural data processing |
| SciPy | Scientific analysis |
| Rasterio | Satellite raster processing |
| PyProj | Coordinate transformation |
| Shapely | Spatial geometry |
| Pydantic | Scientific request validation |

### Infrastructure and Testing

- Docker.
- Docker Compose.
- GitHub Actions.
- Playwright.
- Python unittest.
- Node.js test runner.
- ESLint.
- TypeScript.

---

## 📡 Data Sources & Scientific Provenance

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

---

## 📂 Project Structure

```text
AgriVision/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   ├── components/
│   │   ├── data/
│   │   ├── hooks/
│   │   └── services/
│   ├── tests/
│   ├── Dockerfile
│   └── package.json
│
├── backend/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── tests/
│   ├── .env.template
│   ├── Dockerfile
│   ├── server.js
│   └── package.json
│
├── ai-service/
│   ├── main.py
│   ├── providers.py
│   ├── satellite.py
│   ├── radar_grd.py
│   ├── science.py
│   ├── climate.py
│   ├── forecasting.py
│   ├── yield_model.py
│   ├── schemas.py
│   ├── evaluations/
│   ├── reference/
│   ├── .env.template
│   ├── Dockerfile
│   └── requirements.lock.txt
│
├── scripts/
├── .github/workflows/
├── docs/screenshots/
├── .gitignore
├── THIRD_PARTY_NOTICES.md
└── README.md
```

---

## 🧠 Scientific API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Scientific service health |
| POST | `/weather` | Weather intelligence |
| POST | `/climate-comparison` | Historical climate comparison |
| POST | `/crop-weather-history` | Archived crop-linked weather |
| POST | `/rainfall-context` | Historical rainfall assessment |
| POST | `/soil` | Soil properties |
| POST | `/satellite/search` | Satellite acquisition discovery |
| POST | `/satellite/process` | Satellite raster processing |
| GET | `/yield-domain` | Supported yield-model domain |
| POST | `/radar/search` | Sentinel-1 radar acquisition discovery |
| POST | `/radar/process` | Sentinel-1 radar processing for a field |
| POST | `/climatology` | Long-term monthly climate averages |
| POST | `/field-photo/inspect` | Photograph quality and location checks |
| POST | `/predict-yield` | Historical 2014 yield estimation, when a validated model is installed |
| POST | `/growth-forecast` | Evaluated vegetation forecasting |
| GET | `/commodity` | Reported agricultural prices |
| GET | `/commodity/catalogue` | Commodity discovery |
| GET | `/rice-research` | Optional local research demonstration |

Scientific endpoints are accessed through authenticated internal service requests.

---

## 🔐 Security & Data Protection

AgriVision includes security controls for protecting application workflows and farm information.

- Password hashing.
- Authenticated user sessions.
- Session revocation.
- A read-only demonstration session that cannot change any record, kept apart from genuine listings and accounts.
- Page access that follows the account type, checked again by the server on every request.
- Origin validation and CORS restrictions.
- Rate-limited API access.
- Schema-based request validation.
- Account and farm ownership checks.
- Private satellite and farm evidence.
- Authenticated scientific-service requests.
- Encrypted recovery outbox.
- Consent-based notifications.
- Controlled publication checks.

Production credentials, private farm records, restricted model artifacts and database backups must never be committed to the public repository.

---

## 🚀 Getting Started

### Prerequisites

- Git.
- Node.js 24 and npm (the version used in CI).
- Python 3.12.
- MongoDB.
- Optional Docker for container-based testing.
- Optional Mailpit for local email testing.

### 1. Clone the repository

```bash
git clone https://github.com/DivyaShreeS09/AgriVision.git
cd AgriVision
```

### 2. Install backend dependencies

Start each installation section from the cloned repository root in a separate terminal. Do not overwrite existing environment files.

```bash
cd backend
npm ci
```

Create a local environment file from the provided template.

Windows PowerShell:

```powershell
Copy-Item .env.template .env
```

Linux/macOS:

```bash
cp .env.template .env
```

Configure the database connection, `APP_URL=http://localhost:3000`, a JWT secret of at least 32 characters and a separate internal scientific-service key of at least 32 characters. Keep the same internal key in the backend and scientific-service processes. Leave email disabled until a delivery transport is configured.

### 3. Install scientific-service dependencies

From the repository root:

```bash
cd ai-service
python -m venv .venv
```

Windows PowerShell:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt
```

Linux/macOS:

```bash
source .venv/bin/activate
python -m pip install -r requirements.lock.txt
```

Provider configuration and credentials must be supplied through the process environment as required.

### 4. Install frontend dependencies

From the repository root:

```bash
cd frontend
npm ci
```

### 5. Start the platform

Ensure MongoDB is running.

Open three terminals from the repository root.

**Terminal 1 — Scientific service (Windows):**

```powershell
node backend/scripts/start-intelligence.js
```

For Linux/macOS, activate the Python virtual environment, configure the matching `INTELLIGENCE_API_KEY` in the process environment and run:

```bash
cd ai-service
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — Backend:**

```bash
npm --prefix backend start
```

**Terminal 3 — Frontend:**

```bash
npm --prefix frontend run dev
```

On Windows PowerShell, use `npm.cmd` in place of `npm` in these commands. The Windows scientific launcher reads the internal key from `backend/.env`; other provider settings must be exported in the process environment. The scientific service does not automatically load `ai-service/.env.template`. Set `OPEN_METEO_NONCOMMERCIAL=true` only when your usage satisfies the provider terms.

### Local service addresses

| Service | Address |
|---|---|
| Frontend | http://localhost:3000 |
| Backend | http://127.0.0.1:5000 |
| Scientific service | http://127.0.0.1:8000 |

---

## ⚙️ Environment Configuration

Important configuration variables include:

| Variable | Purpose |
|---|---|
| `MONGO_URI` | MongoDB connection |
| `JWT_SECRET` | User-session signing secret |
| `INTELLIGENCE_API_KEY` | Shared internal-science authentication key |
| `PROXY_SHARED_SECRET` | Hosted website only: random secret that identifies the website to the API |
| `PROXY_SECRET_SHA256` | Hosted API only: SHA-256 of that secret, enabling separate rate limits for each visitor |
| `INTELLIGENCE_URL` | Scientific service address |
| `INTELLIGENCE_ALLOWED_ORIGIN` | Approved hosted scientific service |
| `BACKEND_INTERNAL_URL` | Frontend API proxy destination |
| `APP_URL` | Application origin |
| `APP_ORIGINS` | Additional permitted origins |
| `COMMODITY_PROVIDER` | Commodity data provider |
| `OPEN_METEO_NONCOMMERCIAL` | Non-commercial weather-provider configuration |
| `MET_NORWAY_CONTACT` | Public site address sent to MET Norway as identification; enables the backup forecast |
| `DATA_GOV_IN_API_KEY` | Optional authorized government data API |
| `YIELD_MODEL_PATH` | Validated yield-model artifact |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Ask AgriVision's language model; without them the assistant runs in limited mode |
| `GROQ_API_KEY` | Alternative model provider |
| `ASSISTANT_PROVIDER` | Provider to use when more than one is configured |
| `ASSISTANT_MODEL` | Model that reads assistant questions |
| `ASSISTANT_DAILY_PER_USER`, `ASSISTANT_DAILY_TOTAL` | Daily limits on questions sent to the model |
| `DEMO_USER_IDS` | Accounts holding sample records for Explore demo; empty switches it off |
| `EMAIL_ENABLED` | Optional email service |
| `RICE_RESEARCH_ENABLED` | Local research demonstration setting |

Refer to the corresponding environment templates for additional settings.

Never place server credentials in public frontend environment variables.

---

## 🧪 Testing & Quality Assurance

The project includes automated regression, scientific, integration and browser-level tests. Run the commands below from the repository root. Backend integration tests require a disposable MongoDB server at `127.0.0.1:27017` and Mailpit at SMTP port `1025` / HTTP port `8025`; tests create uniquely named `agrivision_test_*` databases. Do not run them against an application database.

### Backend tests

```bash
npm --prefix backend test
```

### Scientific-service tests

Install the test-only PDF dependencies as well as the locked runtime dependencies.

Windows PowerShell:

```powershell
ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements-test.txt
ai-service\.venv\Scripts\python.exe -m unittest discover -s ai-service -p "test_*.py"
```

Linux/macOS:

```bash
ai-service/.venv/bin/python -m pip install -r ai-service/requirements-test.txt
ai-service/.venv/bin/python -m unittest discover -s ai-service -p "test_*.py"
```

### Frontend lint and build

```bash
npm --prefix frontend run lint
npm --prefix frontend run build
```

### TypeScript validation

```bash
node frontend/node_modules/typescript/bin/tsc --noEmit --project frontend/tsconfig.json
```

### Translation audit

```bash
node frontend/tests/translation-audit.mjs
```

### Browser acceptance

```bash
npm --prefix frontend run test:browser
```

Browser and integration suites require their configured test dependencies, including database and email-testing infrastructure where applicable.

Verified test areas include:

- Authentication and session security.
- Visitor pages, the read-only demonstration and return after sign-in.
- Farm ownership and geometry.
- Atomic inventory workflows.
- Auction concurrency.
- Satellite raster validation.
- Scientific calculations.
- Provider availability handling.
- Market-data provenance.
- Background worker recovery.
- Database persistence.
- English and Tamil workflows.
- Responsive browser behavior.

---

## ☁️ Deployment Architecture

```mermaid
flowchart TD
    U[Users] --> V[Vercel - Next.js Frontend]
    V --> R[Render - Express Backend]
    R --> P[Render - FastAPI Scientific Service]
    R --> M[(MongoDB Atlas)]
    P --> E[External Agricultural Data Services]
```

AgriVision uses a distributed architecture that separates the user interface, application services, scientific processing and persistent storage.

| Component | Infrastructure | Responsibility |
|---|---|---|
| Frontend | Vercel | Responsive bilingual interface |
| Backend | Render | Authentication, farm management and application workflows |
| Scientific Service | Render | Satellite processing, agricultural analytics and scientific computation |
| Database | MongoDB Atlas | Persistent application data |
| Continuous Integration | GitHub Actions | Automated testing and build validation |

### Live Application

**[Explore AgriVision](https://agrivision-tn.vercel.app/)**

The platform is deployed using Vercel, Render and MongoDB Atlas, with environment-based configuration, authenticated service communication and automated repository checks.

External data availability depends on provider coverage, acquisition schedules and service conditions. Free-tier infrastructure may introduce cold starts and resource limitations.

Agricultural predictions and research models retain their respective validation boundaries. Financial and transactional simulations are intended for educational and demonstration purposes.

---

## 🔮 Future Roadmap

### Advanced Satellite Intelligence

- Sustained satellite collection across multiple agricultural regions.
- Improved temporal coverage.
- Field-validated vegetation and moisture interpretations.
- Additional geospatial analysis capabilities.

### Production AI Models

- Field-level or village-level yield records with permission to use them.
- Yield models that use in-season weather and satellite measurements.
- Independently validated crop-specific models.
- Expert-labeled Tamil Nadu crop disease datasets.

### Advanced Forecasting

- Independent operational forecast validation.
- Regional climate uncertainty assessment.
- Field-validated crop-growth models.
- Improved drought and water-stress assessment.

### Financial Intelligence

- Expanded educational profitability and risk scenarios.
- Explainable agricultural financial research.
- Financial-institution integrations subject to authorization and regulatory review.
- Verified document workflows.

### Agricultural Marketplace

- Authorized market arrivals and actual traded-volume integrations.
- Validated demand and commodity-price forecasts.
- Extended buyer discovery.
- Production supply-chain integrations.

### Scalable Agriculture Ecosystem

- Continuous collection infrastructure.
- Broader regional data coverage.
- Native-language usability evaluation.
- Assistive-technology acceptance.
- Supervised farmer pilots.
- Production deployment and performance validation.

---

## 📚 Engineering & Research Scope

AgriVision demonstrates the practical integration of:

- Full-stack application development.
- Artificial intelligence and machine learning.
- Geospatial computing and remote sensing.
- Agricultural data engineering.
- Time-series forecasting.
- Scientific model evaluation.
- Adaptive decision-support systems.
- Real-time communication.
- Secure multi-user workflows.
- Sustainable agriculture technology.
- Containerized software deployment.

---

## 👩‍💻 Developer & Maintainer

### Divya Shree S.

B.E. Computer Science and Engineering — Artificial Intelligence & Machine Learning

Sathyabama Institute of Science and Technology, Chennai.

[GitHub — DivyaShreeS09](https://github.com/DivyaShreeS09)

---

<div align="center">

**Monitor. Understand. Predict. Plan. Trade. Act.**

*Building a more intelligent, connected and sustainable agricultural ecosystem.*

</div>
