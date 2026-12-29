"""Free Gradio Space entrypoint. Full investigator desk at /."""
import os
os.environ["NEON_HTTP"]="python"
import gradio as gr

from server import app, Import, investigate
from fastapi import HTTPException

import spaces
import torch

@spaces.GPU(duration=15)
def nearest(rows):
    # Top 50 vs all accounts. Exclude self, including identical-vector ties.
    x=torch.tensor(rows,device="cuda",dtype=torch.float32)
    z=(x-x.mean(0))/x.std(0,unbiased=False).clamp_min(1e-6)
    distances=torch.cdist(z[:50],z)
    distances.fill_diagonal_(float("inf"))
    return distances.argmin(1).tolist()

def quick(csv):
    try:
        result=investigate(Import(csv=csv))
    except (HTTPException,ValueError) as error:
        raise gr.Error("Check the required CSV columns and values.") from error
    accounts=sorted(result['accounts'].values(),key=lambda a:-a['score'])
    peers=nearest([list(a['f'].values()) for a in accounts])
    return [[accounts[j]['id'],a['id'],round(a['score'],2),', '.join(a['tags']), 'Review' if a['alert'] else 'Below cutoff'] for a,j in zip(accounts[:50],peers)]

with gr.Blocks() as quick_view:
    gr.Markdown("# Tracewise · Quick screening\nPaste synthetic INR transfers. Scores indicate review priority only. [Open investigation desk](/desk)")
    csv=gr.Textbox(label="CSV",lines=9,value=open("challenge.csv").read())
    button=gr.Button("Score and compare accounts")
    gr.Markdown("Nearest peer uses standardized feature distance. Similar behaviour alone does not indicate coordination.")
    grid=gr.Dataframe(headers=["Nearest peer","Account","Score","Signals","Status"],interactive=False)
    button.click(quick,csv,grid)
# Use Gradio's managed server so the hosting proxy can select its port.
# FastAPI routes precede the default Gradio landing page.
if __name__ == "__main__":
    from fastapi.routing import APIRoute
    routes = [route for route in app.routes if isinstance(route, APIRoute)]
    routes = [r for r in routes if r.path != "/"]
    from server import desk
    from fastapi.responses import HTMLResponse
    routes.append(APIRoute("/desk",desk,methods=["GET"],response_class=HTMLResponse))
    from records import router
    for r in router.routes:
        if r not in routes and not any(v.path == r.path and v.methods == r.methods for v in routes):
            routes.append(r)
    quick_view.launch(ssr_mode=False,app_kwargs={"routes": routes})