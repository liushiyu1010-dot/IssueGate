FROM python:3.12-slim

WORKDIR /app

# Install the project runtime from the same dependency manifest used by
# local and Render deployments. sentence-transformers provides the local
# BGE-M3 provider; model weights are downloaded on first startup into the
# mounted runtime data volume and reused on later restarts.
COPY pyproject.toml README.md requirements.txt ./
COPY issuegate ./issuegate
COPY portfolio ./portfolio

RUN pip install --no-cache-dir -r requirements.txt

EXPOSE 8000
CMD ["sh", "-c", "uvicorn issuegate.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
