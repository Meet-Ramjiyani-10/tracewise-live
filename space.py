"""Hugging Face Space entrypoint. Mounts Gradio quick screening at /quick while keeping full FastAPI app & middleware intact."""
import os
from pathlib import Path
import gradio as gr
import numpy as np
from fastapi import HTTPException
from server import Import, app, investigate

os.environ.setdefault("NEON_HTTP", "python")
HERE = Path(__file__).resolve().parent


def nearest(rows):
    """Standardized Euclidean nearest peer (runs cleanly on CPU in <1 ms without reserving a GPU)."""
    x = np.asarray(rows, dtype=np.float32)
    std = np.maximum(x.std(axis=0), 1e-6)
    z = (x - x.mean(axis=0)) / std
    top = z[:50]
    diff = top[:, None, :] - z[None, :, :]
    dist = np.linalg.norm(diff, axis=2)
    for i in range(len(top)):
        dist[i, i] = np.inf
    return dist.argmin(axis=1).tolist()


def quick(csv_text):
    try:
        result = investigate(Import(csv=csv_text))
    except (HTTPException, ValueError) as error:
        raise gr.Error("Check the required CSV columns and values.") from error
    accounts = sorted(result["accounts"].values(), key=lambda a: -a["score"])
    peers = nearest([list(a["f"].values()) for a in accounts])
    return [
        [accounts[j]["id"], a["id"], round(a["score"], 2), ", ".join(a["tags"]), "Review" if a["alert"] else "Below cutoff"]
        for a, j in zip(accounts[:50], peers)
    ]


default_csv = (HERE / "samples/challenge.csv").read_text(encoding="utf-8") if (HERE / "samples/challenge.csv").is_file() else ""
with gr.Blocks() as quick_view:
    gr.Markdown("# Tracewise · Quick screening\nPaste synthetic INR transfers. Scores indicate review priority only. [Open full investigation desk](/)")
    csv_box = gr.Textbox(label="CSV", lines=9, value=default_csv)
    button = gr.Button("Score and compare accounts")
    gr.Markdown("Nearest peer uses standardized feature distance. Similar behaviour alone does not indicate coordination.")
    grid = gr.Dataframe(headers=["Nearest peer", "Account", "Score", "Signals", "Status"], interactive=False)
    button.click(quick, csv_box, grid)

# Mount Gradio under /quick so FastAPI security headers, body limits, rate limits, and /desk routes stay intact.
app = gr.mount_gradio_app(app, quick_view, path="/quick")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", 7860)), proxy_headers=True)
