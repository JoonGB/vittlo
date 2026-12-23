# Vittlo Social Extractor (Opcional — Fase 3.2)

Microservicio ligero opcional en **Python + FastAPI + `yt-dlp`** para extraer metadatos, subtítulos, transcripción o pista de audio de Reels de Instagram, TikTok o YouTube Shorts y enviarlos al importador IA de Vittlo.

## Arranque local
```bash
cd services/social-extractor
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

## Arranque con Docker
```bash
cd services/social-extractor
docker build -t vittlo-social-extractor .
docker run -p 8000:8000 vittlo-social-extractor
```

## Variables de entorno opcionales
- `EXTRACTOR_API_TOKEN`: si se define, exige cabecera `Authorization: Bearer <token>`.
- `OPENAI_API_KEY`: permite transcribir audio mediante API Whisper si no hay subtítulos ni `faster-whisper` instalado.
- `OPENAI_TRANSCRIBE_URL` / `OPENAI_TRANSCRIBE_MODEL`: personaliza endpoint/modelo compatible con Whisper (p. ej. Groq).
- `WHISPER_MODEL_SIZE`: tamaño del modelo si instalas `pip install faster-whisper` (por defecto `small`).

> Si no configuras Whisper, el servicio devuelve el audio en base64 (hasta 12 MB) para que **Gemini** en Vittlo lo transcriba y estructure directamente en un solo paso.
