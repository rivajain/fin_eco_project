import {createServer} from "vite";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:"custom"});
try {
  const {default:StadiumRace,STADIUM_RUNNERS,finishPositions,RACE_DURATION_MS}=await vite.ssrLoadModule("/src/components/StadiumRace.jsx");
  const files=readdirSync("public/data/backtests").filter(f=>f.endsWith(".json"));
  let count=0,ties=0;
  for (const file of files) {
    const data=JSON.parse(readFileSync("public/data/backtests/"+file,"utf8"));
    for (const row of data.forecasts) {
      const positions=finishPositions(row);
      const errors=STADIUM_RUNNERS.map(([key])=>Math.abs(row.actual-row[key]));
      const expected=STADIUM_RUNNERS.filter((_,i)=>errors[i]-Math.min(...errors)<1e-10).map(([key])=>key);
      const actual=Object.keys(positions).filter(key=>positions[key]===Math.max(...Object.values(positions)));
      assert.deepEqual(actual,expected);
      assert.ok(Object.values(positions).every(p=>Number.isFinite(p)&&p>=39&&p<=91));
      if(expected.length>1)ties++;
      count++;
    }
  }
  const sample=JSON.parse(readFileSync("public/data/backtests/wti-expanding311-h1.json","utf8")).forecasts[0];
  const base={row:sample,assetLabel:"WTI",config:{horizon:1,scheme:"expanding",window:500},index:0,total:20,bet:"ARIMA",onNext(){},onResults(){},onChoose(){}};
  for (const phase of ["ready","running","finished"]) {
    const html=renderToStaticMarkup(React.createElement(StadiumRace,{...base,running:phase==="running",revealed:phase==="finished"}));
    assert.ok(html.includes('data-phase="'+phase+'"'));
    assert.equal((html.match(/class="stadium-art"/g)||[]).length,1,"same stadium artwork during all phases");
    assert.equal((html.match(/class="stadium-sprite"/g)||[]).length,4);
    assert.equal((html.match(/class="pose-b"/g)||[]).length,4);
    assert.ok(!html.includes("lane-road"),"no separate brown lane UI");
    if (phase==="finished") assert.ok(html.includes("Next contender"));
    if (phase==="running") assert.ok(html.includes("THEY&#x27;RE OFF!")||html.includes("THEY'RE OFF!"));
  }
  assert.ok(RACE_DURATION_MS>=2000);
  console.log(`Stadium passed: ${count} genuine forecasts across ${files.length} backtests; ${ties} tied races; same original artwork and four 2-pose sprites across all three race phases.`);
} finally { await vite.close(); }
