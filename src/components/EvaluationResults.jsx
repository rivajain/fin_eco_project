import React from "react";
import ForecastCharts from "./ForecastCharts";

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
  const volDM = data.volatility_dm || {};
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
      <ForecastCharts data={data}/>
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
      <h4>Diebold–Mariano tests · QLIKE loss (volatility)</h4>
      <div className="eval-dm-table">
        <div><b>Comparison</b><b>DM statistic</b><b>p-value</b><b>Mean QLIKE diff.</b></div>
        {Object.entries(volDM).map(([name,result])=><div key={name}>
          <span>{name.replaceAll("_"," ")}</span>
          <span>{result.statistic?.toFixed(3) ?? "—"}</span>
          <span>{result.p_value?.toFixed(4) ?? "—"}</span>
          <span>{result.mean_loss_difference?.toFixed(4) ?? "—"}</span>
        </div>)}
      </div>
      {Object.keys(volDM).length===0&&<p className="eval-foot">This backend has not yet been updated with volatility DM tests. Deploy the current backend or use the updated saved backtests.</p>}
      <p className="eval-foot">Returns and mean forecast errors are in percentage points; variance is in pp². Squared daily return is a noisy conditional second-moment proxy; hybrid risk scores use variance + mean squared. DM p-values are approximate.</p>
    </div>
  );
}

export default EvaluationResults;
