# WhyRisk

WhyRisk is a healthcare risk-prediction and clinical decision-support
platform built during a machine-learning internship at Ezitech Institute
(Eziline Software House), Islamabad (Jul-Sep 2026). It combines a Next.js
web application, a FastAPI machine-learning service, and a Supabase
(PostgreSQL) backend with row-level security.

> **Disclaimer:** WhyRisk is an experimental clinical
> decision-support and research tool. It is not a certified medical
> device and is not a substitute for professional medical diagnosis,
> treatment, or clinical judgment. Predictions must be reviewed by
> qualified healthcare professionals.

## Project status and honest scope

What is actually implemented and served today:

- **Three trained models.** The ML service trains and serves three
  LightGBM models, each a screening aid, not a diagnosis:
  - **Diabetes risk** — **AUC-ROC 0.8222** on a stratified held-out test
    split of the balanced 70,692-record CDC BRFSS 2015 health-indicators
    dataset (21 features); because the split is 50/50 this is not
    comparable to performance on a real-world population. Logistic
    Regression, Random Forest, and XGBoost were benchmarked against it,
    with MLflow experiment tracking.
  - **Heart disease risk** — **AUC-ROC 0.8385** on a held-out test split
    of the CDC BRFSS 2020 dataset (319,795 records, 16 features).
  - **Chronic kidney disease risk** — trained on the UCI Chronic Kidney
    Disease dataset, **only 400 records from a single hospital**
    (15 features, mostly lab values). Its held-out AUC-ROC was 1.00, but
    that was measured on just 100 test records from the same small
    dataset: it must not be read as 100% real-world accuracy, and the
    model has not been externally validated. Treat its scores with
    extra caution.
- **SHAP explanations** for the models' predictions, served by the ML
  service (`/explain`), and a disclosure on each diabetes prediction of
  which of the 21 model inputs were recorded and which used documented
  population defaults.
- **A symptom checker** in the frontend that is a **rule-based
  heuristic**, and is labelled as such in the UI. It is not a trained
  model.
- **Platform features:** patient and doctor records, appointments, and
  role-based access (patient / doctor / admin) enforced by Next.js
  middleware and Supabase RLS (106 policies across the migrations).

What is **not** implemented yet: trained models for stroke, liver
disease, breast cancer, and hypertension. Those four are roadmap
items. The data model and parts of the UI refer to them, but no model
exists for them today.

