import React from "react";

const MODEL_NAMES = [
  ["OLS", "OLS"],
  ["ARIMA", "ARIMA"],
  ["ARIMA_GARCH_mean", "ARIMA + GARCH"],
  ["OLS_GARCH_mean", "OLS + GARCH"],
];

export default function BacktestDashboard({ data, loading, error, assetLabel }) {
  const mean = data?.mean_race || {};
  const volatility = data?.volatility_race || {};

  return (
    <section className="side-panel backtest-dashboard">
      <h2>Backtest · {assetLabel}</h2>
      {loading ? (
        <p>Calculating out-of-sample scores…</p>
      ) : error ? (
        <p className="api-error">{error}</p>
      ) : !data ? (
        <p>Run a race to see rolling-window results for the selected market.</p>
      ) : (
        <>
          <small className="dashboard-meta">
            {data.design?.scheme} · {data.design?.evaluation_size} forecasts · h={data.design?.horizon}
          </small>
          <div className="dashboard-table">
            <div><b>Mean model</b><b>RMSE</b><b>vs zero</b></div>
            {MODEL_NAMES.map(([key, label]) => (
              <div key={key}>
                <span>{label}</span>
                <span>{mean[key]?.RMSE?.toFixed(2) ?? "—"} pp</span>
                <span>{mean[key]?.RMSE_vs_Naive_pct?.toFixed(1) ?? "—"}%</span>
              </div>
            ))}
          </div>
          <small className="dashboard-unit-note">
            Mean errors in percentage points; relative RMSE as % of zero-return benchmark.
          </small>
          <div className="dashboard-volatility">
            <b>Volatility · variance RMSE</b>
            {["ARIMA_GARCH", "OLS_GARCH"].map((key) => (
              <span key={key}>
                {key.replace("_", " ")}: {volatility[key]?.Variance_RMSE?.toFixed(2) ?? "—"} pp²
              </span>
            ))}
            <span>Historical: {volatility.Historical_Variance_Naive?.Variance_RMSE?.toFixed(2) ?? "—"} pp²</span>
          </div>
        </>
      )}
    </section>
  );
}
