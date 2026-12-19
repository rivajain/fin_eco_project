import React,{useEffect,useState} from "react";
import {CandlestickChart,LogReturnChart} from "./VisualComponents";
import {Plot} from "./ForecastCharts";

export default function MarketCharts({dataset,assetLabel,through,compact=false,error}){
  const [candles,setCandles]=useState(null);
  const [ohlcError,setOHLCError]=useState("");
  useEffect(()=>{
    if(dataset?.asset!=="gold"){setCandles(null);setOHLCError("");return;}
    const ctrl=new AbortController();
    fetch("/data/datasets/gold-ohlc.json",{signal:ctrl.signal}).then(r=>{if(!r.ok)throw Error("Saved gold OHLC is unavailable.");return r.json();}).then(d=>{if(!ctrl.signal.aborted)setCandles(d.candles);}).catch(e=>{if(!ctrl.signal.aborted)setOHLCError(e.message)});
    return ()=>ctrl.abort();
  },[dataset?.asset]);
  if(!dataset)return <section className="game-panel market-panel"><h2>Market charts</h2><p>{error||"Loading supplied historical data…"}</p></section>;
  const end=through?dataset.dates.findLastIndex(d=>d<=through)+1:dataset.dates.length;
  const count=compact?90:250;
  const start=Math.max(0,end-count),dates=dataset.dates.slice(start,end),closes=dataset.closes.slice(start,end);
  const returns=dataset.returns.slice(start,end).map((value,i)=>({value,date:dates[i]}));
  const goldCandles=dataset.asset==="gold"?candles?.filter(c=>c.date<=dates.at(-1)).slice(-(compact?45:120)):null;
  return <section className="game-panel market-panel">
    <h2>{assetLabel} · Market charts</h2>
    <p className="chart-note">{dataset.ticker} · {dates[0]} to {dates.at(-1)} · {dataset.source}{through?" · observations available at the race date":""}</p>
    <div className="market-chart-grid">
      <Plot title="Observed close / spot price" dates={dates} unit="USD" series={[{label:assetLabel,color:"#ffe05b",values:closes}]}/>
      <figure className="plot-card"><figcaption>Observed daily log returns (%)</figcaption><LogReturnChart returns={returns} label={`${assetLabel} observed returns`}/><p className="chart-note">Green = positive, red = negative · {dates[0]} – {dates.at(-1)}</p></figure>
      {goldCandles?.length>0&&<figure className="plot-card"><figcaption>Gold · Recorded daily OHLC</figcaption><CandlestickChart candles={goldCandles} label="Recorded gold futures candlesticks"/><p className="chart-note">Bundled Yahoo Finance GC=F snapshot · {goldCandles[0].date} – {goldCandles.at(-1).date}</p></figure>}
    </div>
    {dataset.asset==="gold"?(ohlcError&&<p className="chart-note">{ohlcError}</p>):<p className="chart-note">FRED provides daily spot prices, not open/high/low/close. Actual futures OHLC is available via the optional provider in Daily Market Stats when the Python API is connected.</p>}
  </section>;
}
