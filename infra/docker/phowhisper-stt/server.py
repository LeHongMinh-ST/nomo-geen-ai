"""OpenAI-compatible Vietnamese ASR endpoint backed by PhoWhisper-medium (CPU)."""

from __future__ import annotations

import hmac
import io
import logging
import os
import re
import threading
import time
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import soundfile as sf
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import PlainTextResponse
from faster_whisper import WhisperModel
from faster_whisper.audio import pad_or_trim
from faster_whisper.tokenizer import Tokenizer

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("phowhisper.stt")

MODEL_ID = os.getenv("PHO_WHISPER_MODEL", "qbsmlabs/PhoWhisper-medium")
DEFAULT_LANGUAGE = os.getenv("PHO_WHISPER_LANGUAGE", "vi")
THREADS = max(1, int(os.getenv("PHO_WHISPER_THREADS", "4")))
BEAM_SIZE = max(1, int(os.getenv("PHO_WHISPER_BEAM_SIZE", "1")))
COMPUTE_TYPE = os.getenv("PHO_WHISPER_COMPUTE_TYPE", "int8")
API_KEY = os.getenv("PHO_WHISPER_API_KEY", "")
MAX_AUDIO_BYTES = int(os.getenv("PHO_WHISPER_MAX_AUDIO_BYTES", str(8 * 1024 * 1024)))
MAX_AUDIO_SECONDS = float(os.getenv("PHO_WHISPER_MAX_AUDIO_SECONDS", "120"))
TARGET_SAMPLE_RATE = 16_000
# Whisper pads every clip to 30 s, so a two-second sentence costs as much as a
# long one. Short clips get a 15 s window instead (about 2.5x faster). Tighter
# windows make the model repeat itself.
SHORT_WINDOW_SECONDS = 15
SHORT_CLIP_SECONDS = 10
FRAMES_PER_SECOND = 100
REPEATED_PHRASE = re.compile(r"\b(\w+(?: \w+){3,})\W+\1\b")

model: Optional[WhisperModel] = None
_infer_lock = threading.Lock()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global model
    started = time.perf_counter()
    model = WhisperModel(
        MODEL_ID,
        device="cpu",
        compute_type=COMPUTE_TYPE,
        cpu_threads=THREADS,
        download_root=os.getenv("HF_HOME", "/models/huggingface"),
    )
    log.info(
        "ready model=%s language=%s threads=%d compute=%s beam=%d in %.1fs",
        MODEL_ID,
        DEFAULT_LANGUAGE,
        THREADS,
        COMPUTE_TYPE,
        BEAM_SIZE,
        time.perf_counter() - started,
    )
    try:
        yield
    finally:
        model = None


app = FastAPI(title="PhoWhisper-medium local STT", lifespan=lifespan)