The public demo is live at https://whyrisk.vercel.app, with the ML
service at https://whyrisk-ml-abdu1wahid.vercel.app. This repository
(https://github.com/abduIwahid/WhyRisk) is the source of truth.

## System architecture

WhyRisk is three cooperating services. The browser only ever talks to the
Next.js app; the ML service and the database sit behind server-side API
routes, so model artifacts, API keys and privileged database access never
reach the client.

```mermaid
flowchart TD
    subgraph Users
        P[Patient]
        D[Doctor]
        A[Admin]
        G[Guest - risk check]
    end

    subgraph Vercel["Vercel - whyrisk project"]
        FE["Next.js 14 frontend<br/>welcome / dashboards / patient portal"]
        API["Server API routes<br/>/api/predict · /api/explain<br/>/api/guest-risk · /api/chat<br/>/api/appointments"]
        MW["Session middleware<br/>role gating: patient / doctor / admin"]
    end

    subgraph ML["Vercel - whyrisk-ml project"]
        FAST["FastAPI ML service<br/>API-key protected"]
        M1["Diabetes model<br/>LightGBM · AUC 0.8222"]
        M2["Heart disease model<br/>LightGBM · AUC 0.8385"]
        M3["Kidney disease model<br/>LightGBM · small-data caveat"]
        SHAP["SHAP explainer<br/>per-prediction reasons"]
        FAST --> M1
        FAST --> M2
        FAST --> M3
        FAST --> SHAP
    end

    subgraph SB["Supabase"]
        AUTH["Auth<br/>hashed passwords"]
        DB[("PostgreSQL<br/>profiles · predictions · appointments<br/>alerts · labs · vitals")]
        RLS["Row Level Security<br/>patient sees own rows<br/>doctor sees assigned patients"]
        AUTH --> DB
        RLS --- DB
    end

    subgraph LLM["AI assistant providers"]
        GROQ["Groq - primary<br/>fast Roman Urdu / Urdu / English"]
        GEM["Google Gemini - fallback"]
    end

    P --> FE
    D --> FE
    A --> FE
    G --> FE
    FE --> MW
    MW --> API
    API -->|"predict + explain<br/>{disease, features}"| FAST
    API -->|"anon key, RLS enforced"| DB
    API -->|"chat + in-chat booking"| GROQ
    GROQ -.->|"on failure"| GEM
    FAST -->|"risk score + SHAP reasons"| API
    API -->|"score, explanation,<br/>saved to history"| FE
```

### Components

| Component | Technology | Responsibility |
| --- | --- | --- |
| Web frontend | Next.js 14 App Router, Tailwind CSS, shadcn/ui | Welcome/landing, guest risk check with disease selector, patient portal, doctor/admin dashboards, Alert Center and Risk Queue, model card |
| Server API routes | Next.js route handlers (`frontend/src/app/api/`) | Validate inputs per disease, call the ML service server-side, persist predictions, run the assistant and booking flow; secrets stay server-side |
| ML service | FastAPI, LightGBM, SHAP (`ml-service/`) | Serves the three disease models (`/predict`, `/explain`, plus `/predict/heart`, `/predict/kidney` and matching explain routes), model status and drift status; API-key protected, 401 without a key |
| Database and auth | Supabase PostgreSQL + Supabase Auth | Profiles, predictions (with disease label), appointments, alerts, labs and vitals; Row Level Security policies enforce who can read which rows |
| AI assistant | Groq primary, Google Gemini fallback | Language-mirroring chat (Roman Urdu / Urdu / English), doctor suggestion by condition, appointment booking and cancellation inside the chat; template reply only if both providers fail |
| Deployment | Vercel (two projects) + Supabase cloud | `whyrisk` frontend project and `whyrisk-ml` ML project deploy independently; Supabase hosts database and auth |

### How a prediction flows

```mermaid
sequenceDiagram
    actor U as Patient / Guest
    participant FE as Next.js frontend
    participant API as Server API route
    participant ML as FastAPI ML service
    participant DB as Supabase (RLS)

    U->>FE: Picks disease, fills risk-check form
    FE->>API: POST /api/predict {disease, features}
    API->>API: Validate ranges for that disease
    API->>ML: POST /predict + /explain (API key)
    ML-->>API: Risk score + SHAP reasons
    API->>DB: Save prediction (disease, inputs, score, explanation)
    DB-->>API: Row saved under RLS policy
    API-->>FE: Score, risk band, top contributing factors
    FE-->>U: Result with reasons and screening disclaimer
    Note over DB,FE: High-risk results surface in the doctor<br/>Risk Queue and Alert Center
```

1. The user picks a disease (diabetes, heart, kidney) and answers the form.
2. The server route validates every value against that disease's ranges;
   nothing is trusted from the browser.
3. The ML service returns a probability and SHAP values explaining which
   inputs pushed the score up or down — the "why" in WhyRisk.
4. The prediction, its inputs and its explanation are stored, so history,
   trends and reports can be rebuilt later.
5. Doctors see high-risk patients first in the Risk Queue, with alerts
   raised automatically instead of hunting through records.

### Design decisions

- **Separate ML service.** Models, training code and Python dependencies
  live apart from the web app, so a new disease model is a new endpoint,
  not a frontend rewrite. Heart and kidney were added this way without
  touching the diabetes flow.
- **LightGBM for all three models.** It won the diabetes benchmark against
  Logistic Regression, Random Forest and XGBoost (tracked in MLflow),
  trains fast on tabular health data, and works with exact TreeExplainer
  SHAP values.
- **Explanation with every score.** A bare percentage is not clinically
  useful; SHAP reasons ship with each prediction and are stored with it.
  SHAP explains what the model used, not what caused the disease.
- **Security in the database, not just the UI.** Row Level Security means
  a patient can only read their own rows and a doctor only assigned
  patients, even if someone calls the API directly. Passwords are hashed
  by Supabase Auth and never stored in application tables.
- **Two assistant providers.** Groq answers first for speed; Gemini is the
  fallback. The assistant only drops to a built-in template if both fail.
- **Screening, not diagnosis.** Every result, the model card and this
  README state the limits plainly, including the kidney model's
  400-record single-hospital dataset. Honest scope over inflated claims.
- **Race excluded from the heart model.** The BRFSS heart dataset carries
  a race feature; it was deliberately left out for fairness.

## Repository layout

```text
frontend/                 Next.js app (see frontend/README.md)
frontend/src/app/         routes: (auth), (dashboard), patient, api/
frontend/scripts/         build helper + dev/ data-seeding script
ml-service/app/           FastAPI application (main.py)
ml-service/model_training/  train.py, seed_db.py
ml-service/tests/         pytest suite (clinical features, API, RLS)
ml-service/data/          training dataset goes here (gitignored)
ml-service/models/        trained artifacts land here (gitignored)
supabase/migrations/      schema, RLS policies, seeds
supabase/functions/       one Edge Function, send-alert (not wired to the frontend yet)
scripts/                  Windows quick-start launchers for local dev
docs/Case Study #U2013 ML-003.pdf   the internship case study for this project
```

## The models

All three are binary-classification LightGBM models served by the ML
service, each with SHAP values per prediction from `/explain`. Every
score is a screening estimate, not a diagnosis.

| Model | Dataset | Records | Features | Held-out AUC-ROC |
| --- | --- | --- | --- | --- |
| Diabetes | CDC BRFSS 2015 - `diabetes_binary_5050split_health_indicators_BRFSS2015.csv` (50/50 split, target `Diabetes_binary`) | 70,692 | 21 | 0.8222 (stratified 80/20 split) |
| Heart disease | CDC BRFSS 2020 | 319,795 | 16 | 0.8385 |
| Chronic kidney disease | UCI Chronic Kidney Disease (single hospital) | 400 | 15 | 1.00 on a 100-record test split - see caveat below |

Diabetes model selection benchmarked Logistic Regression, Random
Forest, XGBoost and LightGBM, tracked in MLflow (experiment
`MediSight_Diabetes_Prediction`); trained artifacts land in
`ml-service/models/production/` (gitignored, produced by training).

Each AUC-ROC figure describes its own task only and does not generalise
to the other conditions. Two caveats matter: the diabetes figure comes
from a balanced 50/50 test split, so it is not comparable to performance
on a real-world population; and the kidney figure comes from only 100
held-out records drawn from the same 400-record, single-hospital
dataset, so a perfect score there is expected to flatter the model and
is not evidence of perfect performance on new patients.

## Setup

Prerequisites: Node.js 18+, Python 3.11, Git. Optional: the Supabase CLI
and Docker, to run Supabase locally instead of using a hosted project.

### 1. Supabase

Create a Supabase project (or run `supabase start` locally), then apply
the migrations:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

### 2. Environment variables

Frontend - copy the example and fill it in:

```bash
cp frontend/.env.example frontend/.env.local
```

The example lists every variable the frontend code reads: the Supabase
URL and keys, the ML service URL, the site URL used for auth redirects,
and the Gemini API key used by the AI-assistant chat route (server-side
only).

ML service - copy the example and fill it in:

```bash
cp ml-service/.env.example ml-service/.env
```

The app reads `ML_SERVICE_API_KEY` (authentication, see the API
contract below) and `ALLOWED_ORIGINS` (CORS). `DATABASE_URL` is only
used by the seeding script (Setup step 5).

### 3. ML service

```bash
cd ml-service
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt        # inference only
```

Three requirements files, all exactly pinned: `requirements.txt`
(inference), `requirements-train.txt` (adds MLflow and the seeder's
database driver, for training), `requirements-dev.txt` (adds pytest,
for the test suite).

The dataset and training steps below cover the diabetes pipeline; the
heart disease and kidney models are trained from the CDC BRFSS 2020 and
UCI Chronic Kidney Disease datasets respectively (see "The models"
above for sizes and measured performance).

Download and derive the diabetes dataset (no account needed - the script pulls
the canonical UCI file, dataset 891 "CDC Diabetes Health Indicators",
and derives the balanced 50/50 BRFSS 2015 CSV with a fixed seed):

```bash
pip install -r requirements-train.txt
python model_training/fetch_dataset.py
```

Manual alternative: download "Diabetes Health Indicators Dataset"
(Kaggle, BRFSS 2015) and place the CSV at
`ml-service/data/diabetes-health-indicators-dataset/diabetes_binary_5050split_health_indicators_BRFSS2015.csv`.

Train (benchmarks LR / Random Forest / XGBoost / LightGBM and writes
the best artifact to `ml-service/models/production/`):

```bash
python model_training/train.py
```

Run the API:

```bash
uvicorn app.main:app --reload --port 8000
```

Interactive docs: http://localhost:8000/docs - train first: until a
model artifact exists, `/predict` and `/explain` return 503.

Docker: the image ships the trained artifact, so train first, then
build (the build fails loudly if the artifact is missing):

```bash
cd ml-service
docker build -t whyrisk-ml .
docker run -p 8000:8000 -e ML_SERVICE_API_KEY=<your-key> whyrisk-ml
```

### 4. Frontend

```bash
cd frontend
npm install
npm run dev
```

Dev server: http://localhost:3000 - on Windows, `scripts/quickstart.bat`
and `scripts/quickstart.ps1` automate starting Supabase, the ML service,
and the frontend together.

### 5. Seed demo data (optional, development only)

With `DATABASE_URL` set (see `ml-service/.env.example`):

```bash
python ml-service/model_training/seed_db.py
```

Demo doctor accounts are seeded by the later migrations and by
`supabase/seed_doctors_via_sql_editor.sql`.

For a fuller, self-contained demo dataset (hospitals, 12 doctors,
40 patient records with vitals, diagnoses, stored risk assessments
and appointments), run `supabase/seed-demo.sql` once in the SQL Editor
after the migrations. It is synthetic demonstration data only - every
person in it is fictional - and `supabase/seed-demo-teardown.sql`
removes exactly those rows. Seed structure and distributions follow
two public synthetic Kaggle datasets ("Multi-Location Healthcare
Clinic Revenue Dataset" by Nudrat Abbas, CC0; "Synthetic Hospital
Visits and Billing Records" by Aya A Saad, MIT); all named identities
in the pack are fictional demo personas created for this project.

## API endpoints (ML service)

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/` | no | Health check |
| POST | `/predict` | API key | Diabetes, heart disease or kidney risk prediction |
| POST | `/explain` | API key | SHAP explanation for a prediction |
| GET | `/model-status` | no | Loaded model and metadata |
| GET | `/drift-status` | API key | Data-drift status (PSI) |
| POST | `/retrain` | API key | Retrain the model (training environment only) |

**Authentication.** Protected endpoints require an `X-API-Key` header
matching the `ML_SERVICE_API_KEY` environment variable. If the variable
is unset, the service runs in an explicitly logged **dev mode** with no
authentication - never deploy it that way.

**Response contract for `/predict`.** `probability` is the model's own
`predict_proba` probability of the requested condition - that probability is the risk
score. `confidence` is the probability the model assigns to the class it
predicted, `max(p, 1 - p)`, derived directly from `predict_proba`; it is
not a calibrated accuracy estimate. `severity` bands the probability
(Low < 0.2, Moderate < 0.5, High < 0.8, Critical otherwise).

**Inputs and errors.** `/predict` and `/explain` accept either the
legacy flat diabetes payload or `{ "disease": "diabetes" | "heart" |
"kidney", "features": { ... } }`. Diabetes fields are the 21 BRFSS 2015
features, range-validated against their BRFSS coding (binary indicators
0/1, `GenHlth` 1-5, `MentHlth`/`PhysHlth` 0-30, `Age` 1-13, `Education`
1-6, `Income` 1-8, `BMI` 10-80). Heart fields are the 16 BRFSS 2020
features (`BMI` 10-80, binary `Smoking`/`AlcoholDrinking`/`Stroke`/
`DiffWalking`/`Sex`/`PhysicalActivity`/`Asthma`/`KidneyDisease`/
`SkinCancer`, `PhysicalHealth`/`MentalHealth` 0-30, `AgeCategory` 1-13,
`Diabetic` 0-2, `GenHealth` 1-5, `SleepTime` 1-24). Kidney fields are
the 15 UCI CKD features (`age` 1-120, `bp` 40-200 diastolic, `sg`
1.0-1.03, `al`/`su` 0-5, `bgr` 20-600, `bu` 1-400, `sc` 0.2-20, `hemo`
3-20, binary `htn`/`dm`/`cad`/`appet`/`pe`/`ane`). Out-of-range input
returns a clean 422.
Missing or wrong API key: 401. No model artifact loaded: 503 on
`/predict` and `/explain`. Unexpected failures return a generic 500 -
internal exception details are logged server-side only, never sent to
clients.

## Testing

```bash
cd ml-service
pip install -r requirements-dev.txt
pytest tests/
```

The suite is self-contained: on a fresh clone (no model artifact - it
is gitignored), a test fixture trains a tiny LightGBM model on synthetic
BRFSS-shaped data so the API tests run green without the dataset or a
production artifact. If a real artifact from `train.py` exists, it is
used instead and never overwritten. The security tests cover the API-key
contract, the input ranges, and the generic-500 rule.

## Deployment

The frontend deploys from `frontend/` to Vercel and is live at
https://whyrisk.vercel.app. The ML service runs as a separate Vercel
project (`whyrisk-ml`, Python/FastAPI) at
https://whyrisk-ml-abdu1wahid.vercel.app. The frontend reaches it
server-side through `ML_SERVICE_URL`, and callers (the Next.js
`/api/predict` route) must send the service API key as the `X-API-Key`
header (`ML_SERVICE_API_KEY` on the ML host).

`ml-service/Dockerfile` remains as a self-hosting option for the ML
service: the image contains the trained model, so run the training step
before building it. Render is no longer used - the `render.yaml`
blueprint has been removed.

## Further documentation

Additional project documents (PRD, viva notes) are archived on the
`backup-md` branch to keep `main` compact. The internship case study is
`docs/Case Study #U2013 ML-003.pdf`.

## License

MIT - see [LICENSE](LICENSE).

## Medical disclaimer

WhyRisk is an experimental clinical decision-support and research
platform. The predictions, risk scores, explanations, and recommendations
generated by this system should not be considered medical advice or a
definitive diagnosis. Healthcare professionals should independently
evaluate patient information and use appropriate clinical judgment before
making medical decisions. The developers and contributors are not
responsible for medical decisions, treatment outcomes, or patient harm
resulting from the use or misuse of this software.
