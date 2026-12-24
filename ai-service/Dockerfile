FROM python:3.12.10-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.lock.txt ./

RUN python -m pip install --only-binary=:all: -r requirements.lock.txt \
    && python -m pip check

RUN groupadd --system agrivision \
    && useradd --system --gid agrivision agrivision

COPY --chown=agrivision:agrivision . .

RUN mkdir -p /app/.cache /app/artifacts \
    && chown -R agrivision:agrivision /app

USER agrivision

EXPOSE 8000

CMD ["python", "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000", "--timeout-graceful-shutdown", "65"]

