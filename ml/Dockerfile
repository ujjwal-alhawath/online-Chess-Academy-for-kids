FROM python:3.11-slim AS runner

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV ENVIRONMENT=production

RUN addgroup --system --gid 1001 mlgroup && adduser --system --uid 1001 --ingroup mlgroup mluser

COPY ml/requirements.txt ./ml/requirements.txt
RUN pip install --no-cache-dir -r ./ml/requirements.txt

COPY --chown=mluser:mlgroup ml ./ml

USER mluser
EXPOSE 8001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; r = urllib.request.urlopen('http://127.0.0.1:8001/health'); exit(0 if r.status == 200 else 1)"

CMD ["python", "-m", "uvicorn", "ml.service.app:app", "--host", "0.0.0.0", "--port", "8001"]
