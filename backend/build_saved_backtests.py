"""Generate genuine offline historical replay files from the same model implementation as /race."""
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from dataset import load_dataset
from reproduce import reproduce_asset

OUT = Path(__file__).resolve().parents[1] / "public" / "data"
ASSETS = ("brent", "wti", "gold")
PRESETS = [
    dict(id="rolling250", window=250, evaluation_size=250, scheme="rolling", arima_order=[1, 0, 0]),
    dict(id="expanding311", window=500, evaluation_size=311, scheme="expanding", arima_order=[0, 0, 0]),
]

def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, allow_nan=False, separators=(",", ":")))

def build(job):
    asset, h, preset = job
    result = reproduce_asset(asset, preset["scheme"], preset["evaluation_size"], h,
                             preset["window"], tuple(preset["arima_order"]))
    write(OUT / "backtests" / f'{asset}-{preset["id"]}-h{h}.json', result)
    print(asset, h, preset["id"], "OK", flush=True)

if __name__ == "__main__":
    for asset in ASSETS:
        write(OUT / "datasets" / f"{asset}.json", load_dataset(asset))
    jobs = [(asset, h, preset) for preset in PRESETS for h in (1, 5) for asset in ASSETS]
    with ProcessPoolExecutor(max_workers=3) as pool:
        list(pool.map(build, jobs))
    write(OUT / "presets.json", PRESETS)
