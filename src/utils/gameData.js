export const MODELS = [
 {id:"ols",name:"Linear Racer · OLS",color:"#34e08b",label:"LINEAR RACER",subtitle:"Market-linked linear model",eq:"r_asset,t+h = α + β₁r_asset,t + β₂X_t + ε_t",explain:"OLS estimates how the asset's return relates to its own lagged return and external variables available at the forecast origin: USD, volatility, yields, Brent-WTI spread, and Gold.",game:"OLS forecasts use lagged predictors from the Joceline model and are scored against held-out returns."},
 {id:"arima",name:"Momentum Racer · ARIMA",color:"#54bfff",label:"MOMENTUM RACER",subtitle:"Own-history time-series model",eq:"ARIMA(p,d,q)",explain:"ARIMA uses the asset's own past returns and past forecast errors. It captures linear serial patterns without external factors. Model order should be selected on training data only.",game:"The blue horse is the asset-history-only forecast. Its horizon-specific mean forecast is scored against the realized return."},
 {id:"hybrid",name:"Hybrid Racer · ARIMA + GARCH",color:"#ffb44b",label:"HYBRID RISK RACER",subtitle:"Mean forecast plus volatility envelope",eq:"Mean: ARIMA · Variance: GARCH(1,1)",explain:"ARIMA supplies the direction/conditional mean forecast; GARCH models conditional variance and volatility clustering. It produces a risk envelope around the mean—not a guaranteed direction.",game:"The hybrid horse uses the ARIMA mean forecast and a GARCH variance fitted to ARIMA residuals. Evaluate volatility separately using a loss such as QLIKE."},
 {id:"ols_garch",name:"Linear Risk Racer · OLS + GARCH",color:"#d5a5ff",label:"LINEAR + GARCH",subtitle:"OLS mean with GARCH volatility",eq:"Mean: OLS · Variance: GARCH(1,1)",explain:"OLS forecasts the conditional mean while GARCH models changing conditional variance. This combines an explainable linear mean with a volatility estimate; the variance is risk, not a directional forecast.",game:"This runner uses the OLS mean forecast and a separate GARCH variance fitted to OLS residuals. Mean accuracy and volatility accuracy should be reported separately."}
];
export const HORSE_IMAGES = {
 ols:"/pixel/reference-horse-ols.png",
 arima:"/pixel/reference-horse-arima.png",
 hybrid:"/pixel/reference-horse-garch.png",
 ols_garch:"/pixel/reference-horse-you.png",
 you:"/pixel/reference-horse-you.png",
 naive:"/pixel/reference-horse-naive.png",
 garch:"/pixel/reference-horse-garch.png"
};
export const CONFIGURED_API=(import.meta.env.VITE_API_URL||"").trim().replace(/\/+$/,"");
export const API_BASE=CONFIGURED_API||"/api";
export const DEFAULT_DATA_MODE=import.meta.env.PROD&&!CONFIGURED_API?"saved":"live";
export const STOCKS=[["brent","Brent"],["wti","WTI"],["gold","Gold"]];
export const TUTORIAL_STEPS = (ticker, model) => {
 const chosen = MODELS.find(m=>m.id===model) || MODELS[1];
 return [
  {screen:1,title:"Welcome to the Forecasting Horserace",text:`I’m Coach Pixel! Welcome to the track. We’ll use econometric models to forecast ${ticker} returns, then compare their forecasts with what actually happened.`},
  {screen:2,title:"Step 1: Choose a Ticker",text:`You selected ${ticker}. The available market series are Brent (DCOILBRENTEU), WTI (DCOILWTICO), and Gold (GC=F). The ticker determines the return series we forecast and evaluate.`},
  {screen:3,title:"Step 2: Set Forecast Settings",text:"Before racing, set the evaluation window, forecast horizon, and rolling or expanding estimation scheme. The test window must contain at least 250 out-of-sample forecast origins."},
  {screen:4,title:"Step 3: Meet Your Models",text:"Four model horses compete in the mean-return race: OLS and ARIMA forecast the mean directly, while ARIMA-GARCH and OLS-GARCH pair their respective mean models with a volatility estimate."},
  {screen:5,title:`Model Explainer: ${chosen.name}`,text:`${chosen.subtitle}. ${chosen.explain} This is the model you chose to learn about first; the other contenders will still race.`},
  {screen:6,title:"The Race: Out-of-Sample Forecasts",text:"At every forecast origin, each model only sees information available up to that point. The naive zero-return benchmark runs alongside the models. No future data is allowed."},
  {screen:7,title:"Round Result: Forecast vs Actual",text:"After each forecast, compare the predicted return with the realized return. The absolute error is shown, but the overall winner is decided from the full out-of-sample evaluation—not a single round."},
  {screen:8,title:"Final Results: Metrics & Tests",text:"Review RMSE, MSE, MAE and R² for mean forecasts, Variance RMSE and QLIKE for volatility forecasts, benchmark loss ratios, Diebold–Mariano tests, forecasts versus actuals, and cumulative loss differentials."}
 ];
};
