import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import "./style.css";
import LandingPage from "./components/LandingPage";
import CoachTutorial from "./components/CoachTutorial";
import SetupScreen from "./components/SetupScreen";
import LearnMore from "./components/LearnMore";
import SoundControls from "./components/SoundControls";
import EvaluationResults from "./components/EvaluationResults";
import {ScoreTable, SCORE_MODELS} from "./components/ScoreTable";
import {Chart, LogReturnChart, CandlestickChart, Icon} from "./components/VisualComponents";
import {API_BASE,HORSE_IMAGES,MODELS,STOCKS,TUTORIAL_STEPS} from "./utils/gameData";
import {setSoundEnabled,setSoundVolume,clickSound,startSound,hoofbeats,winnerFanfare,startMusic,stopMusic} from "./utils/audio";

const nav=[["play","Race Arena","play"],["lab","Forecast Lab","lab"],["arena","Model Arena","arena"],["market","Daily Market Stats","chart"],["learn","Model Explainers","learn"],["esg","ESG Centre","info"],["results","Results / Leaderboard","results"],["profile","My Profile","settings"]];
const races=SCORE_MODELS.filter(([key])=>key!=="Naive");
const defaults={asset:"wti",window:250,evaluation_size:250,horizon:1,scheme:"rolling",arima_order:[1,0,0]};
const f=(v,n=4)=>Number.isFinite(v)?v.toFixed(n):"—";
const labelOf=a=>STOCKS.find(([id])=>id===a)?.[1]||a;
const getWinners=row=>{if(!row)return [];const min=Math.min(...races.map(([k])=>Math.abs(row.actual-row[k])));return races.filter(([k])=>Math.abs(Math.abs(row.actual-row[k])-min)<1e-10);};
async function request(path,body,signal){
 const res=await fetch(`${API_BASE}${path}`,{signal,...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
 if(!res.ok){const d=await res.json().catch(()=>({}));throw Error(typeof d.detail==="string"?d.detail:`API returned ${res.status}`);}
 return res.json();
}
function downloadCSV(data){
 const headers=["origin_date","target_date","training_observations","actual","OLS","ARIMA","OLS_GARCH_mean","ARIMA_GARCH_mean","Naive","OLS_GARCH_variance","ARIMA_GARCH_variance","realized_variance_proxy"];
 const csv=[headers.join(","),...data.forecasts.map(row=>headers.map(k=>row[k]??"").join(","))].join("\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download=`${data.asset}-h${data.design.horizon}-forecasts.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function Settings({config,onChange,disabled,observations}){
 const max=observations?observations-config.evaluation_size-config.horizon+1:null;
 return <div className="settings-grid">
  <label>Asset<select disabled={disabled} value={config.asset} onChange={e=>onChange({asset:e.target.value})}>{STOCKS.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>
  <label>Forecast target<select disabled={disabled} value={config.horizon} onChange={e=>onChange({horizon:+e.target.value})}><option value={1}>Next daily return (h=1)</option><option value={5}>Daily return on day 5 (h=5)</option></select></label>
  <label>Training observations<select disabled={disabled} value={config.window} onChange={e=>onChange({window:+e.target.value})}>{[60,100,150,250,500,750,1000].map(v=><option key={v} value={v} disabled={max!==null&&v>max}>{v}</option>)}</select></label>
  <label>Held-out forecasts<select disabled={disabled} value={config.evaluation_size} onChange={e=>onChange({evaluation_size:+e.target.value})}>{[250,300,400,500].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
  <label>Estimation method<select disabled={disabled} value={config.scheme} onChange={e=>onChange({scheme:e.target.value})}><option value="rolling">Rolling window</option><option value="expanding">Expanding window</option></select></label>
  <label>ARIMA p and q<div className="order-select">{[0,2].map((idx,i)=><select aria-label={i===0?"ARIMA p":"ARIMA q"} value={config.arima_order[idx]} key={idx} disabled={disabled} onChange={e=>{const order=[...config.arima_order];order[idx]=+e.target.value;onChange({arima_order:order});}}>{[0,1,2,3].map(v=><option key={v} value={v}>{i===0?"p":"q"}={v}</option>)}</select>)}</div></label>
 </div>;
}
function RaceTrack({row,running,revealed,index,total,onNext,onResults}){
 const min=row?Math.min(...races.map(([k])=>Math.abs(row.actual-row[k]))):0;
 const max=row?Math.max(...races.map(([k])=>Math.abs(row.actual-row[k]))):0;
 return <section className="race-track" aria-label="Animated four-horse race">
  <div className="race-banner"><div><small>PIXEL TURF · HISTORICAL REPLAY</small><h2>Round {Math.min(index+1,total)} / {total}</h2></div><span>{row?`Target: ${row.target_date}`:"Awaiting model forecasts"}</span></div>
  <div className="lanes">{races.map(([key,label,id])=>{
   const error=row?Math.abs(row.actual-row[key]):0;
   const progress=(running||revealed)&&row?(max-min<1e-10?100:100-65*(error-min)/(max-min)):0;
   return <div key={id} className={`lane ${id}`}><b>{label}</b><div className="lane-road"><div className="finish-marker"/><div className={`lane-horse ${running?"galloping":""}`} style={{"--progress":`${progress}%`,"--travel":progress/100}}><img src={HORSE_IMAGES[id]} alt={`${label} horse`}/></div></div></div>;
  })}</div>
  {revealed&&row&&<div className="track-result" role="status"><div><b>🏆 {getWinners(row).map(([,name])=>name).join(" / ")}</b><span>Actual: {f(row.actual)}% · Best error: {f(Math.abs(row.actual-row[getWinners(row)[0][0]]))} pp</span></div><button onClick={index+1<total?onNext:onResults}>{index+1<total?"Next round →":"Results →"}</button></div>}
 </section>;
}
function ForecastTable({row,revealed}){
 return <section className="game-panel"><h2>Current model predictions</h2><p>{row?`Forecast issued after ${row.origin_date}; target ${row.target_date}.`:"Forecasts appear after the real-data backtest."}</p>
  {races.map(([key,label,id])=><div className="forecast-row" key={key}><img src={HORSE_IMAGES[id]} alt=""/><span>{label}{key.includes("GARCH")&&<small> Risk: {f(Math.sqrt(row?.[id==="hybrid"?"ARIMA_GARCH_variance":"OLS_GARCH_variance"]),3)} pp volatility</small>}</span><b>{f(row?.[key])} {row?"%":""}</b></div>)}
  <div className="forecast-row benchmark"><span>Zero-return benchmark</span><b>{row?"0.0000%":"—"}</b></div>{revealed&&row&&<div className="actual-box">Observed return: <strong>{f(row.actual)}%</strong></div>}
  <p className="footnote">The hybrids use the same fitted return mean as their base models. The separate GARCH estimates measure conditional uncertainty.</p>
 </section>;
}

function App(){
 const [intro,setIntro]=useState("landing"),[step,setStep]=useState(1),[page,setPage]=useState("play"),[config,setConfig]=useState(defaults),[selected,setSelected]=useState("arima"),[dataset,setDataset]=useState(null),[datasetError,setDatasetError]=useState(""),[data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[index,setIndex]=useState(0),[running,setRunning]=useState(false),[revealed,setRevealed]=useState(false),[log,setLog]=useState([]),[guess,setGuess]=useState("0.25"),[bet,setBet]=useState("ARIMA"),[stake,setStake]=useState(100),[credits,setCredits]=useState(1250),[profile,setProfile]=useState("Riva"),[theme,setTheme]=useState("violet"),[sound,setSound]=useState(true),[volume,setVolume]=useState(.22),[live,setLive]=useState(null),[liveStatus,setLiveStatus]=useState(""),[history,setHistory]=useState(null),[historyStatus,setHistoryStatus]=useState(""),[period,setPeriod]=useState("2y"),[latest,setLatest]=useState(null),[latestStatus,setLatestStatus]=useState("");
 const timer=useRef(null), pending=useRef(null), latestPending=useRef(null), historyPending=useRef(null);
 const assetLabel=labelOf(config.asset), row=data?.forecasts?.[index], maxRounds=data?Math.min(20,data.forecasts.length):20;
 const winners=getWinners(row), busy=loading||running;
 const enough=!!dataset&&dataset.asset===config.asset&&dataset.returns.length>=config.window+config.evaluation_size+config.horizon-1;
 useEffect(()=>{const ctrl=new AbortController();setDataset(null);setDatasetError("");historyPending.current?.abort();setHistory(null);setHistoryStatus("");request(`/dataset/${config.asset}`,null,ctrl.signal).then(setDataset).catch(e=>{if(!ctrl.signal.aborted)setDatasetError(e.message);});return()=>ctrl.abort();},[config.asset]);
 useEffect(()=>()=>{clearTimeout(timer.current);historyPending.current?.abort();pending.current?.abort();latestPending.current?.abort();stopMusic()},[]);
 useEffect(()=>{setSoundEnabled(sound);if(sound&&intro===null)startMusic();else stopMusic();},[sound,intro]);
 const changeConfig=patch=>{if(busy)return;pending.current?.abort();latestPending.current?.abort();setConfig(c=>({...c,...patch}));setData(null);setLatest(null);setLatestStatus("");setIndex(0);setRevealed(false);setError("");};
 const runBacktest=async()=>{
  if(busy||!enough)return;
  pending.current?.abort();const ctrl=new AbortController();pending.current=ctrl;
  setData(null);setIndex(0);setRevealed(false);setLoading(true);setError("");
  try{const result=await request("/race",config,ctrl.signal);if(!ctrl.signal.aborted)setData(result);}
  catch(e){if(!ctrl.signal.aborted)setError(e.message);}
  finally{if(!ctrl.signal.aborted)setLoading(false);}
 };
 const latestForecast=async()=>{latestPending.current?.abort();const ctrl=new AbortController();latestPending.current=ctrl;setLatest(null);setLatestStatus("Fitting models…");try{const result=await request("/latest",config,ctrl.signal);if(!ctrl.signal.aborted){setLatest(result);setLatestStatus("");}}catch(e){if(!ctrl.signal.aborted)setLatestStatus(e.message);}};
 const launch=()=>{
  if(!row||running||revealed)return;
  const amount=Math.max(0,Math.min(credits,Math.trunc(Number(stake)||0)));
  const manual=guess.trim()!==""&&Number.isFinite(Number(guess))?Number(guess):null;
  setRunning(true);document.querySelector(".race-track")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});startSound();hoofbeats();
  const result={asset:config.asset,horizon:config.horizon,round:index+1,date:row.target_date,actual:row.actual,winner:winners.map(([,name])=>name).join(" / "),guess:manual,error:manual===null?null:Math.abs(manual-row.actual),betWon:winners.some(([key])=>key===bet),stake:amount};
  timer.current=setTimeout(()=>{setRunning(false);setRevealed(true);setLog(l=>[result,...l]);setCredits(c=>c+(result.betWon?amount:-amount));winnerFanfare();},window.matchMedia("(prefers-reduced-motion: reduce)").matches?100:2400);
 };
 const next=()=>{if(index+1>=maxRounds)return;setIndex(i=>i+1);setRevealed(false);setGuess("0.25");};
 const reset=()=>{clearTimeout(timer.current);pending.current?.abort();latestPending.current?.abort();setLoading(false);setRunning(false);setData(null);setLatest(null);setLatestStatus("");setError("");setRevealed(false);setIndex(0);setLog([]);setCredits(1250);setPage("play");setIntro("landing");setStep(1);stopMusic();};
 const go=p=>{setPage(p);window.scrollTo({top:0,behavior:"instant"});};
 const begin=()=>{setIntro(null);setPage("play");startSound();};
 const fetchLive=async()=>{setLive(null);setLiveStatus("Loading daily closing snapshot…");try{setLive(await request("/market-stats"));setLiveStatus("");}catch(e){setLiveStatus(e.message);}};
 const fetchHistory=async()=>{historyPending.current?.abort();const ctrl=new AbortController();historyPending.current=ctrl;const asset=config.asset;setHistory(null);setHistoryStatus("Loading OHLC…");try{const result=await request(`/market-history/${asset}?period=${period}`,null,ctrl.signal);if(!ctrl.signal.aborted){setHistory(result);setHistoryStatus("");}}catch(e){if(!ctrl.signal.aborted)setHistoryStatus(e.message);}};
 const settings=<><Settings config={config} onChange={changeConfig} disabled={busy} observations={dataset?.returns.length}/><p className="footnote">{dataset?`${dataset.returns.length} aligned observations · ${dataset.dates[0]} — ${dataset.dates.at(-1)} · ${dataset.source}`:datasetError?`Data unavailable: ${datasetError}`:"Loading supplied source data…"}. Day 5 means the daily return five observations ahead, not a five-day cumulative return.</p>{dataset&&!enough&&<p className="api-error">Not enough history: select a smaller estimation window or test size.</p>}<button className="submit-btn" disabled={busy||!enough} onClick={runBacktest}>{loading?"Fitting models at each forecast origin…":data?"Re-run Python backtest":"Run real-data backtest"} ▶</button>{error&&<p className="api-error" role="alert">{error}</p>}{loading&&<p role="status">Re-estimating OLS, ARIMA and GARCH at {config.evaluation_size} origins. This can take a minute for higher ARIMA orders. No demo forecasts are substituted.</p>}</>;
 if(intro==="landing")return <div className="intro-stage"><LandingPage onPlay={()=>{clickSound();setIntro("setup")}} onTutorial={()=>{setStep(1);setIntro("tutorial")}} onLearn={()=>setIntro("learn")} onSettings={()=>setSound(s=>!s)}/><SoundControls enabled={sound} onToggle={()=>setSound(s=>!s)} volume={volume} onVolume={v=>{setVolume(v);setSoundVolume(v)}}/></div>;
 if(intro==="setup")return <SetupScreen ticker={config.asset} setTicker={asset=>changeConfig({asset})} model={selected} setModel={setSelected} tickers={STOCKS} models={MODELS} onBack={()=>setIntro("landing")} onTutorial={()=>{setStep(1);setIntro("tutorial")}} onStart={begin}/>;
 if(intro==="learn")return <LearnMore onClose={()=>setIntro("landing")}/>;
 if(intro==="tutorial")return <CoachTutorial step={step} steps={TUTORIAL_STEPS(assetLabel,selected)} onBack={()=>setStep(s=>Math.max(1,s-1))} onNext={()=>step===8?begin():setStep(s=>s+1)} onSkip={begin}/>;
 return <div className="game-shell">
  <header className="topbar"><div className="brand"><img src="/pixel/reference-logo.png" alt=""/><div><h1>THE FORECASTING HORSERACE</h1><span>Econometric models in action</span></div></div><div className="header-status"><b>{assetLabel} · h={config.horizon}</b><span>{credits.toLocaleString()} game credits</span></div></header>
  <div className="app-content">
   <nav className="left-sidebar" aria-label="Main navigation"><span className="sidebar-brand">PIXEL TURF</span>{nav.map(([id,label,icon])=><button key={id} className={page===id?"active":""} aria-current={page===id?"page":undefined} onClick={()=>go(id)}><Icon type={icon}/>{label}</button>)}<button onClick={reset}>↻ Reset game</button></nav>
   <main className="main-content">
    {page==="play"&&<>
     <RaceTrack row={row} running={running} revealed={revealed} index={index} total={maxRounds} onNext={next} onResults={()=>go("results")}/>
     <div className="arena-grid">
      <section className="game-panel"><h2>Race settings</h2>{settings}</section>
      <ForecastTable row={row} revealed={revealed}/>
     </div>
     <section className="game-panel race-actions"><h2>Race the forecasts</h2>
      <p>{row?"Choose your contender and optionally make your own prediction. The actual recorded return is revealed at the finish.":"Run a backtest first to replay genuine out-of-sample forecasts."}</p>
      <div className="settings-grid">
       <label>Your optional forecast (%)<input type="number" step=".01" value={guess} onChange={e=>setGuess(e.target.value)} disabled={running||revealed}/></label>
       <label>Contender<select value={bet} onChange={e=>setBet(e.target.value)} disabled={running||revealed}>{races.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
       <label>Game credits to stake<input type="number" min="0" max={credits} step="1" value={Math.min(stake,credits)} onChange={e=>setStake(Math.max(0,Math.min(credits,Number(e.target.value)||0)))} disabled={running||revealed}/></label>
      </div>
      <small>Optional fictional game credits only. Tied winners all qualify; a winning selection gains the stake, a loss deducts it.</small>
      {!revealed?<button className="submit-btn" disabled={!row||running||loading} onClick={launch}>{running?"Horses racing…":"START FOUR-HORSE RACE ▶"}</button>:<div className="actual-box" role="status"><h3>🏆 {winners.map(([,n])=>n).join(" / ")} {winners.length>1?"tie":"wins"}</h3><p>Actual daily return: {f(row.actual)}% · Best absolute error: {f(Math.abs(row.actual-row[winners[0][0]]))} pp</p><p>{log[0]?.error!==null? `Your absolute error: ${f(log[0]?.error)} pp. `:""}{log[0]?.betWon?"Your chosen contender won.":"Your chosen contender did not win."}</p>{index+1<maxRounds?<button className="submit-btn" onClick={next}>Next held-out round →</button>:<button className="submit-btn" onClick={()=>go("results")}>View results →</button>}</div>}
     </section>
     <ScoreTable data={data}/>{data&&<div className="action-row"><button onClick={()=>downloadCSV(data)}>Download all forecast rows (CSV)</button><button onClick={()=>go("results")}>Full statistical results →</button></div>}
     <section className="game-panel"><h2>Meet the four horses</h2><div className="model-grid">{MODELS.map(m=><article className="model-card" key={m.id}><img src={HORSE_IMAGES[m.id]} alt=""/><h3>{m.name}</h3><p>{m.explain}</p><button onClick={()=>{setSelected(m.id);go("learn")}}>Model details</button></article>)}</div></section>
    </>}
    {page==="lab"&&<><h1>Forecast Lab</h1><section className="game-panel"><h2>Experiment settings</h2>{settings}<p>ARIMA order is specified before the backtest. The official OLS coefficients are estimated only from the training data; no manual demo weights are substituted.</p><button onClick={()=>go("play")}>Back to race arena →</button></section><ScoreTable data={data}/><section className="game-panel"><h2>Forecast beyond last observation</h2><p>Fit the same models through the latest supplied date. No actual target is known here, so no winner is assigned.</p><button disabled={busy||!dataset||latestStatus==="Fitting models…"} onClick={latestForecast}>Fit latest forecast</button>{latestStatus&&<p role="status">{latestStatus}</p>}{latest&&<ForecastTable row={{...latest,target_date:`+${config.horizon} trading observation(s), unknown actual`}}/>}</section><EvaluationResults data={data} error={error} loading={loading}/></>}
    {(page==="arena"||page==="learn")&&<><h1>{page==="learn"?"Model Explainers":"Model Arena"}</h1><div className="model-grid">{MODELS.map(m=><article className={`game-panel model-card ${selected===m.id?"selected":""}`} key={m.id}><img src={HORSE_IMAGES[m.id]} alt=""/><h2>{m.name}</h2><p>{m.explain}</p><code>{m.eq}</code><p>{m.game}</p><button onClick={()=>{setSelected(m.id);go("learn")}}>{selected===m.id?"Focused model":"Focus model"}</button></article>)}</div><section className="game-panel"><h2>Fair comparisons</h2><p>All models predict identical targets using historical information. GARCH is evaluated separately for risk. Ties and negative out-of-sample R² are valid outcomes.</p></section></>}
    {page==="results"&&<><h1>Results / Leaderboard</h1><ScoreTable data={data}/><section className="game-panel"><h2>Played rounds</h2><div className="table-scroll"><table><thead><tr><th>Round</th><th>Asset / h</th><th>Target date</th><th>Actual (%)</th><th>Personal error (pp)</th><th>Winner(s)</th></tr></thead><tbody>{log.map((l,i)=><tr key={i}><td>{l.round}</td><td>{labelOf(l.asset)} / {l.horizon}</td><td>{l.date}</td><td>{f(l.actual)}</td><td>{f(l.error)}</td><td>{l.winner}</td></tr>)}</tbody></table></div>{!log.length&&<p>No played rounds yet.</p>}</section>{data&&<button onClick={()=>downloadCSV(data)}>Download forecast CSV</button>}<EvaluationResults data={data} error={error} loading={loading}/></>}
    {page==="market"&&<><h1>Daily market stats</h1><section className="game-panel"><h2>Supplied historical data</h2><label>Asset <select value={config.asset} disabled={busy} onChange={e=>changeConfig({asset:e.target.value})}>{STOCKS.map(([a,n])=><option key={a} value={a}>{n}</option>)}</select></label>{dataset?<><p>{dataset.source} · {dataset.dates[0]} — {dataset.dates.at(-1)} · {dataset.ticker}</p><h3>Observed close / spot level</h3><Chart series={dataset.closes.slice(-250)} label={`${assetLabel} historical price`}/><h3>Observed log returns (%)</h3><LogReturnChart returns={dataset.returns.slice(-250).map((value,i)=>({value,date:dataset.dates.slice(-250)[i]}))}/><p>No synthetic candlesticks: supplied spot series contain daily levels only. Optional Yahoo OHLC below is separate and never changes the race dataset.</p></>:<p>{datasetError||"Loading history…"}</p>}</section><section className="game-panel"><h2>Optional live-provider daily close snapshot</h2><button onClick={fetchLive} disabled={liveStatus.startsWith("Loading")}>Fetch latest market closes</button>{liveStatus&&<p role="status">{liveStatus}</p>}{live&&<div className="table-scroll"><table><thead><tr><th>Asset</th><th>Date</th><th>Last close</th><th>Change (%)</th></tr></thead><tbody>{live.items.map(r=><tr key={r.ticker}><td>{r.asset}</td><td>{r.as_of}</td><td>{f(r.last_close,2)}</td><td>{f(r.daily_change_pct,2)}</td></tr>)}</tbody></table></div>}</section><section className="game-panel"><h2>Optional provider OHLC</h2><label>Period <select value={period} disabled={historyStatus==="Loading OHLC…"} onChange={e=>{historyPending.current?.abort();setPeriod(e.target.value);setHistory(null);setHistoryStatus("")}}>{["6mo","1y","2y","5y"].map(v=><option key={v}>{v}</option>)}</select></label><button onClick={fetchHistory} disabled={historyStatus==="Loading OHLC…"}>Load provider OHLC</button>{historyStatus&&<p role="status">{historyStatus}</p>}{history&&history.ticker===config.asset.toUpperCase()&&<><p>{history.provider} · adjusted OHLC</p><CandlestickChart candles={history.candles}/></>}</section></>}
    {page==="esg"&&<><h1>ESG Centre</h1><div className="model-grid">{[["Environmental","Energy transition, emissions and policy changes may affect market risk."],["Social","Workforce and supply-chain issues may affect companies and commodities."],["Governance","Transparency and disclosure influence how investors assess uncertainty."]].map(([n,t])=><section className="game-panel" key={n}><h2>{n}</h2><p>{t}</p></section>)}</div><p>Context only; no ESG signal or fabricated live disclosure is included in the models.</p></>}
    {page==="profile"&&<><h1>My Profile</h1><section className="game-panel"><div className="profile-card"><img src="/pixel/reference-coach.png" alt="Player avatar" style={{filter:theme==="gold"?"sepia(1)":theme==="mint"?"hue-rotate(80deg)":"none"}}/><div className="settings-grid"><label>Display name<input value={profile} onChange={e=>setProfile(e.target.value)} maxLength={20}/></label><label>Avatar theme<select value={theme} onChange={e=>setTheme(e.target.value)}>{["violet","gold","mint"].map(t=><option key={t}>{t}</option>)}</select></label></div></div><h3>{profile||"Player"} · {credits} credits</h3><p>Completed rounds: {log.length} · Contender wins: {log.filter(l=>l.betWon).length}</p><SoundControls enabled={sound} onToggle={()=>setSound(s=>!s)} volume={volume} onVolume={v=>{setVolume(v);setSoundVolume(v)}}/><button onClick={reset}>Reset session</button></section></>}
   </main>
  </div>
  <footer>PIXEL TURF · Supplied historical data · Educational use only</footer>
 </div>;
}
createRoot(document.getElementById("root")).render(<App/>);
