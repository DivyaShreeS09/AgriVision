# Setup, configuration and testing

How to run AgriVision on your own computer and check it.

## Getting Started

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

## Environment Configuration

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

## Testing & Quality Assurance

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

## Deployment Architecture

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
