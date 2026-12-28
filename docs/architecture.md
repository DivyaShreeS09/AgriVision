# Architecture reference

Services, technology, internal endpoints and security controls.

## System Architecture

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

## Technology Stack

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

## Project Structure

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

## Scientific API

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

## Security & Data Protection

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
