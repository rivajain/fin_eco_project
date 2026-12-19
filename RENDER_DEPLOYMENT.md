# Render deployment repair

The old log `gunicorn your_application.wsgi` uses a Django/WSGI placeholder.
This repository uses FastAPI/ASGI. Adding Gunicorn would not fix the WSGI import.

## Existing Render service (recommended)
In your service's Settings → Build & Deploy:
- Root Directory: backend
- Build Command: python -m pip install -r requirements.txt
- Start Command: bash start.sh
- Health Check Path: /health (under health check settings)
- Runtime: Python 3

Alternative start command: python -m uvicorn main:app --host 0.0.0.0 --port $PORT
If Root Directory is empty: python -m pip install -r backend/requirements.txt
and bash backend/start.sh.

Under Environment:
- BACKEND_CORS_ORIGINS = your exact HTTPS frontend origin (no trailing slash; comma-separated if multiple)
- OPENBLAS_NUM_THREADS = 1
- OMP_NUM_THREADS = 1
- MKL_NUM_THREADS = 1
- PYTHON_VERSION = 3.12.8

Save and choose Manual Deploy → Deploy latest commit. If the next log still references gunicorn,
the wrong service or Start Command is being edited. The root-level render.yaml is an optional Blueprint
for a NEW service; it does not automatically override settings on an existing manual Web Service.

## Connect Vercel after successful start
Open the public Render URL + /health; expect JSON with status ok.
Open /dataset/wti; expect JSON with real returns from the bundled CSVs.
In Vercel set VITE_API_URL to the Render base URL (no /health or /api suffix), then redeploy.
Confirm the frontend reports Python API mode and run a real-data backtest.

If the backend is unreachable, Vercel still serves the labelled published historical forecasts.
Choose a published 250-forecast rolling or 311-forecast expanding preset. These are not demo forecasts.
Custom estimation and unseen-setting forecasts require the public Python backend.
On a free instance, a cold start or high-order ARIMA fitting may take longer; review logs and
avoid simultaneous expensive requests. No credentials or paid services are provisioned by this package.
