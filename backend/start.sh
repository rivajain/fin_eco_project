#!/usr/bin/env bash
# Can also be invoked as bash backend/start.sh from the repository root.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export OPENBLAS_NUM_THREADS="${OPENBLAS_NUM_THREADS:-1}"
export OMP_NUM_THREADS="${OMP_NUM_THREADS:-1}"
export MKL_NUM_THREADS="${MKL_NUM_THREADS:-1}"
exec python -m uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1