def require_api_key(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_KEY:
        return
    expected = f"Bearer {API_KEY}".encode()
    if not hmac.compare_digest((authorization or "").encode(), expected):
        raise HTTPException(status_code=401, detail="invalid api key")


@app.get("/health")
def health() -> dict:
    if model is None:
        raise HTTPException(status_code=503, detail="model not loaded")
    return {
        "status": "ok",
        "model": MODEL_ID,
        "language": DEFAULT_LANGUAGE,
        "sample_rate": TARGET_SAMPLE_RATE,
    }


@app.get("/v1/models", dependencies=[Depends(require_api_key)])
def models() -> dict:
    return {
        "object": "list",
        "data": [
            {
                "id": MODEL_ID,
                "object": "model",
                "owned_by": "vinai",
            }
        ],
    }


def decode_audio(data: bytes) -> np.ndarray:
    try:
        audio, sample_rate = sf.read(
            io.BytesIO(data),
            dtype="float32",
            always_2d=True,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail="unsupported or corrupt audio file",
        ) from exc
    if audio.size == 0:
        raise HTTPException(status_code=400, detail="empty audio file")
    mono = audio.mean(axis=1).astype(np.float32, copy=False)
    duration = len(mono) / sample_rate
    if duration > MAX_AUDIO_SECONDS:
        raise HTTPException(
            status_code=413,
            detail=f"audio too long (max {MAX_AUDIO_SECONDS:.0f}s)",
        )
    if sample_rate != TARGET_SAMPLE_RATE:
        target_len = max(1, int(round(len(mono) * TARGET_SAMPLE_RATE / sample_rate)))
        mono = np.interp(
            np.linspace(0, len(mono) - 1, target_len),
            np.arange(len(mono)),
            mono,
        ).astype(np.float32)
    return mono


def transcribe_short(audio: np.ndarray, language: str) -> Optional[str]:
    """Decode with the short window; None when the result cannot be trusted."""
    duration = len(audio) / TARGET_SAMPLE_RATE
    if duration > SHORT_CLIP_SECONDS:
        return None
    tokenizer = Tokenizer(
        model.hf_tokenizer, True, task="transcribe", language=language
    )
    prompt = model.get_prompt(tokenizer, [], without_timestamps=True)
    features = pad_or_trim(
        model.feature_extractor(audio), SHORT_WINDOW_SECONDS * FRAMES_PER_SECOND
    )
    # More than anyone can say in that time: past it the model is looping.
    max_tokens = int(15 + duration * 12)
    tokens = (
        model.model.generate(
            model.encode(features),
            [prompt],
            beam_size=BEAM_SIZE,
            # CTranslate2 only lets Whisper write half of max_length.
            max_length=2 * max_tokens,
            suppress_tokens=[-1],
        )[0]
        .sequences_ids[0]
    )
    text = tokenizer.decode(tokens).strip()
    if len(tokens) >= max_tokens or REPEATED_PHRASE.search(text.lower()):
        log.warning("short window looped duration=%.2fs, using 30s", duration)
        return None
    return text


def transcribe_full(audio: np.ndarray, language: str) -> str:
    segments, _info = model.transcribe(
        audio,
        language=language,
        task="transcribe",
        beam_size=BEAM_SIZE,
        vad_filter=False,
        condition_on_previous_text=False,
        # PhoWhisper is not trained on timestamps; asking for them makes it
        # loop or invent words after the sentence (up to 89 s on medium).
        without_timestamps=True,
    )
    return "".join(segment.text for segment in segments).strip()


@app.post("/v1/audio/transcriptions", response_model=None)
async def transcriptions(
    file: UploadFile = File(...),
    model_name: Optional[str] = Form(default=None, alias="model"),
    language: Optional[str] = Form(default=None),
    prompt: Optional[str] = Form(default=None),
    response_format: Optional[str] = Form(default="json"),
    _auth: None = Depends(require_api_key),
):
    del model_name, prompt  # Model is fixed by the container; prompt is unused.
    if model is None:
        raise HTTPException(status_code=503, detail="model not loaded")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty audio file")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="audio file too large")

    audio = decode_audio(data)
    lang = (language or DEFAULT_LANGUAGE).strip() or DEFAULT_LANGUAGE
    started = time.perf_counter()
    try:
        with _infer_lock:
            text = transcribe_short(audio, lang)
            if text is None:
                text = transcribe_full(audio, lang)
    except Exception as exc:
        log.exception(
            "transcription failed bytes=%d duration=%.2fs",
            len(data),
            len(audio) / TARGET_SAMPLE_RATE,
        )
        raise HTTPException(status_code=500, detail="transcription failed") from exc

    elapsed = time.perf_counter() - started
    log.info(
        "transcribed model=%s language=%s bytes=%d duration=%.2fs chars=%d elapsed=%.2fs",
        MODEL_ID,
        lang,
        len(data),
        len(audio) / TARGET_SAMPLE_RATE,
        len(text),
        elapsed,
    )
    if (response_format or "json").strip().lower() == "text":
        return PlainTextResponse(text)
    return {
        "text": text,
        "model": MODEL_ID,
        "language": lang,
    }
