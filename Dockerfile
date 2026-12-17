FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1
ENV HOST=0.0.0.0
ENV PORT=8765

COPY server.py ./
COPY game ./game
COPY web ./web

EXPOSE 8765

CMD ["sh", "-c", "python3 server.py --host 0.0.0.0 --port ${PORT:-8765}"]
