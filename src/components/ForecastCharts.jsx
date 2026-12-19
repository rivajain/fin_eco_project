import React from "react";

const colors={actual:"#ffe05b",ols:"#43e79b",arima:"#65c9ff",baseline:"#b9c9dd",hybrid:"#ffad57",olsRisk:"#d9adff"};
const EPS=1e-12;
const fmt=v=>Math.abs(v)>=100?v.toFixed(0):Math.abs(v)>=10?v.toFixed(1):v.toFixed(2);
const loss=(actual,prediction)=>Math.log(Math.max(prediction,EPS))+Math.max(actual,EPS)/Math.max(prediction,EPS);

export function Plot({ title, dates, series, unit, zero=false, note }) {
  const values=series.flatMap(s=>s.values.filter(Number.isFinite));
  if(!dates.length||!values.length)return <p>No recorded observations available.</p>;
  let lo=Math.min(...values,...(zero?[0]:[])),hi=Math.max(...values,...(zero?[0]:[]));
  if(lo===hi){lo-=1;hi+=1;}else{const pad=(hi-lo)*.05;lo-=pad;hi+=pad;}
  const W=600,H=244,L=75,R=16,T=23,B=37;
  const x=i=>L+i/Math.max(1,dates.length-1)*(W-L-R);
  const y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
  const path=values=>{
    let prev=false;
    return values.map((v,i)=>{if(!Number.isFinite(v)){prev=false;return "";}const point=(prev?"L":"M")+x(i).toFixed(2)+","+y(v).toFixed(2);prev=true;return point;}).join(" ");
  };
  const picks=[...new Set([0,Math.floor((dates.length-1)/2),dates.length-1])];
  return <figure className="plot-card">
    <figcaption>{title}</figcaption>
    <div className="chart-legend">{series.map(s=><span key={s.label}><i style={{background:s.color}}/>{s.label}</span>)}</div>
    <svg viewBox={`0 0 ${W} ${H}`} className="evaluation-chart" role="img" aria-label={`${title}, ${unit}, ${dates[0]} to ${dates.at(-1)}`}>
      <text x="8" y="12" fill="#bdd2eb" fontSize="14">{unit}</text>
      {[0,.25,.5,.75,1].map(t=>{const val=hi-(hi-lo)*t;return <g key={t}><line x1={L} x2={W-R} y1={y(val)} y2={y(val)} stroke="#345675" strokeDasharray="3 4"/><text x={L-6} y={y(val)+4} textAnchor="end" fill="#bdd2eb" fontSize="14">{fmt(val)}</text></g>})}
      {zero&&<line x1={L} x2={W-R} y1={y(0)} y2={y(0)} stroke="#b9c9dd" strokeDasharray="5 5"/>}
      {series.map(s=><path key={s.label} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={s.width||1.7} strokeDasharray={s.dash} strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
      {picks.map((i,j)=><text key={i} x={x(i)} y={H-12} textAnchor={j===0?"start":j===picks.length-1?"end":"middle"} fill="#bdd2eb" fontSize="14">{dates[i]}</text>)}
    </svg>
    {note&&<p className="chart-note">{note}</p>}
  </figure>;
}

const cum=values=>{let total=0;return values.map(v=>total+=v);};
export default function ForecastCharts({data}){
  const rows=data?.forecasts||[];
  if(!rows.length)return null;
  const dates=rows.map(r=>r.target_date);
  const actual=rows.map(r=>r.actual),ols=rows.map(r=>r.OLS),arima=rows.map(r=>r.ARIMA);
  const series=(label,color,values,dash)=>({label,color,values,dash});
  const meanDiff=preds=>cum(rows.map((r,i)=>(r.actual-preds[i])**2-(r.actual-r.Naive)**2));
  const historical=rows.map(r=>r.Historical_second_moment);
  const haveRisk=rows.every(r=>Number.isFinite(r.Historical_second_moment)&&Number.isFinite(r.OLS_GARCH_variance)&&Number.isFinite(r.ARIMA_GARCH_variance));
  const rv=rows.map(r=>r.realized_variance_proxy);
  const ov=rows.map(r=>r.OLS_GARCH_variance+r.OLS_GARCH_mean**2);
  const av=rows.map(r=>r.ARIMA_GARCH_variance+r.ARIMA_GARCH_mean**2);
  const qdiff=p=>cum(rows.map((_,i)=>loss(rv[i],p[i])-loss(rv[i],historical[i])));
  return <div className="forecast-plots">
    <Plot title="Forecasts vs actuals · Mean race" dates={dates} unit="pp" zero series={[
      series("Actual return",colors.actual,actual),series("OLS & OLS+GARCH",colors.ols,ols),series("ARIMA & ARIMA+GARCH",colors.arima,arima),series("Zero benchmark",colors.baseline,rows.map(r=>r.Naive),"5 4")
    ]} note="Each GARCH hybrid shares the exact mean forecast of its base model."/>
    <Plot title="Cumulative squared-error loss vs zero" dates={dates} unit="pp²" zero series={[series("OLS & OLS+GARCH",colors.ols,meanDiff(ols)),series("ARIMA & ARIMA+GARCH",colors.arima,meanDiff(arima))]} note="Above zero means worse accumulated mean forecasting loss; below zero means better."/>
    {haveRisk?<><Plot title="Risk forecasts vs squared daily returns" dates={dates} unit="pp²" zero series={[
      series("Squared daily return",colors.actual,rv),series("Historical second moment",colors.baseline,historical,"5 4"),series("OLS+GARCH",colors.olsRisk,ov),series("ARIMA+GARCH",colors.hybrid,av)]} note="Risk forecast = conditional variance + squared mean. All observations are untrimmed."/>
    <Plot title="Cumulative QLIKE loss vs historical benchmark" dates={dates} unit="QLIKE" zero series={[series("OLS+GARCH",colors.olsRisk,qdiff(ov)),series("ARIMA+GARCH",colors.hybrid,qdiff(av))]} note="Below zero means the GARCH model forecasts risk better than history by cumulative QLIKE."/></>:<p className="chart-note">Risk charts need the updated API or the published historical backtests. No substitute estimates are displayed.</p>}
  </div>;
}
