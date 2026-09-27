FROM python:3.12-slim

WORKDIR /app

# Install the project runtime from the same dependency manifest used by
# local and Render deployments.  ``sentence-transformers`` remains available
# for an explicitly enabled BGE-M3 provider; production defaults to BM25 via
# ISSUEGATE_EMBEDDING=none so the container does not download model weights at
# startup.
COPY pyproject.toml README.md requirements.txt ./
COPY issuegate ./issuegate
COPY portfolio ./portfolio

RUN pip install --no-cache-dir -r requirements.txt

EXPOSE 8000
CMD ["sh", "-c", "uvicorn issuegate.api:app --host 0.0.0.0 --port ${PORT:-8000}"]
