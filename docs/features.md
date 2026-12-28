# Feature reference

What each part of AgriVision does. The [README](../README.md) gives the short version.

## Intelligent Farm Management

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

![Field map with registered demonstration fields](screenshots/farm-fields.webp)

## Satellite & Remote Sensing Intelligence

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

![Sentinel-2 NDVI map with spectral indices and acquisition timeline](screenshots/satellite-studio.webp)

![The Where to look layer: least green, middle and greenest third of one field](screenshots/where-to-look.webp)

## Weather & Climate Intelligence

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

![Current modelled weather and seven-day outlook](screenshots/weather.webp)

## Crop Water Intelligence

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

![Estimated crop water use against forecast rainfall](screenshots/crop-water.webp)

## Soil Intelligence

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

## Crop Planning & Growth Intelligence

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

![Crop suitability comparison for a field](screenshots/crop-planning.webp)

## Farm Digital Twin & Adaptive Decision Support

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

### Speaking and listening

- **Speak** uses the browser's own speech recogniser, in Tamil or English. The words appear in the question box, and nothing is sent until the person presses Send.
- The browser's maker may process the audio on its servers. AgriVision does not receive or keep a recording.
- **Listen** reads an answer aloud, with pause, stop, restart and speed controls. It uses a voice installed on the device. An online voice needs a separate choice.
- When the microphone, recogniser or voice is unavailable, the page says why, and typing always works.

### How Ask AgriVision answers

1. The server removes phone numbers, email addresses, identity numbers, coordinates, the account name and the field name from the question where it recognises them.
2. A language model, SEA-LION v4 on the free plan of Cloudflare Workers AI, turns the question into a structured request: topic, crop, district, dates and any sum. It receives the question, the one before it, the field's crop and district, and the date. It never receives farm records and never writes the answer.
3. Code checks that request, looks up the records and works out any sum from the farmer's own numbers.
4. Every statement is worded by code with its source and date. Pesticide doses, diagnoses, loan decisions, and price or yield predictions are declined with fixed text.

Cloudflare states that it does not train on this content or keep it after the reply. Daily limits keep use inside the free allowance. When the allowance, a limit or the service runs out, fixed rules answer instead and the page says so.

![Ask AgriVision answering from field evidence](screenshots/assistant.webp)

## Agricultural Market Intelligence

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
| ![Latest reported prices](screenshots/market-prices.webp) | ![Historical prices and arrivals](screenshots/market-history.webp) |

## Agricultural Marketplace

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

![Listings, simulated order and traceability](screenshots/marketplace-listings.webp)

## Agricultural Auctions

AgriVision supports interactive auction workflows for agricultural listings.

- Auction creation.
- Buyer participation.
- Bid submission.
- Concurrent bid handling.
- Current highest-bid tracking.
- Auction status filtering.
- Real-time updates through Socket.IO.

Auction functionality demonstrates digital agricultural trading without transferring actual funds.

![Simulated auction lots](screenshots/auctions.webp)

## Supply Chain Traceability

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

## Financial Planning & Economic Intelligence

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

![Season accounts from sample diary entries](screenshots/farm-accounts.webp)

## Collaboration & Action Rooms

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

![Action room with tasks and a recorded decision](screenshots/action-rooms.webp)

## Notifications & Communication

- Real-time in-app notifications.
- Farm-plan change notifications.
- Unread count and saved read status.
- Account-scoped event delivery.
- Optional email verification.
- Optional password recovery.
- Consent-based farm-plan email.
- Durable email recovery queue.

Email delivery requires an appropriately configured transport. The live site has no email sender yet, so password recovery there says that email is switched off. Local Mailpit support is provided for development and testing.

![Official alerts and government schemes](screenshots/alerts-schemes.webp)

## User Experience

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
| ![Farmer view](screenshots/farmer-view.webp) | ![Professional view](screenshots/professional-view.webp) |

| Dark mode | Tamil |
|---|---|
| ![Dark mode](screenshots/dashboard-dark.webp) | ![Tamil](screenshots/dashboard-tamil.webp) |

## Sustainable Development Goals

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

![Sustainable Development Goals on the landing page](screenshots/sustainability.webp)
