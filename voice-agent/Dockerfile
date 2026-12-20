# Studio voice agent (optional). Started with: docker compose --profile voice up
FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
RUN useradd --uid 1000 --create-home agent
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
USER agent
EXPOSE 7860
# The web app created the shared secret in the volume both containers use.
CMD ["sh", "-c", "VOICE_AGENT_SHARED_SECRET=\"$(cat /data/VOICE_AGENT_SHARED_SECRET)\" exec python server.py"]
