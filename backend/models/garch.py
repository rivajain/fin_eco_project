"""GARCH(1,1) conditional-variance estimator shared by hybrid models."""
from __future__ import annotations

import numpy as np
from arch import arch_model

EPS = 1e-12


def forecast_variance(
    residuals: np.ndarray,
    horizon: int = 1,
    distribution: str = "t",
    full: bool = False,
) -> float:
    """Fit zero-mean GARCH to mean-model residuals and return variance."""
    residuals = np.asarray(residuals, dtype=float)
    fitted = arch_model(
        residuals,
        mean="Zero",
        vol="GARCH",
        p=1,
        q=1,
        dist=distribution,
        rescale=False,
    ).fit(disp="off", show_warning=False)
    forecast = fitted.forecast(horizon=horizon, reindex=False)
    variance = np.maximum(np.asarray(forecast.variance.iloc[-1], dtype=float), EPS)
    if not np.isfinite(variance).all():
        raise ValueError("GARCH forecast is not finite.")
    return (variance, fitted.convergence_flag == 0) if full else float(variance[-1])
