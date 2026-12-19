"""Re-score previously fitted, unchanged forecasts using the current variance evaluator."""
import json
from pathlib import Path
from dataset import load_dataset
from evaluation import volatility_scores

OUT = Path(__file__).resolve().parents[1] / "public" / "data" / "backtests"

if __name__ == "__main__":
    for path in sorted(OUT.glob("*.json")):
        result = json.loads(path.read_text())
        d = result["design"]
        vol, dm = volatility_scores(result["forecasts"], load_dataset(result["asset"])["returns"],
                                    d["window"], d["scheme"], d["horizon"])
        result.update(volatility_race=vol, volatility_dm=dm)
        path.write_text(json.dumps(result, allow_nan=False, separators=(",",":")))
        print(path.name)
