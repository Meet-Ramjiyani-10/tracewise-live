FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/* && useradd -m -u 1000 appuser
WORKDIR /app
COPY requirements.txt .
RUN grep -Ev '^(streamlit|pytest|xgboost)==' requirements.txt > runtime.txt && pip install --no-cache-dir -r runtime.txt && pip install --no-cache-dir --no-deps xgboost==3.4.1
COPY --chown=appuser . .
ENV HOME=/home/appuser NEON_HTTP=python OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
USER appuser
EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:7860/api/health', timeout=4)"
CMD ["python","-m","uvicorn","server:app","--host","0.0.0.0","--port","7860","--limit-concurrency","16","--proxy-headers"]
