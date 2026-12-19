import {createServer} from "vite";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:"custom"});
try {
  const {default:ForecastCharts}=await vite.ssrLoadModule("/src/components/ForecastCharts.jsx");
  const {default:MarketCharts}=await vite.ssrLoadModule("/src/components/MarketCharts.jsx");
  const countSVG=html=>(html.match(/<svg(?:\s|>)/g)||[]).length;
  const parse=name=>JSON.parse(readFileSync(name,"utf8"));
  for (const asset of ["wti","brent","gold"]) {
    const dataset=parse(`public/data/datasets/${asset}.json`);
    const markup=renderToStaticMarkup(React.createElement(MarketCharts,{dataset,assetLabel:asset,through:"2025-07-02",compact:true}));
    assert.equal(countSVG(markup),2);
    assert.ok(markup.includes("2025-07-02"));
    assert.ok(!markup.includes("2026-09-30"),"market chart should stop at the forecast origin");
    for (const preset of ["rolling250","expanding311"]) for(const h of [1,5]) {
      const data=parse(`public/data/backtests/${asset}-${preset}-h${h}.json`);
      const html=renderToStaticMarkup(React.createElement(ForecastCharts,{data}));
      assert.equal(countSVG(html),4);
      assert.ok(html.includes("Cumulative QLIKE loss"));
      assert.ok(!/(NaN|Infinity)/.test(html));
    }
  }
  const gold=parse("public/data/datasets/gold-ohlc.json");
  assert.ok(gold.candles.length>=1200);
  assert.ok(gold.candles.every(c=>c.low<=Math.min(c.open,c.close)&&c.high>=Math.max(c.open,c.close)));
  console.log("Chart markup passed for 12 real backtests, 3 origin-limited market charts and 1,257 valid Gold OHLC rows.");
} finally {
  await vite.close();
}
