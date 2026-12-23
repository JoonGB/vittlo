import base64
import os
import re
import tempfile
from pathlib import Path
from typing import Optional

import httpx
import yt_dlp
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, HttpUrl

app = FastAPI(title="Vittlo Social Recipe Extractor", version="0.1.0")

EXTRACTOR_API_TOKEN = os.getenv("EXTRACTOR_API_TOKEN", "").strip()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_TRANSCRIBE_URL = os.getenv(
    "OPENAI_TRANSCRIBE_URL", "https://api.openai.com/v1/audio/transcriptions"
).strip()
OPENAI_TRANSCRIBE_MODEL = os.getenv("OPENAI_TRANSCRIBE_MODEL", "whisper-1").strip()
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "small").strip()
MAX_AUDIO_BYTES = int(os.getenv("MAX_AUDIO_BYTES", str(12 * 1024 * 1024)))


class ExtractRequest(BaseModel):
    url: HttpUrl
    language: Optional[str] = None


class ExtractResponse(BaseModel):
    title: str
    description: str
    transcript: str
    source_url: str
    audio_base64: Optional[str] = None
    audio_mime_type: Optional[str] = None


def verify_token(authorization: Optional[str]) -> None:
    if not EXTRACTOR_API_TOKEN:
        return
    expected = f"Bearer {EXTRACTOR_API_TOKEN}"
    if authorization != expected:
        raise HTTPException(status_code=401, detail="Invalid or missing bearer token")


def clean_subtitle_text(raw: str) -> str:
    lines = []
    seen = set()
    for line in raw.splitlines():
        trimmed = line.strip()
        if not trimmed:
            continue
        if trimmed.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")):
            continue
        if "-->" in trimmed or trimmed.isdigit():
            continue
        no_tags = re.sub(r"<[^>]+>", "", trimmed).strip()
        if no_tags and no_tags not in seen:
            seen.add(no_tags)
            lines.append(no_tags)
    return " ".join(lines)


def read_downloaded_subtitles(temp_dir: Path) -> str:
    for ext in ("*.vtt", "*.srt"):
        for sub_file in sorted(temp_dir.glob(ext)):
            content = sub_file.read_text(encoding="utf-8", errors="ignore")
            cleaned = clean_subtitle_text(content)
            if cleaned:
                return cleaned
    return ""


def find_downloaded_audio(temp_dir: Path) -> Optional[Path]:
    for candidate in sorted(temp_dir.iterdir()):
        if candidate.is_file() and candidate.suffix.lower() in {
            ".m4a",
            ".mp3",
            ".opus",
            ".webm",
            ".ogg",
            ".wav",
            ".mp4",
        }:
            return candidate
    return None


def guess_audio_mime(path: Path) -> str:
    return {
        ".m4a": "audio/mp4",
        ".mp4": "audio/mp4",
        ".mp3": "audio/mpeg",
        ".opus": "audio/ogg",
        ".ogg": "audio/ogg",
        ".webm": "audio/webm",
        ".wav": "audio/wav",
    }.get(path.suffix.lower(), "audio/mp4")


def transcribe_with_faster_whisper(audio_path: Path, language: Optional[str]) -> str:
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return ""

    model = WhisperModel(WHISPER_MODEL_SIZE, device="cpu", compute_type="int8")
    segments, _ = model.transcribe(str(audio_path), language=language or None)
    return " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()


def transcribe_with_whisper_api(audio_path: Path, language: Optional[str]) -> str:
    if not OPENAI_API_KEY:
        return ""

    mime = guess_audio_mime(audio_path)
    data = {"model": OPENAI_TRANSCRIBE_MODEL}
    if language:
        data["language"] = language

    with audio_path.open("rb") as audio_file:
        response = httpx.post(
            OPENAI_TRANSCRIBE_URL,
            headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
            data=data,
            files={"file": (audio_path.name, audio_file, mime)},
            timeout=90.0,
        )
    if response.status_code >= 400:
        return ""
    payload = response.json()
    return str(payload.get("text", "")).strip()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/extract", response_model=ExtractResponse)
def extract(
    req: ExtractRequest,
    authorization: Optional[str] = Header(default=None),
) -> ExtractResponse:
    verify_token(authorization)
    url = str(req.url)

    with tempfile.TemporaryDirectory(prefix="vittlo_social_") as tmp:
        temp_dir = Path(tmp)
        ydl_opts = {
            "format": "bestaudio[ext=m4a]/bestaudio/best",
            "outtmpl": str(temp_dir / "media.%(ext)s"),
            "noplaylist": True,
            "quiet": True,
            "no_warnings": True,
            "writesubtitles": True,
            "writeautomaticsub": True,
            "subtitleslangs": ["es", "en"],
            "subtitlesformat": "vtt/srt/best",
        }

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
        except Exception as exc:
            raise HTTPException(
                status_code=422,
                detail=f"No se pudo extraer el vídeo con yt-dlp: {exc}",
            ) from exc

        if not isinstance(info, dict):
            raise HTTPException(status_code=422, detail="Metadatos de vídeo inválidos.")

        title = str(info.get("title") or "").strip()
        description = str(info.get("description") or "").strip()
        source_url = str(info.get("webpage_url") or url).strip()

        transcript = read_downloaded_subtitles(temp_dir)
        audio_path = find_downloaded_audio(temp_dir)
        audio_base64: Optional[str] = None
        audio_mime_type: Optional[str] = None

        if not transcript and audio_path is not None:
            transcript = transcribe_with_faster_whisper(audio_path, req.language)
            if not transcript:
                transcript = transcribe_with_whisper_api(audio_path, req.language)

            if not transcript and audio_path.stat().st_size <= MAX_AUDIO_BYTES:
                audio_base64 = base64.b64encode(audio_path.read_bytes()).decode("ascii")
                audio_mime_type = guess_audio_mime(audio_path)

        if not any([title, description, transcript, audio_base64]):
            raise HTTPException(
                status_code=422,
                detail="No se obtuvo texto, transcripción ni audio del vídeo.",
            )

        return ExtractResponse(
            title=title,
            description=description,
            transcript=transcript,
            source_url=source_url,
            audio_base64=audio_base64,
            audio_mime_type=audio_mime_type,
        )
