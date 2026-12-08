"""OLS-GARCH hybrid: OLS conditional mean with GARCH residual variance."""
from __future__ import annotations

import numpy as np

from models.garch import forecast_variance
from models.ols import fit_forecast as ols_fit_forecast


def forecast_from_residuals(
    residuals: np.ndarray,
    horizon: int = 1,
    distribution: str = "t",
) -> float:
    return forecast_variance(residuals, horizon, distribution)


def fit_forecast(
    returns: np.ndarray,
    exog: np.ndarray,
    next_exog: np.ndarray,
    horizon: int = 1,
    distribution: str = "t",
) -> tuple[float, float]:
    mean_forecast, residuals = ols_fit_forecast(returns, exog, next_exog)
    variance_forecast = forecast_from_residuals(residuals, horizon, distribution)
    return mean_forecast, variance_forecast
