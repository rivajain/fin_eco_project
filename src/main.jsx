import React, {useEffect, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import "@fontsource/press-start-2p/latin-400.css";
import "./style.css";
import LandingPage from "./components/LandingPage";
import CoachTutorial from "./components/CoachTutorial";
import SetupScreen from "./components/SetupScreen";
import LearnMore from "./components/LearnMore";
import SoundControls from "./components/SoundControls";
import EvaluationResults from "./components/EvaluationResults";
import ForecastCharts from "./components/ForecastCharts";
import MarketCharts from "./components/MarketCharts";
import {ScoreTable, SCORE_MODELS} from "./components/ScoreTable";
import {Chart, LogReturnChart, CandlestickChart, Icon} from "./components/VisualComponents";
import {API_BASE,CONFIGURED_API,DEFAULT_DATA_MODE,HORSE_IMAGES,MODELS,STOCKS,TUTORIAL_STEPS} from "./utils/gameData";
import {setSoundEnabled,setSoundVolume,clickSound,startSound,hoofbeats,winnerFanfare,startMusic,stopMusic} from "./utils/audio";

const nav=[["play","Race Arena","play"],["lab","Forecast Lab","lab"],["arena","Model Arena","arena"],["market","Daily Market Stats","chart"],["learn","Model Explainers","learn"],["esg","ESG Centre","info"],["results","Results / Leaderboard","results"],["profile","My Profile","settings"]];
const races=SCORE_MODELS.filter(([key])=>key!=="Naive");
const defaults={asset:"wti",window:250,evaluation_size:250,horizon:1,scheme:"rolling",arima_order:[1,0,0]};
const presets=[
 {id:"rolling250",label:"Rolling · 250 forecasts",window:250,evaluation_size:250,scheme:"rolling",arima_order:[1,0,0]},
 {id:"expanding311",label:"Expanding · 311 forecasts",window:500,evaluation_size:311,scheme:"expanding",arima_order:[0,0,0]}
];
const findPreset=c=>presets.find(p=>p.window===c.window&&p.evaluation_size===c.evaluation_size&&p.scheme===c.scheme&&p.arima_order.join()===c.arima_order.join());
const presetPatch=p=>({window:p.window,evaluation_size:p.evaluation_size,scheme:p.scheme,arima_order:[...p.arima_order]});
const scoreKey=id=>races.find(([, ,model])=>model===id)?.[0]||"ARIMA";
const f=(v,n=4)=>Number.isFinite(v)?v.toFixed(n):"—";
const labelOf=a=>STOCKS.find(([id])=>id===a)?.[1]||a;
const getWinners=row=>{if(!row)return [];const min=Math.min(...races.map(([k])=>Math.abs(row.actual-row[k])));return races.filter(([k])=>Math.abs(Math.abs(row.actual-row[k])-min)<1e-10);};
async function readJSON(res){
 const content=res.headers.get("content-type")||"";
 if(!content.includes("json")){
  throw Error(res.status===401||res.status===403?"Backend requires authentication; use a public production API.":`Expected JSON, got HTTP ${res.status}. Check the deployed API base URL and Vercel protection settings.`);
 }
 const d=await res.json();
 if(!res.ok)throw Error(typeof d.detail==="string"?d.detail:`API returned ${res.status}. Check the deployed API base URL and routes.`);
 return d;
}
async function request(path,body,signal){
 try{
  return await readJSON(await fetch(`${API_BASE}${path}`,{signal,...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})}));
 }catch(e){if(signal?.aborted)throw e; if(e instanceof TypeError)throw Error("Could not reach the Python API. Check its URL, deployment protection and CORS settings.");throw e;}
}
async function savedDataset(asset,signal){
 return readJSON(await fetch(`/data/datasets/${asset}.json`,{signal}));
}
async function savedRace(config,signal){
 const preset=findPreset(config);
 if(!preset)throw Error("Saved replay requires a published preset. Connect the Python API for custom settings.");
 const result=await readJSON(await fetch(`/data/backtests/${config.asset}-${preset.id}-h${config.horizon}.json`,{signal}));
 if(result.asset!==config.asset||result.design.horizon!==config.horizon||!findPreset(result.design)||findPreset(result.design).id!==preset.id)throw Error("Saved forecast settings do not match this race.");
 return {...result,execution_source:"saved"};
}
function downloadCSV(data){
 const headers=["origin_date","target_date","training_observations","actual","OLS","ARIMA","OLS_GARCH_mean","ARIMA_GARCH_mean","Naive","OLS_GARCH_variance","ARIMA_GARCH_variance","Historical_variance","Historical_second_moment","realized_variance_proxy"];
 const csv=[headers.join(","),...data.forecasts.map(row=>headers.map(k=>row[k]??"").join(","))].join("\n");
 const url=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));const a=document.createElement("a");a.href=url;a.download=`${data.asset}-h${data.design.horizon}-forecasts.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function Settings({config,onChange,disabled,observations,saved}){
 const max=observations?observations-config.evaluation_size-config.horizon+1:null;
 return <div className="settings-grid">
  <label>Asset<select disabled={disabled} value={config.asset} onChange={e=>onChange({asset:e.target.value})}>{STOCKS.map(([id,n])=><option key={id} value={id}>{n}</option>)}</select></label>
  <label>Forecast target<select disabled={disabled} value={config.horizon} onChange={e=>onChange({horizon:+e.target.value})}><option value={1}>Next daily return (h=1)</option><option value={5}>Daily return on day 5 (h=5)</option></select></label>
  {saved?<><label>Published backtest preset<select disabled={disabled} value={findPreset(config)?.id||"rolling250"} onChange={e=>onChange(presetPatch(presets.find(p=>p.id===e.target.value)))}>{presets.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label><div className="preset-summary"><b>{config.window} training observations</b><span>{config.scheme} estimation · ARIMA({config.arima_order.join(",")})</span></div></>:<>
  <label>Training observations<select disabled={disabled} value={config.window} onChange={e=>onChange({window:+e.target.value})}>{[60,100,150,250,500,750,1000].map(v=><option key={v} value={v} disabled={max!==null&&v>max}>{v}</option>)}</select></label>
  <label>Held-out forecasts<select disabled={disabled} value={config.evaluation_size} onChange={e=>onChange({evaluation_size:+e.target.value})}>{[250,300,311,400,500].map(v=><option key={v} value={v}>{v}</option>)}</select></label>
  <label>Estimation method<select disabled={disabled} value={config.scheme} onChange={e=>onChange({scheme:e.target.value})}><option value="rolling">Rolling window</option><option value="expanding">Expanding window</option></select></label>
  <label>ARIMA p and q<div className="order-select">{[0,2].map((idx,i)=><select aria-label={i===0?"ARIMA p":"ARIMA q"} value={config.arima_order[idx]} key={idx} disabled={disabled} onChange={e=>{const order=[...config.arima_order];order[idx]=+e.target.value;onChange({arima_order:order});}}>{[0,1,2,3].map(v=><option key={v} value={v}>{i===0?"p":"q"}={v}</option>)}</select>)}</div></label>
  </>}
 </div>;
}
function RaceTrack({row,loading,running,revealed,index,total,onNext,onResults,assetLabel,config,bet,onChoose}){
 const min=row?Math.min(...races.map(([k])=>Math.abs(row.actual-row[k]))):0;
 const max=row?Math.max(...races.map(([k])=>Math.abs(row.actual-row[k]))):0;
 const rows=loading||running||revealed;
 return <section className={`race-track ${rows?"race-track-active":"race-track-idle"}`} aria-label={rows?"Animated four-horse race":"Pixel-art race staging area"}>
  {!rows?<div className="staging-field">
   <div className="staging-info"><b>ROUND {Math.min(index+1,total)} · CURRENT RACE</b><span>{assetLabel} · h={config.horizon}</span><small>{config.scheme} window · {config.window} observations</small></div>
   <div className="staging-runners">{races.map(([key,label,id],i)=><div className={`staging-horse ${id} ${bet===key?"chosen":""}`} key={key} style={{"--position":`${13+i*24}%`}}><span>{label}</span><img src={HORSE_IMAGES[id]} alt={`${label} horse`}/></div>)}</div>
   <div className="stage-hint">{row?"Choose your contender, then start the race.":"Run the real-data backtest to prepare your horses."}</div>
  </div>:<>
  <div className="race-banner"><div><small>PIXEL TURF · HISTORICAL REPLAY</small><h2>Round {Math.min(index+1,total)} / {total}</h2></div><span>{loading?"Fitting real forecasts…":row?`Target: ${row.target_date}`:"Awaiting model forecasts"}</span></div>
  <div className="lanes">{races.map(([key,label,id])=>{
   const error=row?Math.abs(row.actual-row[key]):0;
   const progress=(running||revealed)&&row?(max-min<1e-10?100:100-65*(error-min)/(max-min)):0;
   return <div key={id} className={`lane ${id}`}><b>{label}</b><div className="lane-road"><div className="finish-marker"/><div className={`lane-horse ${running?"galloping":""}`} style={{"--progress":`${progress}%`,"--travel":progress/100}}><img src={HORSE_IMAGES[id]} alt={`${label} horse`}/></div></div></div>;
  })}</div>
  {revealed&&row&&<div className="track-result" role="status"><div><b>🏆 {getWinners(row).map(([,name])=>name).join(" / ")}</b><span>Actual: {f(row.actual)}% · Best error: {f(Math.abs(row.actual-row[getWinners(row)[0][0]]))} pp</span></div><div className="track-next">{index+1<total&&<label>Next contender<select aria-label="Next contender" value={bet} onChange={e=>onChoose(e.target.value)}>{races.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>}<button onClick={index+1<total?onNext:onResults}>{index+1<total?"Next round →":"Results →"}</button></div></div>}
  </>}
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
 const [mode,setMode]=useState(DEFAULT_DATA_MODE),[connectionIssue,setConnectionIssue]=useState(""),[intro,setIntro]=useState("landing"),[step,setStep]=useState(1),[page,setPage]=useState("play"),[config,setConfig]=useState(defaults),[selected,setSelected]=useState("arima"),[dataset,setDataset]=useState(null),[datasetError,setDatasetError]=useState(""),[data,setData]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[index,setIndex]=useState(0),[running,setRunning]=useState(false),[revealed,setRevealed]=useState(false),[log,setLog]=useState([]),[guess,setGuess]=useState(""),[bet,setBet]=useState("ARIMA"),[stake,setStake]=useState(100),[credits,setCredits]=useState(1250),[profile,setProfile]=useState("Riva"),[theme,setTheme]=useState("violet"),[sound,setSound]=useState(true),[volume,setVolume]=useState(.22),[live,setLive]=useState(null),[liveStatus,setLiveStatus]=useState(""),[history,setHistory]=useState(null),[historyStatus,setHistoryStatus]=useState(""),[period,setPeriod]=useState("2y"),[latest,setLatest]=useState(null),[latestStatus,setLatestStatus]=useState("");
 const timer=useRef(null), pending=useRef(null), latestPending=useRef(null), historyPending=useRef(null);
 const assetLabel=labelOf(config.asset), row=data?.forecasts?.[index], maxRounds=data?Math.min(20,data.forecasts.length):20;
 const winners=getWinners(row), busy=loading||running;
 const enough=!!dataset&&dataset.asset===config.asset&&dataset.returns.length>=config.window+config.evaluation_size+config.horizon-1;
 useEffect(()=>{
  const ctrl=new AbortController();setDataset(null);setDatasetError("");historyPending.current?.abort();setHistory(null);setHistoryStatus("");
  const load=mode==="saved"?savedDataset(config.asset,ctrl.signal):request(`/dataset/${config.asset}`,null,ctrl.signal);
  load.then(setDataset).catch(e=>{if(ctrl.signal.aborted)return;if(mode==="live"&&import.meta.env.PROD){setConnectionIssue(e.message);setConfig(c=>findPreset(c)?c:{...c,...presetPatch(presets[0])});setData(null);setMode("saved");}else setDatasetError(e.message);});
  return()=>ctrl.abort();
 },[config.asset,mode]);
 useEffect(()=>()=>{clearTimeout(timer.current);historyPending.current?.abort();pending.current?.abort();latestPending.current?.abort();stopMusic()},[]);
 useEffect(()=>{setSoundEnabled(sound);if(sound&&intro===null)startMusic();else stopMusic();},[sound,intro]);
 const changeConfig=patch=>{if(busy)return;pending.current?.abort();latestPending.current?.abort();setConfig(c=>({...c,...patch}));setData(null);setLatest(null);setLatestStatus("");setIndex(0);setRevealed(false);setError("");};
 const switchMode=nextMode=>{
  if(busy)return;latestPending.current?.abort();setConnectionIssue("");setData(null);setLatest(null);setLatestStatus("");setIndex(0);setRevealed(false);setError("");setDataset(null);
  if(nextMode==="saved")setConfig(c=>findPreset(c)?c:{...c,...presetPatch(presets[0])});
  setMode(nextMode);
 };
 const chooseModel=id=>{if(busy)return;setSelected(id);setBet(scoreKey(id));};
 const chooseBet=key=>{if(busy)return;setBet(key);setSelected(races.find(([k])=>k===key)?.[2]||"arima");};
 const runBacktest=async()=>{
  if(busy||!enough)return;
  pending.current?.abort();const ctrl=new AbortController();pending.current=ctrl;
  setData(null);setIndex(0);setRevealed(false);setLoading(true);setError("");
  try{const result=mode==="saved"?await savedRace(config,ctrl.signal):await request("/race",config,ctrl.signal);if(!ctrl.signal.aborted)setData({...result,execution_source:mode});}
  catch(e){if(!ctrl.signal.aborted)setError(e.message);}
  finally{if(!ctrl.signal.aborted)setLoading(false);}
 };
 const latestForecast=async()=>{latestPending.current?.abort();const ctrl=new AbortController();latestPending.current=ctrl;setLatest(null);setLatestStatus("Fitting models…");try{const result=await request("/latest",config,ctrl.signal);if(!ctrl.signal.aborted){setLatest(result);setLatestStatus("");}}catch(e){if(!ctrl.signal.aborted)setLatestStatus(e.message);}};
 const launch=()=>{
  if(!row||running||revealed)return;
  const amount=Math.max(0,Math.min(credits,Math.trunc(Number(stake)||0)));
  const manual=guess.trim()!==""&&Number.isFinite(Number(guess))?Number(guess):null;
  setRunning(true);requestAnimationFrame(()=>document.querySelector(".race-track")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"}));startSound();hoofbeats();
  const result={asset:config.asset,horizon:config.horizon,round:index+1,date:row.target_date,actual:row.actual,winner:winners.map(([,name])=>name).join(" / "),guess:manual,error:manual===null?null:Math.abs(manual-row.actual),betWon:winners.some(([key])=>key===bet),stake:amount};
  timer.current=setTimeout(()=>{setRunning(false);setRevealed(true);setLog(l=>[result,...l]);setCredits(c=>c+(result.betWon?amount:-amount));winnerFanfare();},window.matchMedia("(prefers-reduced-motion: reduce)").matches?100:2400);
 };
 const next=()=>{if(index+1>=maxRounds)return;setIndex(i=>i+1);setRevealed(false);setGuess("");};
 const reset=()=>{clearTimeout(timer.current);pending.current?.abort();latestPending.current?.abort();setLoading(false);setRunning(false);setData(null);setLatest(null);setLatestStatus("");setError("");setRevealed(false);setIndex(0);setLog([]);setCredits(1250);setPage("play");setIntro("landing");setStep(1);stopMusic();};
 const go=p=>{setPage(p);window.scrollTo({top:0,behavior:"instant"});};
 const begin=()=>{setIntro(null);setPage("play");startSound();};
 const fetchLive=async()=>{setLive(null);setLiveStatus("Loading daily closing snapshot…");try{setLive(await request("/market-stats"));setLiveStatus("");}catch(e){setLiveStatus(e.message);}};
 const fetchHistory=async()=>{historyPending.current?.abort();const ctrl=new AbortController();historyPending.current=ctrl;const asset=config.asset;setHistory(null);setHistoryStatus("Loading OHLC…");try{const result=await request(`/market-history/${asset}?period=${period}`,null,ctrl.signal);if(!ctrl.signal.aborted){setHistory(result);setHistoryStatus("");}}catch(e){if(!ctrl.signal.aborted)setHistoryStatus(e.message);}};
 const settings=<><div className="connection-status" role="status"><b>{mode==="saved"?"Saved historical backtests":"Python API mode"}</b><p>{mode==="saved"?"Real forecasts fitted by Python on the supplied data before deployment. Select a published preset; custom model settings require the connected Python API.":"Models are fitted on request using the Python backend."}</p>{connectionIssue&&<p className="api-error">Live API unavailable: {connectionIssue} Showing genuine saved historical backtests instead.</p>}<div className="action-row">{mode==="live"?<button disabled={busy} onClick={()=>switchMode("saved")}>Use saved historical backtests</button>:CONFIGURED_API||import.meta.env.DEV?<button disabled={busy} onClick={()=>switchMode("live")}>Retry Python API</button>:null}</div></div><Settings saved={mode==="saved"} config={config} onChange={changeConfig} disabled={busy} observations={dataset?.returns.length}/><p className="footnote">{dataset?`${dataset.returns.length} aligned observations · ${dataset.dates[0]} — ${dataset.dates.at(-1)} · ${dataset.source}`:datasetError?`Data unavailable: ${datasetError}`:"Loading supplied source data…"}. Day 5 means the daily return five observations ahead, not a five-day cumulative return.</p>{dataset&&!enough&&<p className="api-error">Not enough history: select a smaller estimation window or test size.</p>}<button className="submit-btn" disabled={busy||!enough} onClick={runBacktest}>{loading?(mode==="saved"?"Loading fitted forecasts…":"Fitting models at each forecast origin…"):data?(mode==="saved"?"Reload real-data backtest":"Re-run Python backtest"):"Run real-data backtest"} ▶</button>{error&&<p className="api-error" role="alert">{error}</p>}{loading&&<p role="status">{mode==="saved"?"Loading the exact saved Python results for these settings.":`Re-estimating OLS, ARIMA and GARCH at ${config.evaluation_size} origins. This can take a minute for higher ARIMA orders. No demo forecasts are substituted.`}</p>}</>;
 if(intro==="landing")return <div className="intro-stage"><LandingPage onPlay={()=>{clickSound();setIntro("setup")}} onTutorial={()=>{setStep(1);setIntro("tutorial")}} onLearn={()=>setIntro("learn")} onSettings={()=>setSound(s=>!s)}/><SoundControls enabled={sound} onToggle={()=>setSound(s=>!s)} volume={volume} onVolume={v=>{setVolume(v);setSoundVolume(v)}}/></div>;
 if(intro==="setup")return <SetupScreen ticker={config.asset} setTicker={asset=>changeConfig({asset})} model={selected} setModel={chooseModel} tickers={STOCKS} models={MODELS} onBack={()=>setIntro("landing")} onTutorial={()=>{setStep(1);setIntro("tutorial")}} onStart={begin}/>;
 if(intro==="learn")return <LearnMore onClose={()=>setIntro("landing")}/>;
 if(intro==="tutorial")return <CoachTutorial step={step} steps={TUTORIAL_STEPS(assetLabel,selected)} onBack={()=>setStep(s=>Math.max(1,s-1))} onNext={()=>step===8?begin():setStep(s=>s+1)} onSkip={begin}/>;
 return <div className="game-shell">
  <header className="topbar"><div className="brand"><img src="/pixel/reference-logo.png" alt=""/><div><h1>THE FORECASTING HORSERACE</h1><span>Econometric models in action</span></div></div><div className="header-status"><b>{assetLabel} · h={config.horizon}</b><span>{credits.toLocaleString()} game credits</span></div></header>
  <div className="app-content">
   <nav className="left-sidebar" aria-label="Main navigation"><span className="sidebar-brand">PIXEL TURF</span>{nav.map(([id,label,icon])=><button key={id} className={page===id?"active":""} aria-current={page===id?"page":undefined} onClick={()=>go(id)}><Icon type={icon}/>{label}</button>)}<button onClick={reset}>↻ Reset game</button></nav>
   <main className="main-content">
    {page==="play"&&<>
     <div className="arena-status"><div><b>RACE PROGRESS</b><span>{Math.min(index+(revealed?1:0),maxRounds)} / {maxRounds} completed</span></div><div className="arena-progress" role="progressbar" aria-label="Race progress" aria-valuemin={0} aria-valuemax={maxRounds} aria-valuenow={Math.min(index+(revealed?1:0),maxRounds)}><i style={{width:`${(index+(revealed?1:0))/maxRounds*100}%`}}/></div><div><b>GAME CREDITS</b><span>{credits.toLocaleString()}</span></div></div>
     <div className="race-scene-layout"><RaceTrack row={row} loading={loading} assetLabel={assetLabel} config={config} bet={bet} onChoose={chooseBet} running={running} revealed={revealed} index={index} total={maxRounds} onNext={next} onResults={()=>go("results")}/><MarketCharts dataset={dataset?.asset===config.asset?dataset:null} assetLabel={assetLabel} through={row?(revealed?row.target_date:row.origin_date):undefined} compact error={datasetError}/></div>
     <div className="arena-grid">
      <section className="game-panel"><h2>Race settings</h2>{settings}</section>
      <ForecastTable row={row} revealed={revealed}/>
     </div>
     <section className="game-panel race-actions"><h2>Race the forecasts</h2>
      <p>{row?"Choose your contender and optionally make your own prediction. The actual recorded return is revealed at the finish.":"Run a backtest first to replay genuine out-of-sample forecasts."}</p>
      <div className="settings-grid">
       <label>Your optional forecast (%)<input type="number" step=".01" value={guess} onChange={e=>setGuess(e.target.value)} disabled={running||revealed}/></label>
       <label>{revealed?"Contender for next race":"Contender"}<select aria-label={revealed?"Contender for next race":"Contender"} value={bet} onChange={e=>chooseBet(e.target.value)} disabled={running||loading}>{races.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
       <label>Game credits to stake<input type="number" min="0" max={credits} step="1" value={Math.min(stake,credits)} onChange={e=>setStake(Math.max(0,Math.min(credits,Number(e.target.value)||0)))} disabled={running||revealed}/></label>
      </div>
      <small>Optional fictional game credits only. Tied winners all qualify; a winning selection gains the stake, a loss deducts it.</small>
      {!revealed?<button className="submit-btn" disabled={!row||running||loading} onClick={launch}>{running?"Horses racing…":"START FOUR-HORSE RACE ▶"}</button>:<div className="actual-box" role="status"><h3>🏆 {winners.map(([,n])=>n).join(" / ")} {winners.length>1?"tie":"wins"}</h3><p>Actual daily return: {f(row.actual)}% · Best absolute error: {f(Math.abs(row.actual-row[winners[0][0]]))} pp</p><p>{log[0]?.error!==null? `Your absolute error: ${f(log[0]?.error)} pp. `:""}{log[0]?.betWon?"Your chosen contender won.":"Your chosen contender did not win."}</p>{index+1<maxRounds?<button className="submit-btn" onClick={next}>Next held-out round →</button>:<button className="submit-btn" onClick={()=>go("results")}>View results →</button>}</div>}
     </section>
          <ScoreTable data={data}/>{data&&<div className="action-row"><button onClick={()=>downloadCSV(data)}>Download all forecast rows (CSV)</button><button onClick={()=>go("results")}>Full statistical results →</button></div>}
     {data&&<section className="game-panel"><h2>Forecast and risk charts</h2><details className="history-replay-details"><summary>Show full historical evaluation (includes held-out outcomes)</summary><ForecastCharts data={data}/></details></section>}
     <section className="game-panel"><h2>Meet the four horses</h2><div className="model-grid">{MODELS.map(m=><article className="model-card" key={m.id}><img src={HORSE_IMAGES[m.id]} alt=""/><h3>{m.name}</h3><p>{m.explain}</p><button onClick={()=>{chooseModel(m.id);go("learn")}}>Model details</button></article>)}</div></section>
    </>}
    {page==="lab"&&<><h1>Forecast Lab</h1><section className="game-panel"><h2>Experiment settings</h2>{settings}<p>ARIMA order is specified before the backtest. The official OLS coefficients are estimated only from the training data; no manual demo weights are substituted.</p><button onClick={()=>go("play")}>Back to race arena →</button></section><ScoreTable data={data}/><section className="game-panel"><h2>Forecast beyond last observation</h2><p>Fit the same models through the latest supplied date. No actual target is known here, so no winner is assigned.{mode==="saved"?" Connect the Python API to fit a new forecast.":""}</p><button disabled={mode==="saved"||busy||!dataset||latestStatus==="Fitting models…"} onClick={latestForecast}>Fit latest forecast</button>{latestStatus&&<p role="status">{latestStatus}</p>}{latest&&<ForecastTable row={{...latest,target_date:`+${config.horizon} trading observation(s), unknown actual`}}/>}</section><EvaluationResults data={data} error={error} loading={loading}/></>}
    {(page==="arena"||page==="learn")&&<><h1>{page==="learn"?"Model Explainers":"Model Arena"}</h1><div className="model-grid">{MODELS.map(m=><article className={`game-panel model-card ${selected===m.id?"selected":""}`} key={m.id}><img src={HORSE_IMAGES[m.id]} alt=""/><h2>{m.name}</h2><p>{m.explain}</p><code>{m.eq}</code><p>{m.game}</p><button onClick={()=>{chooseModel(m.id);go("learn")}}>{selected===m.id?"Focused model":"Focus model"}</button></article>)}</div><section className="game-panel"><h2>Fair comparisons</h2><p>All models predict identical targets using historical information. GARCH is evaluated separately for risk. Ties and negative out-of-sample R² are valid outcomes.</p></section></>}
    {page==="results"&&<><h1>Results / Leaderboard</h1><ScoreTable data={data}/><section className="game-panel"><h2>Played rounds</h2><div className="table-scroll"><table><thead><tr><th>Round</th><th>Asset / h</th><th>Target date</th><th>Actual (%)</th><th>Personal error (pp)</th><th>Winner(s)</th></tr></thead><tbody>{log.map((l,i)=><tr key={i}><td>{l.round}</td><td>{labelOf(l.asset)} / {l.horizon}</td><td>{l.date}</td><td>{f(l.actual)}</td><td>{f(l.error)}</td><td>{l.winner}</td></tr>)}</tbody></table></div>{!log.length&&<p>No played rounds yet.</p>}</section>{data&&<button onClick={()=>downloadCSV(data)}>Download forecast CSV</button>}<EvaluationResults data={data} error={error} loading={loading}/></>}
    {page==="market"&&<><h1>Daily market stats</h1><section className="game-panel"><h2>Supplied historical data</h2><label>Asset <select value={config.asset} disabled={busy} onChange={e=>changeConfig({asset:e.target.value})}>{STOCKS.map(([a,n])=><option key={a} value={a}>{n}</option>)}</select></label></section><MarketCharts dataset={dataset?.asset===config.asset?dataset:null} assetLabel={assetLabel} error={datasetError}/><section className="game-panel"><h2>Optional live-provider daily close snapshot</h2>{mode==="saved"&&<p>Connect the Python API to request current provider data.</p>}<button onClick={fetchLive} disabled={mode==="saved"||liveStatus.startsWith("Loading")}>Fetch latest market closes</button>{liveStatus&&<p role="status">{liveStatus}</p>}{live&&<div className="table-scroll"><table><thead><tr><th>Asset</th><th>Date</th><th>Last close</th><th>Change (%)</th></tr></thead><tbody>{live.items.map(r=><tr key={r.ticker}><td>{r.asset}</td><td>{r.as_of}</td><td>{f(r.last_close,2)}</td><td>{f(r.daily_change_pct,2)}</td></tr>)}</tbody></table></div>}</section><section className="game-panel"><h2>Optional provider OHLC</h2>{mode==="saved"&&<p>Connect the Python API to request OHLC.</p>}<label>Period <select value={period} disabled={historyStatus==="Loading OHLC…"} onChange={e=>{historyPending.current?.abort();setPeriod(e.target.value);setHistory(null);setHistoryStatus("")}}>{["6mo","1y","2y","5y"].map(v=><option key={v}>{v}</option>)}</select></label><button onClick={fetchHistory} disabled={mode==="saved"||historyStatus==="Loading OHLC…"}>Load provider OHLC</button>{historyStatus&&<p role="status">{historyStatus}</p>}{history&&history.ticker===config.asset.toUpperCase()&&<><p>{history.provider} · adjusted OHLC</p><CandlestickChart candles={history.candles}/><h3>Provider daily log returns (%)</h3><LogReturnChart returns={history.log_returns}/></>}</section></>}
    {page==="esg"&&<><h1>ESG Centre</h1><div className="model-grid">{[["Environmental","Energy transition, emissions and policy changes may affect market risk."],["Social","Workforce and supply-chain issues may affect companies and commodities."],["Governance","Transparency and disclosure influence how investors assess uncertainty."]].map(([n,t])=><section className="game-panel" key={n}><h2>{n}</h2><p>{t}</p></section>)}</div><p>Context only; no ESG signal or fabricated live disclosure is included in the models.</p></>}
    {page==="profile"&&<><h1>My Profile</h1><section className="game-panel"><div className="profile-card"><img src="/pixel/reference-coach.png" alt="Player avatar" style={{filter:theme==="gold"?"sepia(1)":theme==="mint"?"hue-rotate(80deg)":"none"}}/><div className="settings-grid"><label>Display name<input value={profile} onChange={e=>setProfile(e.target.value)} maxLength={20}/></label><label>Avatar theme<select value={theme} onChange={e=>setTheme(e.target.value)}>{["violet","gold","mint"].map(t=><option key={t}>{t}</option>)}</select></label></div></div><h3>{profile||"Player"} · {credits} credits</h3><p>Completed rounds: {log.length} · Contender wins: {log.filter(l=>l.betWon).length}</p><SoundControls enabled={sound} onToggle={()=>setSound(s=>!s)} volume={volume} onVolume={v=>{setVolume(v);setSoundVolume(v)}}/><button onClick={reset}>Reset session</button></section></>}
   </main>
  </div>
  <footer>PIXEL TURF · Supplied historical data · Educational use only</footer>
 </div>;
}
createRoot(document.getElementById("root")).render(<App/>);
