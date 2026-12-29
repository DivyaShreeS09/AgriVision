<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="frontend/public/brand/logo-dark.webp">
  <img src="frontend/public/brand/logo-light.webp" alt="AgriVision" width="400">
</picture>

**Satellite, weather, soil and market evidence for one farm field, in Tamil and English.**

[**Open the live site**](https://agrivision-tn.vercel.app/) · [Case study](docs/case-study.md) · [Features and status](docs/features.md) · [Satellite method](docs/satellite-method.md) · [Test results](docs/testing.md) · [Run it yourself](docs/setup.md)

</div>

![Landing page](docs/screenshots/landing-evidence.webp)

**Try it without an account.** Choose **Explore demo** on the live site. It opens a read-only sample farm in Thanjavur. The farmer, diary, costs, orders and meetings are invented for the demo; the weather, satellite images and reported market prices are real. The free servers sleep when idle, so the first visit can take up to a minute.

## The problem

A farmer in Tamil Nadu who wants to know which part of a field to walk first, whether rain is coming, or what paddy fetched yesterday has to look in several places. Most of them are in English, and few say how old or how certain their numbers are.

AgriVision puts those answers on one page for one field. Every figure carries its source and date. When data is missing or too weak to use, the page says so.

Services such as Plantix, Fasal and EOSDA already offer some of these parts, often with more data. What AgriVision adds is putting them together for one field in Tamil and English, and refusing to show results the evidence does not support. The [comparison](docs/comparison.md) lists the sources.

## What it does

| | |
|---|---|
| **Field from space** | Finds Sentinel-2, Landsat and Sentinel-1 passes over a drawn boundary, masks cloud and shadow, clips to the field and measures six spectral indices |
| **Where to look** | Ranks the parts of one field in one image so a farmer knows where to walk first. An even field is not ranked, and a lower rank is never called poor health |
| **Weather and water** | Seven-day forecast with a second provider as backup, rainfall history, and crop water need compared with rain |
| **Soil** | The farmer's own laboratory test comes first. The 250 m soil map is shown as an estimate |
| **Markets** | Dated AGMARKNET prices, a 20,131-report Tamil Nadu archive, and a comparison of markets after the farmer's own transport cost |
| **Farm diary and accounts** | Seasons, costs, harvest and sales. Profit is withheld until the season's records are confirmed complete |
| **Ask AgriVision** | Typed or spoken questions in English, Tamil or a mix, answered from the field's own records, with optional read-aloud |
| **Selling and working together** | Listings, auctions, traceability and shared rooms. All trading is simulated; no money moves |

| Where to look | Ask AgriVision |
|---|---|
| ![One field ranked into three parts](docs/screenshots/where-to-look.webp) | ![An answer with its sources](docs/screenshots/assistant.webp) |
| **Dashboard** | **Tamil, dark theme** |
| ![What to check today](docs/screenshots/dashboard-light.webp) | ![The dashboard in Tamil](docs/screenshots/dashboard-tamil.webp) |

## How it is built

```mermaid
flowchart LR
    U[Browser] --> F[Next.js 16 on Vercel]
    F --> B[Express 5 API on Render]
    B --> D[(MongoDB Atlas)]
    B -->|internal key| S[FastAPI science service on Render]
    B -->|redacted question only| L[Cloudflare Workers AI]
    S --> P[Satellite, weather, soil and price providers]
```

- **Frontend:** TypeScript, React 19, Tailwind CSS, Leaflet, Recharts.
- **API:** Node.js, Mongoose, Zod, Socket.IO, background workers.
- **Science:** Python, Rasterio, PyProj, Shapely, NumPy, scikit-learn.
- **Checks:** GitHub Actions runs the backend, science, lint, type, translation and build checks on every push.

## Decisions worth reading about

**The language model never writes an answer.** It turns a question into a structured request: topic, crop, place, dates. Code checks that request, looks up the records, does the arithmetic and words the reply. The model cannot invent a price or a rainfall figure because it is never asked for one. Names, phone numbers, coordinates and farm records are kept out of what it receives. When the free daily allowance runs out, fixed rules take over and the page says so.

**Two trained models are switched off.**

| Model | On familiar data | On independent data | Decision |
|---|---|---|---|
| Paddy disease from a photo | 91.7% of held-out images from its own source | 34.0% of 433 and 8.8% of 80 images from two other sources | Off |
| District yield forecast, 10 crops | Rice error 308 kg/ha against 325 kg/ha for a simple average | No crop reliably better than an average of recent years | Off; past records are shown instead |

A disease model that is right nine times in ten on its own photographs, and one time in three on other people's, would mislead the people who rely on it. The method and full figures are in [model research](docs/research.md).

**Satellite measurements are checked, and are not treated as diagnoses.** A second implementation, written without the application's processing code, gives the same six indices on 20 real scenes and on made-up fields with cloud, mixed pixels and missing bands. That proves the arithmetic. It says nothing about the crop, so each finding gives something to check on foot. See [satellite method](docs/satellite-method.md).

**Failures are planned for.** Tests cut downloads short, damage images and stop the database. The page then shows a dated saved copy or a reason, never an invented value. See [test results](docs/testing.md).

**The demo is read-only on the server, too.** The interface hides forms that change records, and the API refuses every such request from a demo session. Sample listings and auctions are kept out of what registered users see.

## What this is not

- It is a portfolio and research project with no claim of farmer adoption. No field trial has been run; the [protocol and bilingual forms](docs/field-trial.md) are ready.
- It gives no diagnosis, pesticide dose, loan decision, or price or yield prediction.
- Weather and soil-map values are model estimates for an area, not readings from the field.
- Assistant accuracy has been measured only on question sets written for this project, so no accuracy figure is claimed.
- Speech uses the browser's own recogniser. In small tests it got about 7% of words wrong in short farm questions read by a computer voice, 39% when Tamil and English were mixed, and 54% in general Tamil sentences read by people.
- The Tamil text has not been reviewed by an independent native-speaking agronomist.
- The live site has no email sender, so password reset links cannot be sent.

## Run it

You need Node.js 24, Python 3.12 and MongoDB. [Setup](docs/setup.md) covers installation, configuration and tests.

```bash
git clone https://github.com/DivyaShreeS09/AgriVision.git
```

| Folder | Contents |
|---|---|
| `frontend/` | Website and browser tests |
| `backend/` | API, workers and integration tests |
| `ai-service/` | Satellite, weather, soil and model code, with evaluation results |
| `docs/` | Reference documents and screenshots |

## Next steps

1. The [field trial](docs/field-trial.md), starting with whether "Where to look" points at something real.
2. Expert-labelled leaf photographs from Tamil Nadu fields, before the disease model is reconsidered.
3. Village-level yield records with permission to use them.
4. Review of the Tamil by a native-speaking agronomist.

## Credits

Data terms and attributions are in [third-party notices](THIRD_PARTY_NOTICES.md). Contains modified Copernicus Sentinel data 2026.

Built by **Divya Shree S.**, B.E. Computer Science and Engineering (AI & ML), Sathyabama Institute of Science and Technology, Chennai · [GitHub](https://github.com/DivyaShreeS09)
