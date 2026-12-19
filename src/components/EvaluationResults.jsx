import React from "react";

const MEAN_MODELS = [
  ["OLS", "OLS"],
  ["ARIMA", "ARIMA"],
  ["ARIMA_GARCH_mean", "ARIMA + GARCH mean"],
  ["OLS_GARCH_mean", "OLS + GARCH mean"],
  ["Naive", "Zero-return benchmark"],
];

function EvaluationResults({ data, error, loading }) {
  if (loading) {
    return <div className="eval-results"><h3>Running out-of-sample evaluation…</h3><p>Generating forecasts for each test origin. This may take a moment.</p></div>;
  }
  if (error) {
    return <div className="eval-results"><h3>Backtest could not run</h3><p>{error}</p><p>Check data length, estimation window, test size, and backend availability.</p></div>;
  }
  if (!data) {
    return <div className="eval-results"><h3>Evaluation not available</h3><p>Connect the backend and valid ticker data to generate the evaluation report.</p></div>;
  }

  const mean = data.mean_race || {};
  const volatility = data.volatility_race || {};
  const dm = data["die-bold_mariano"] || {};
  const points = (data.forecasts || []);
  const width = 720;
  const height = 190;
  const pad = 26;
  const values = points.flatMap((row) => [
    row.actual, row.OLS, row.ARIMA, row.ARIMA_GARCH_mean, row.OLS_GARCH_mean,
  ]);
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 0);
  const span = max - min || 1;
  const x = (index) => pad + index / Math.max(1, points.length - 1) * (width - 2 * pad);
  const y = (value) => height - pad - (value - min) / span * (height - 2 * pad);
  const path = (key) => points.map(
    (row, index) => `${index === 0 ? "M" : "L"}${x(index)},${y(row[key])}`,
  ).join(" ");

  let cumulativeLossDifference = 0;
  const cumulative = points.map((row, index) => {
    cumulativeLossDifference += (row.actual - row.ARIMA) ** 2 - (row.actual - row.Naive) ** 2;
    return { index, value: cumulativeLossDifference };
  });
  const cumulativeMin = Math.min(0, ...cumulative.map((point) => point.value));
  const cumulativeMax = Math.max(0, ...cumulative.map((point) => point.value));
  const cumulativeSpan = cumulativeMax - cumulativeMin || 1;
  const cumulativeY = (value) => height - pad - (value - cumulativeMin) / cumulativeSpan * (height - 2 * pad);
  const cumulativePath = cumulative.map(
    (point, index) => `${index === 0 ? "M" : "L"}${x(index)},${cumulativeY(point.value)}`,
  ).join(" ");

  return (
    <div className="eval-results">
      <div className="eval-title-row">
        <h3>Out-of-sample scorecard</h3>
        <span>{data.design?.scheme} · {data.design?.evaluation_size} origins · h={data.design?.horizon}</span>
      </div>
      <div className="eval-score-grid">
        {MEAN_MODELS.map(([key, label]) => (
          <div className={`eval-score-card ${key === "Naive" ? "benchmark" : ""}`} key={key}>
            <b>{label}</b>
            <span>RMSE {mean[key]?.RMSE?.toFixed(3) ?? "—"} pp</span>
            <span>MAE {mean[key]?.MAE?.toFixed(3) ?? "—"} pp</span><span>MSE {mean[key]?.MSE?.toFixed(4) ?? "—"} pp²</span><span>R² {mean[key]?.R2?.toFixed(4) ?? "—"}</span>
            <small>RMSE vs zero: {mean[key]?.RMSE_vs_Naive_pct?.toFixed(1) ?? "—"}%</small>
          </div>
        ))}
      </div>
      <h4>Forecasts vs actuals · Mean race</h4>
      <svg viewBox={`0 0 ${width} ${height}`} className="evaluation-chart" role="img" aria-label="Out-of-sample actual and forecast returns in percentage points">
        {[0.25, 0.5, 0.75].map((fraction) => (
          <line key={fraction} x1={pad} x2={width - pad} y1={height * fraction} y2={height * fraction} stroke="#29476c" strokeDasharray="3 4" />
        ))}
        <path d={path("actual")} fill="none" stroke="#f5d64c" strokeWidth="2.5" />
        <path d={path("OLS")} fill="none" stroke="#34e08b" strokeWidth="1.5" />
        <path d={path("ARIMA")} fill="none" stroke="#54bfff" strokeWidth="1.5" />
        <path d={path("ARIMA_GARCH_mean")} fill="none" stroke="#ffb44b" strokeWidth="1.5" />
        <path d={path("OLS_GARCH_mean")} fill="none" stroke="#c58aff" strokeWidth="1.5" />
      </svg>
      <div className="eval-legend"><span>● Actual</span><span>● OLS</span><span>● ARIMA</span><span>● ARIMA+GARCH</span><span>● OLS+GARCH</span></div>
      <h4>Cumulative loss differential · ARIMA vs zero-return benchmark</h4>
      <p className="eval-foot">Positive values indicate higher accumulated squared error for ARIMA; the loss scale is percentage-points squared.</p>
      <svg viewBox={`0 0 ${width} ${height}`} className="evaluation-chart" role="img" aria-label="Cumulative squared loss difference for ARIMA and zero-return benchmark">
        <line x1={pad} x2={width - pad} y1={cumulativeY(0)} y2={cumulativeY(0)} stroke="#a7bad0" strokeDasharray="4 4" />
        <path d={cumulativePath} fill="none" stroke="#c58aff" strokeWidth="2.5" />
      </svg>
      <h4>Volatility race · Risk second-moment RMSE (pp²) and QLIKE loss</h4>
      <div className="eval-score-grid">
        {["ARIMA_GARCH", "OLS_GARCH", "Historical_Variance_Naive"].map((key) => {
          const score = volatility[key] || {};
          const label = key === "Historical_Variance_Naive" ? "Historical variance" : key.replace("_", " + ");
          return (
            <div className={`eval-score-card ${key === "Historical_Variance_Naive" ? "benchmark" : ""}`} key={key}>
              <b>{label}</b>
              <span>Variance RMSE {score.Variance_RMSE?.toFixed(3) ?? "—"} pp²</span>
              <span>QLIKE {score.QLIKE?.toFixed(3) ?? "—"}</span>
              {score.QLIKE_difference_vs_historical !== undefined
                && <small>QLIKE difference vs history: {score.QLIKE_difference_vs_historical.toFixed(3)}</small>}
            </div>
          );
        })}
      </div>
      <h4>Diebold–Mariano tests · Squared-error loss</h4>
      <div className="eval-dm-table">
        <div><b>Comparison</b><b>DM statistic</b><b>p-value</b><b>Mean loss diff. (pp²)</b></div>
        {Object.entries(dm).map(([name, result]) => (
          <div key={name}>
            <span>{name.replaceAll("_", " ")}</span>
            <span>{result.statistic?.toFixed(3) ?? "—"}</span>
            <span>{result.p_value?.toFixed(4) ?? "—"}</span>
            <span>{result.mean_loss_difference?.toFixed(4) ?? "—"}</span>
          </div>
        ))}
      </div>
      <p className="eval-foot">Returns and mean forecast errors are in percentage points; variance is in pp². Squared daily return is a noisy conditional second-moment proxy; hybrid risk scores use variance + mean squared. DM p-values are approximate.</p>
    </div>
  );
}

export default EvaluationResults;
