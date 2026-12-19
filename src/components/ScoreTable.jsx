import React from "react";
export const SCORE_MODELS = [
  ["OLS", "OLS", "ols"], ["ARIMA", "ARIMA", "arima"],
  ["OLS_GARCH_mean", "OLS + GARCH", "ols_garch"],
  ["ARIMA_GARCH_mean", "ARIMA + GARCH", "hybrid"],
  ["Naive", "Zero-return benchmark", "naive"]
];
const f = (value, n=4) => Number.isFinite(value) ? value.toFixed(n) : "—";
export function ScoreTable({data}) {
  const best = data ? Math.min(...SCORE_MODELS.map(([key])=>data.mean_race[key].RMSE)) : null;
  return <section className="game-panel score-panel">
    <h2>Out-of-sample model scores</h2>
    <p>{data ? `${data.design.evaluation_size} identical held-out targets · ${data.design.first_target_date} – ${data.design.last_target_date} · h=${data.design.horizon} · ${data.design.scheme}` : "Run the Python backtest to calculate these scores from the supplied data."}</p>
    {data&&<p className="score-source">{data.execution_source==="saved"?"Source: published historical Python backtest (computed before deployment).":"Source: Python API, fitted on request."}</p>}
    <p className="table-hint">Swipe or scroll horizontally to see every metric →</p><div className="table-scroll" tabIndex={0} role="region" aria-label="Model scores, scroll horizontally if necessary">
      <table><thead><tr><th>Model</th><th>RMSE (pp)</th><th>MSE (pp²)</th><th>MAE (pp)</th><th>R²</th><th>R² vs zero</th></tr></thead>
      <tbody>{SCORE_MODELS.map(([key,label,id])=>{
        const m=data?.mean_race?.[key], wins=m&&Math.abs(m.RMSE-best)<1e-10;
        return <tr key={key} className={wins?"best-score":""}><th scope="row"><span className={`model-dot ${id}`}/>{label}{wins&&<small> · best (incl. ties)</small>}</th><td>{f(m?.RMSE)}</td><td>{f(m?.MSE)}</td><td>{f(m?.MAE)}</td><td>{f(m?.R2)}</td><td>{f(m?.R2_vs_Naive)}</td></tr>;
      })}</tbody></table>
    </div>
    <p className="footnote">Lower errors are better; higher R² is better. R² = 1 − SSE / SST (held-out mean). R² vs zero = 1 − SSE / SSE of the zero-return benchmark. Negative values are valid. The two-step hybrids share their base model's mean forecast and may tie; GARCH adds risk forecasts, not a directional signal.</p>
    {data && <><h3>Volatility scores</h3><div className="table-scroll" tabIndex={0} role="region" aria-label="Volatility scores"><table><thead><tr><th>Model</th><th>Risk RMSE (pp²)</th><th>Risk MSE (pp⁴)</th><th>QLIKE</th></tr></thead><tbody>{[["OLS_GARCH","OLS + GARCH"],["ARIMA_GARCH","ARIMA + GARCH"],["Historical_Variance_Naive","Historical benchmark"]].map(([key,label])=><tr key={key}><th scope="row">{label}</th><td>{f(data.volatility_race[key]?.Variance_RMSE)}</td><td>{f(data.volatility_race[key]?.Variance_MSE)}</td><td>{f(data.volatility_race[key]?.QLIKE)}</td></tr>)}</tbody></table></div><p className="footnote">Squared observed daily return is a noisy proxy for the conditional second moment; hybrid variance plus squared mean is scored against it. Lower is better for both losses.</p>
    {Object.values(data.fit_warnings||{}).some(v=>v>0)&&<p role="status" className="api-error">Optimizer convergence warnings: {Object.entries(data.fit_warnings).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join(", ")}. Finite estimates are retained but interpret these results cautiously or choose a simpler ARIMA order.</p>}</>}
  </section>;
}
