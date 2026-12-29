<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/logo-dark.webp">
  <img src="frontend/public/brand/logo-light.webp" alt="AgriVision" width="380">
</picture>

# AgriVision

### Beyond the Field. Ahead of the Future.

**From satellite intelligence to decisions on the ground.**

An evidence-driven agricultural intelligence platform integrating remote sensing, geospatial analytics, artificial intelligence, climate intelligence, farm management and agricultural market insights into a unified bilingual workspace for Tamil Nadu.

[**Explore Live Platform**](https://agrivision-tn.vercel.app/) · [**Case Study**](docs/case-study.md) · [**Documentation**](docs/features.md) · [**Research**](docs/research.md)

![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)
![Languages](https://img.shields.io/badge/Languages-English%20%7C%20Tamil-C6A047?style=flat-square)

</div>

![AgriVision — Agricultural Intelligence Platform](docs/screenshots/landing-evidence.webp)

> A satellite can observe an entire field. A farmer understands what happens within it. AgriVision connects these perspectives to support more informed agricultural decisions.

---

## Overview

Agriculture generates information across satellite missions, weather services, soil databases, government reports, market systems and farmers' own experiences. Yet bringing these sources together to make a practical decision about an individual field remains challenging.

AgriVision brings this fragmented information into a geographically aware agricultural workspace.

Designed with Tamil Nadu's agricultural context in mind, the platform helps users understand their fields, identify areas requiring inspection, evaluate environmental conditions, plan agricultural activities, compare market opportunities and manage farm records.

Its guiding principle is simple:

**Agricultural intelligence should not merely present information. It should communicate what that information means, where it comes from and what remains uncertain.**

### Experience AgriVision

Visit [agrivision-tn.vercel.app](https://agrivision-tn.vercel.app/) and select **Explore Demo**.

No registration is required.

The read-only demonstration combines fictional farm records with real satellite imagery, weather data and reported agricultural market prices.

---

## Platform at a Glance

<div align="center">

| 3 | 6 | 20,131 | 8 |
|:---:|:---:|:---:|:---:|
| Satellite missions | Spectral indices | Historical market reports | UN sustainability goals addressed |

| 26 | 15 | 12 | 2 |
|:---:|:---:|:---:|:---:|
| Archived markets | Archived districts | Archived commodities | Interface languages |

</div>

Historical market archive coverage extends through 28 September 2026. Sustainability alignment represents intended contributions rather than measured impact.

---

## The AgriVision Ecosystem

```mermaid
flowchart TD
    A["Agricultural Data Sources"] --> B["Scientific & Geospatial Intelligence"]
    C["Farm Records & Field Boundaries"] --> B
    B --> D["Field-Level Evidence"]
    D --> E["Agricultural Decision Support"]

    E --> F["Field Monitoring"]
    E --> G["Crop & Water Planning"]
    E --> H["Market Intelligence"]
    E --> I["Farm Economics"]
    E --> J["Ask AgriVision"]
    E --> K["Collaborative Action Rooms"]

    F --> L["Informed Agricultural Decisions"]
    G --> L
    H --> L
    I --> L
    J --> L
    K --> L
```

---

## Core Capabilities

### 01 — Satellite & Earth Observation Intelligence

Observe agricultural fields beyond what is immediately visible from the ground.

AgriVision processes public satellite imagery using geographic field boundaries, cloud masking, pixel-quality analysis, spatial alignment and spectral-index calculations.

- Sentinel-2 multispectral observations.
- Landsat 8 and 9 imagery.
- Sentinel-1 radar observations.
- Interactive satellite maps and historical acquisitions.
- Field-specific coverage and quality assessment.
- Natural-colour and spectral-index visualization.
- Temporal comparisons and vegetation observations.
- Relative field-zone ranking through the **Where to Look** layer.

| Satellite Intelligence | Where to Look |
|---|---|
| ![Satellite monitoring workspace](docs/screenshots/satellite-studio.webp) | ![Relative vegetation zones](docs/screenshots/where-to-look.webp) |

#### Spectral Intelligence

| Index | Application |
|---|---|
| NDVI | Vegetation greenness |
| NDWI | Surface-water observation |
| NDMI | Canopy moisture characteristics |
| EVI | Vegetation observation in dense canopies |
| SAVI | Vegetation observation accounting for soil background |
| NDBI | Built-up and bare-surface characteristics |

NDMI and NDBI are mathematical opposites under the implemented formulas and are not independent measurements.

Satellite observations support field inspection; they do not independently diagnose crop diseases or identify the causes of vegetation differences.

[Explore the scientific methodology →](docs/satellite-method.md)

---

### 02 — Intelligent Farm Management

Transform individual fields into organized agricultural workspaces.

- Geographic field registration and polygon mapping.
- Server-side field-area estimation.
- Crop and planting profiles.
- Seasonal agricultural records.
- Field diaries and observations.
- Irrigation and pest-check records.
- Harvest, expenditure and sales management.
- Farm-specific assessments and tasks.

![Interactive farm management and field boundaries](docs/screenshots/farm-fields.webp)

---

### 03 — Climate, Soil & Water Intelligence

Connect environmental evidence with agricultural planning.

- Seven-day weather forecasts and rainfall outlooks.
- Historical rainfall and temperature analysis.
- Provider-aware weather fallback.
- Crop-water requirements and rainfall-balance calculations.
- Soil-property estimates through SoilGrids.
- User-entered laboratory soil reports.
- Crop calendars and growth-stage estimation.
- Crop suitability and reference-based planning.
- Storage and post-harvest guidance.

Laboratory soil measurements take precedence over coarse soil-map estimates when available.

| Weather Intelligence | Crop Water Outlook |
|---|---|
| ![Weather and climate workspace](docs/screenshots/weather.webp) | ![Crop water requirements](docs/screenshots/crop-water.webp) |

![Crop planning workspace](docs/screenshots/crop-planning.webp)

---

### 04 — Ask AgriVision

A multilingual, context-aware agricultural assistant designed to interpret questions using available field evidence.

Users can explore:

- Satellite observations and field conditions.
- Weather forecasts and rainfall.
- Crop stages and planting records.
- Laboratory soil results.
- Reported commodity prices.
- Farm expenses, harvests and seasonal accounts.
- Collaborative tasks and meetings.

The assistant supports English and Tamil text interaction, including mixed-language and transliterated Tamil questions. Browser-supported speech input and answer read-aloud provide additional interaction options.

![Ask AgriVision — Evidence-based agricultural assistant](docs/screenshots/assistant.webp)

#### Evidence-Grounded AI Architecture

```mermaid
flowchart LR
    A["User Question"] --> B["Personal Data Redaction"]
    B --> C["LLM Intent Extraction"]
    C --> D["Validated Structured Request"]
    D --> E["Farm Records & Data Sources"]
    E --> F["Deterministic Calculations"]
    F --> G["Source-Attributed Answer"]
    C -->|Provider unavailable| H["Rule-Based Fallback"]
    H --> D
```

Unlike unrestricted answer generation, the language model interprets the question rather than generating the final factual response.

Validated application logic retrieves records, performs calculations and constructs answers with relevant evidence.

This architecture reduces the opportunity for unsupported figures while preserving transparency when the assistant misunderstands a question or encounters unavailable information.

[Assistant evaluation and voice benchmarks →](docs/testing.md)

---

### 05 — Agricultural Market Intelligence

Support informed selling decisions through transparent agricultural market information.

- Reported minimum, modal and maximum wholesale prices.
- Commodity, market and district filtering.
- Historical price and arrival comparisons.
- Variety and grade compatibility.
- Unit conversions between kilograms and quintals.
- Transportation-adjusted market comparisons.
- Source attribution and report dates.

The historical Tamil Nadu market archive contains 20,131 underlying reports across 12 commodities, 26 markets and 15 districts.

| Reported Market Prices | Historical Market Intelligence |
|---|---|
| ![Agricultural wholesale market prices](docs/screenshots/market-prices.webp) | ![Historical prices and arrivals](docs/screenshots/market-history.webp) |

Reported prices are reference information, not guaranteed purchase offers or future price predictions.

---

### 06 — Digital Marketplace & Agricultural Auctions

Explore structured agricultural trading workflows connecting farm inventory with potential buyers.

- Crop listings and inventory management.
- Buyer discovery and compatibility matching.
- Inventory reservation.
- Order lifecycle management.
- Auction creation and bid tracking.
- Socket.IO-powered updates.
- Dispatch and delivery records.
- Cancellation and stock restoration.
- Supply-chain event traceability.

| Agricultural Marketplace | Auctions |
|---|---|
| ![Marketplace listings and orders](docs/screenshots/marketplace-listings.webp) | ![Agricultural auction workspace](docs/screenshots/auctions.webp) |

Trading workflows are simulations. They do not execute commercial transactions or transfer money.

---

### 07 — Farm Economics & Financial Education

Connect agricultural activity with structured financial planning.

- Seasonal expenditure and revenue records.
- Farm profitability analysis.
- Transportation-cost comparisons.
- Break-even price and yield calculations.
- User-defined financial scenarios.
- Illustrative interest and repayment calculations.

![Farm accounts and seasonal financial analysis](docs/screenshots/farm-accounts.webp)

Financial tools are intended for educational and planning purposes rather than credit scoring, lending decisions or financial transactions.

---

### 08 — Collaboration, Alerts & Government Resources

Translate information into organized agricultural activities.

**Collaborative Action Rooms**

- Shared agricultural workspaces.
- Assigned tasks and responsibility tracking.
- Meeting coordination.
- Recorded decisions.
- Farm-related planning and follow-up.

**Public Agricultural Resources**

- Official alerts and advisories.
- Government scheme references.
- Agricultural information sources.
- In-app notifications.
- Source and licence transparency.

| Collaborative Action Rooms | Alerts & Government Schemes |
|---|---|
| ![Collaborative agricultural action rooms](docs/screenshots/action-rooms.webp) | ![Official alerts and government resources](docs/screenshots/alerts-schemes.webp) |

---

## Designed Around the User

AgriVision presents complex agricultural information through two complementary workspace experiences.

| Farmer View | Professional View |
|---|---|
| Practical observations and suggested field checks | Detailed evidence, scientific context and technical measurements |
| ![Farmer experience](docs/screenshots/farmer-view.webp) | ![Professional experience](docs/screenshots/professional-view.webp) |

The interface incorporates:

- English and Tamil localization.
- Responsive layouts.
- Interactive maps and data visualization.
- Light and dark themes.
- Keyboard navigation.
- Source and date disclosures.
- Explicit loading and unavailable-data states.

| Light Theme | Dark Theme |
|---|---|
| ![Light dashboard](docs/screenshots/dashboard-light.webp) | ![Dark dashboard](docs/screenshots/dashboard-dark.webp) |

![Tamil agricultural intelligence workspace](docs/screenshots/dashboard-tamil.webp)

---

## Scientific & AI Research

AgriVision approaches agricultural intelligence as an engineering and validation problem, rather than simply integrating an AI model into an application.

### Satellite Validation

The satellite-processing pipeline was compared against a separately implemented reference calculation.

| Evaluation | Result |
|---|---|
| Real satellite scenes evaluated | 20 |
| Sentinel-2 scenes | 10 |
| Landsat scenes | 10 |
| Spectral indices compared | 6 |
| Clear-pixel counts using identical sampling | Exact agreement |
| Field-average calculations using identical sampling | Agreement to reported numerical precision |

Additional tests cover cloud contamination, missing bands, mixed pixels, field boundaries and coordinate transformations.

These comparisons validate the processing implementation for the evaluated cases. They do not establish agreement with ground-level agricultural measurements.

[Satellite methodology and evaluation →](docs/satellite-method.md)

### Machine Learning Research

Two agricultural prediction areas were investigated using empirical datasets and explicit release criteria.

| Research Area | Methodology | Current Status |
|---|---|---|
| Agricultural yield prediction | Historical district data, statistical baselines, regression and geographic/temporal evaluation | Research only |
| Paddy disease classification | Image classification, held-out evaluation, abstention and external-dataset evaluation | Research only; disabled |
| Agricultural assistant | LLM-based question interpretation, deterministic evidence retrieval and rule-based fallback | Available |
| Satellite intelligence | Geospatial raster processing, spectral calculations and reference validation | Available |

The paddy disease classifier achieved 91.7% accuracy on held-out images from its original dataset, but only 34.0% and 8.8% on two independent image collections.

Recent-year yield experiments across ten crops did not reliably outperform simple historical baselines.

Both prediction capabilities remain disabled because their evidence did not satisfy the project's release criteria.

**A model that cannot generalize should not become a feature simply because its internal evaluation looks impressive.**

[Read the complete research methodology →](docs/research.md)

---

## System Architecture

AgriVision follows a modular, distributed architecture separating presentation, application logic, scientific computation and persistent data.

```mermaid
flowchart TD
    U["Farmers, Traders & Researchers"] --> F["Next.js Frontend · Vercel"]

    F <-->|"REST API / Socket.IO"| B["Express Backend · Render"]

    B <--> D[("MongoDB Atlas")]

    B <-->|"Authenticated API"| S["FastAPI Scientific Service · Render"]

    B --> A["Assistant Intent Processing"]
    B --> W["Background Workers"]
    W --> D
    W --> S

    A --> L["Cloudflare Workers AI"]

    S --> G["Satellite & Geospatial Processing"]
    S --> C["Weather & Climate"]
    S --> O["Soil Intelligence"]
    S --> M["Market Data"]
    S --> R["Scientific Research"]

    G --> P["External Data Providers"]
    C --> P
    O --> P
    M --> P
```

### Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, Framer Motion |
| Mapping & visualization | Leaflet, Recharts |
| Backend | Node.js, Express 5, Mongoose, Zod, Socket.IO |
| Database | MongoDB Atlas |
| Scientific computing | Python, NumPy, Pandas, SciPy |
| Geospatial processing | Rasterio, PyProj, Shapely |
| Machine learning | Scikit-learn |
| Scientific API | FastAPI, Pydantic |
| Language model | SEA-LION through Cloudflare Workers AI |
| Authentication | JWT, bcrypt |
| Testing | Playwright, Python unittest, Node.js test runner |
| Infrastructure | Vercel, Render, Docker, GitHub Actions |

[Detailed architecture and security controls →](docs/architecture.md)

---

## Engineering & Reliability

The system incorporates:

- Authenticated and role-aware API access.
- Farm ownership and record-level authorization.
- Server-enforced read-only demonstration sessions.
- Request validation and rate limiting.
- Password hashing and session revocation.
- Authenticated internal service communication.
- Provider fallback and dated cached data.
- Background processing and checkpoint recovery.
- Atomic inventory operations and duplicate-request protection.
- Automated testing and continuous integration.

The platform is designed to distinguish unavailable information from valid observations rather than silently replacing missing values with invented data.

### Testing & Validation

| Test Suite | Documented Results |
|---|---:|
| Backend and API | 257 / 257 passed |
| Scientific service | 134 / 134 passed |
| Browser journeys | 37 / 37 passed |
| Automated accessibility evaluation | 1,176 page views; one minor open finding. |
| Real-scene satellite reference comparisons | 20 |

#### Assistant Evaluation

| Evaluation | First-attempt result |
|---|---:|
| Initial 121-question evaluation | 82.6% |
| Fresh question set of 111 questions | 83.8% |
| Internal accuracy target | 90% |

The question sets were created and graded by the project. The published scores precede subsequent assistant corrections and should not be interpreted as independently established accuracy for the current release.

Voice recognition performance varies across browsers, languages and speakers. The expanded human Tamil evaluation reported a 33.0% word error rate, while synthetic mixed-language speech reported 38.9%.

[Complete test results, evaluation details and limitations →](docs/testing.md)

---

## Data Sources

AgriVision integrates attributable scientific and agricultural information.

| Source | Application |
|---|---|
| Copernicus Sentinel | Optical and radar satellite observations |
| USGS Landsat | Earth observation imagery |
| Element 84 Earth Search | Satellite acquisition discovery |
| Microsoft Planetary Computer | Geospatial imagery access |
| Open-Meteo | Weather forecasts and historical climate |
| MET Norway | Backup weather forecasts |
| ISRIC SoilGrids | Modeled soil properties |
| AGMARKNET | Agricultural wholesale market reports |
| India Mandi API | Distribution of reported commodity prices |
| India Data Portal | Historical agricultural production records |
| MandiLens | Historical market archive |
| Tamil Nadu Agricultural University | Agricultural references |
| FAO | Crop-water reference methodologies |
| SACHET | Official alerts |

[Data provenance and research references →](docs/research.md)

---

## Sustainable Development Goals

AgriVision's capabilities are aligned with eight United Nations Sustainable Development Goals.

| SDG | Intended Contribution |
|---|---|
| 02 — Zero Hunger | Agricultural monitoring and crop planning |
| 04 — Quality Education | Accessible bilingual agricultural information |
| 06 — Clean Water and Sanitation | Crop-water and rainfall analysis |
| 08 — Decent Work and Economic Growth | Market information and economic planning |
| 12 — Responsible Consumption and Production | Production planning and traceability workflows |
| 13 — Climate Action | Weather and historical climate intelligence |
| 15 — Life on Land | Vegetation and soil observations |
| 17 — Partnerships for the Goals | Collaborative agricultural workspaces |

![AgriVision sustainability goals](docs/screenshots/sustainability.webp)

These represent the platform's intended contributions. Environmental, economic and agricultural outcomes have not yet been measured through field trials.

---

## What Makes AgriVision Different?

AgriVision's contribution lies in the integration of agricultural evidence, scientific safeguards and practical application workflows within a single field-aware bilingual platform.

Rather than presenting isolated satellite images, weather statistics or market prices, it connects those observations with farm records, agricultural planning and collaborative action.

Key engineering contributions include:

- Field-boundary-aware multisatellite processing.
- Quality-gated interpretation of agricultural imagery.
- Relative field-zone ranking without unsupported diagnoses.
- Independent computational checks of spectral calculations.
- Evidence-grounded multilingual assistant architecture.
- Integration of agricultural, geospatial and economic workflows.
- Explicit model-release decisions based on evaluation evidence.

These capabilities build upon established agricultural and scientific methods. AgriVision does not claim to invent remote sensing or outperform existing commercial platforms without comparative field studies.

[Comparison with existing agricultural platforms →](docs/comparison.md)

---

## Project Structure

```text
AgriVision/
├── frontend/          # Next.js application and browser tests
├── backend/           # Express API, authentication and workflows
├── ai-service/        # Scientific computing, ML and remote sensing
├── docs/              # Architecture, research and screenshots
├── scripts/           # Development and operational utilities
├── .github/           # Continuous integration workflows
└── README.md
```

## Getting Started

### Prerequisites

- Node.js 24
- Python 3.12
- MongoDB
- Git
- Optional Docker and Mailpit

```bash
git clone https://github.com/DivyaShreeS09/AgriVision.git
cd AgriVision
```

The application consists of three independently running services.

| Service | Local Address |
|---|---|
| Frontend | `http://localhost:3000` |
| Backend | `http://127.0.0.1:5000` |
| Scientific service | `http://127.0.0.1:8000` |

Follow the [complete setup guide](docs/setup.md) for dependency installation, environment configuration, database setup, provider credentials and test execution.

---

## Scope & Responsible Use

AgriVision is a deployed agricultural technology and research portfolio project.

- Satellite-derived observations have not been validated against simultaneous ground measurements.
- Farmer usability and agricultural outcomes require field trials.
- Yield prediction and disease diagnosis remain disabled.
- Marketplace, auction and financial transaction workflows are simulations.
- Voice capabilities depend on browser support and recognition quality.
- Production email verification and recovery delivery are currently unavailable.
- Free-tier infrastructure may introduce cold starts and service limits.

The platform is intended to complement agricultural expertise and field observations, not replace them.

[Field validation protocol →](docs/field-trial.md)

---

## Documentation

| Document | Description |
|---|---|
| [Case Study](docs/case-study.md) | Project context and implementation decisions |
| [Feature Reference](docs/features.md) | Complete capabilities and operational status |
| [System Architecture](docs/architecture.md) | Services, APIs and security controls |
| [Satellite Methodology](docs/satellite-method.md) | Remote-sensing calculations and quality checks |
| [Research](docs/research.md) | Data sources and machine-learning experiments |
| [Testing & Evaluation](docs/testing.md) | Test coverage, benchmarks and known limitations |
| [Platform Comparison](docs/comparison.md) | Existing agricultural solutions and project contribution |
| [Field Trial Protocol](docs/field-trial.md) | Proposed agricultural validation methodology |
| [Setup Guide](docs/setup.md) | Installation, configuration and deployment |
| [Third-Party Notices](THIRD_PARTY_NOTICES.md) | Attribution and applicable data terms |

---

## Credits & Attribution

AgriVision uses publicly available agricultural information, scientific datasets and open-source technologies subject to their respective terms.

Contains modified Copernicus Sentinel data 2026.

Refer to the [Third-Party Notices](THIRD_PARTY_NOTICES.md) for applicable licences and attributions.

---

<div align="center">

## Developed by

### DIVYA SHREE.S

B.E. Computer Science and Engineering — Artificial Intelligence & Machine Learning

Sathyabama Institute of Science and Technology, Chennai

[GitHub](https://github.com/DivyaShreeS09) · [Live Project](https://agrivision-tn.vercel.app/)

---

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/logo-dark.webp">
  <img src="frontend/public/brand/logo-light.webp" alt="AgriVision" width="180">
</picture>

**Observe intelligently. Understand scientifically. Decide responsibly.**

*Beyond the Field. Ahead of the Future.*

</div>
