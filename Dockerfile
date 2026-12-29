FROM node:22-bookworm-slim AS js
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --omit=dev
FROM python:3.13-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 && rm -rf /var/lib/apt/lists/* && useradd -m -u 1000 appuser
COPY --from=js /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=js /app/node_modules /app/node_modules
COPY requirements.txt .
RUN grep -Ev '^(streamlit|pytest|xgboost)==' requirements.txt > runtime.txt && pip install --no-cache-dir -r runtime.txt && pip install --no-cache-dir --no-deps xgboost==3.4.1
COPY --chown=appuser . .
ENV HOME=/home/appuser NEON_HTTP=1 OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
USER appuser
EXPOSE 7860
CMD ["python","-m","uvicorn","server:app","--host","0.0.0.0","--port","7860","--limit-concurrency","16"]
