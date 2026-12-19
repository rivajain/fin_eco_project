"""Reproduce the exact same scores and forecast rows as the race API."""
from __future__ import annotations
import argparse
import json
from pathlib import Path
import pandas as pd
from dataset import load_dataset
from evaluation import rolling_evaluation

ASSETS = ("brent", "wti", "gold")
OUT = Path(__file__).parent / "models" / "outputs"

def reproduce_asset(asset, scheme, evaluation_size=250, horizon=1, window=250, order=(1,0,0)):
    data = load_dataset(asset)
    result = rolling_evaluation(data["returns"], data["exog"], window, evaluation_size,
                                horizon, scheme, order, dates=data["dates"])
    return {**result, "asset":asset, "ticker":data["ticker"], "source":data["source"],
            "features":data["features"]}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--asset", choices=(*ASSETS,"all"), default="all")
    parser.add_argument("--scheme",choices=("rolling","expanding","both"),default="rolling")
    parser.add_argument("--evaluation-size",type=int,default=250)
    parser.add_argument("--window",type=int,default=250)
    parser.add_argument("--horizon",type=int,choices=(1,5),default=1)
    parser.add_argument("--p",type=int,choices=range(4),default=1)
    parser.add_argument("--q",type=int,choices=range(4),default=0)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    results={}
    for asset in ASSETS if args.asset=="all" else (args.asset,):
        for scheme in ("rolling","expanding") if args.scheme=="both" else (args.scheme,):
            print(f"Fitting {asset} / {scheme}...",flush=True)
            result=reproduce_asset(asset,scheme,args.evaluation_size,args.horizon,args.window,(args.p,0,args.q))
            results[f"{asset}_{scheme}"]=result
            folder=args.output.parent if args.output else OUT
            folder.mkdir(parents=True,exist_ok=True)
            pd.DataFrame(result["forecasts"]).drop(columns=["converged"]).to_csv(
                folder/f"race_{asset}_{scheme}_h{args.horizon}_p{args.p}_q{args.q}.csv",index=False)
            for name,m in result["mean_race"].items():
                print(f"{name:20} RMSE={m['RMSE']:.6f} MSE={m['MSE']:.6f} R²={m['R2']}",flush=True)
            print("Convergence warnings:",result["fit_warnings"])
    output=args.output or OUT/f"race_{args.asset}_{args.scheme}_h{args.horizon}.json"
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(results,indent=2,allow_nan=False))
    print("Saved",output)
if __name__=="__main__":
    main()
