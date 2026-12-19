import React from "react";
import stadium from "../assets/stadium/track.png";
import ols from "../assets/stadium/ols.png";
import olsStride from "../assets/stadium/ols-stride.png";
import arima from "../assets/stadium/arima.png";
import arimaStride from "../assets/stadium/arima-stride.png";
import hybrid from "../assets/stadium/garch.png";
import hybridStride from "../assets/stadium/garch-stride.png";
import olsGarch from "../assets/stadium/you.png";
import olsGarchStride from "../assets/stadium/you-stride.png";

export const STADIUM_RUNNERS = [
  ["OLS", "OLS", "ols", ols, olsStride],
  ["ARIMA", "ARIMA", "arima", arima, arimaStride],
  ["ARIMA_GARCH_mean", "ARIMA + GARCH", "hybrid", hybrid, hybridStride],
  ["OLS_GARCH_mean", "OLS + GARCH", "ols_garch", olsGarch, olsGarchStride]
];
export const RACE_DURATION_MS = 2800;
const EPS = 1e-10;
const START = 9;
const FINISH = 91;
const LAST = 39;

// All competitive positions derive solely from the absolute forecasting errors.
export function finishPositions(row) {
  if (!row) return Object.fromEntries(STADIUM_RUNNERS.map(([key])=>[key,START]));
  const errors = STADIUM_RUNNERS.map(([key])=>Math.abs(row.actual-row[key]));
  const least = Math.min(...errors), greatest = Math.max(...errors);
  return Object.fromEntries(STADIUM_RUNNERS.map(([key], i)=>[key,
    errors[i]-least < EPS ? FINISH : greatest-least < EPS ? FINISH :
      Math.max(LAST,Math.min(FINISH,FINISH-(FINISH-LAST)*(errors[i]-least)/(greatest-least)))
  ]));
}
const fmt = v => Number.isFinite(v) ? v.toFixed(4) : "—";

export default function StadiumRace({row,loading,running,revealed,index,total,onNext,onResults,assetLabel,config,bet,onChoose}) {
  const active = running || revealed;
  const positions = finishPositions(row);
  const winKeys = revealed ? STADIUM_RUNNERS.filter(([key])=>positions[key]===FINISH).map(([key])=>key) : [];
  const winnerNames = STADIUM_RUNNERS.filter(([key])=>winKeys.includes(key)).map(([,label])=>label);
  const phase = running ? "running" : revealed ? "finished" : "ready";
  return <section className={`race-track stadium-race stadium-${phase}`} aria-label="Outdoor pixel-art race arena">
    <div className="stadium-scene" data-phase={phase}>
      <img className="stadium-art" src={stadium} alt="" draggable="false" fetchPriority="high"/>
      <div className="stadium-info">
        <b>ROUND {Math.min(index+1,total)} · CURRENT RACE</b>
        <span>{assetLabel} · {config.horizon===1?"Next Day Return":"Day 5 Return"}</span>
        <small>{config.scheme} window · {config.window} observations</small>
      </div>
      {(running||loading)&&<div className="stadium-status" role="status">{loading?"FITTING REAL FORECASTS…":"THEY'RE OFF!"}</div>}
      {STADIUM_RUNNERS.map(([key,label,id,sprite,stride],i)=><div
        key={key}
        className={`stadium-horse ${id} ${bet===key?"chosen":""} ${winKeys.includes(key)?"winner":""}`}
        style={{"--parade-x":`${[14,38,62,85][i]}%`,"--parade-y":`${[79,75,71,67][i]}%`,"--race-y":`${[83,73,63,53][i]}%`,"--finish-x":`${positions[key]}%`,"--race-duration":`${RACE_DURATION_MS}ms`}}
        data-model={key}
        data-finish-position={active ? positions[key] : undefined}
        aria-label={`${label}${revealed&&winKeys.includes(key)?" · tied or outright winner":""}`}
      >
        <span className="stadium-name">{label}</span>
        <div className="stadium-sprite"><img className="pose-a" src={sprite} alt="" draggable="false"/><img className="pose-b" src={stride} alt="" draggable="false"/></div>
        {running&&<i className="stadium-dust" aria-hidden="true"/>}
      </div>)}
      {!active&&!loading&&<div className="stadium-hint">{row?"Choose your contender, then start the race.":"Run the real-data backtest below to prepare your horses."}</div>}
    </div>
    {revealed&&row&&<div className="track-result stadium-result" role="status">
      <div><b>🏆 {winnerNames.join(" / ")} {winnerNames.length>1?"tie":"wins"}</b><span>Actual: {fmt(row.actual)}% · Best error: {fmt(Math.min(...STADIUM_RUNNERS.map(([key])=>Math.abs(row.actual-row[key]))))} pp</span></div>
      <div className="track-next">{index+1<total&&<label>Next contender<select aria-label="Next contender" value={bet} onChange={e=>onChoose(e.target.value)}>{STADIUM_RUNNERS.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>}<button onClick={index+1<total?onNext:onResults}>{index+1<total?"Next round →":"Results →"}</button></div>
    </div>}
  </section>;
}
