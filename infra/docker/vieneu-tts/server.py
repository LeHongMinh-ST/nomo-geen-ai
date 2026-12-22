"""OpenAI-compatible TTS endpoint backed by VieNeu-TTS (default: v3 Nano, CPU ONNX)."""

from __future__ import annotations

import hmac
import io
import logging
import os
import threading
import time
from contextlib import asynccontextmanager
from typing import Optional

import numpy as np
import soundfile as sf
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("vieneu.tts")

MODE = os.getenv("VIENEU_MODE", "v3nano")
THREADS = int(os.getenv("VIENEU_THREADS", "4"))
STEPS = int(os.getenv("VIENEU_STEPS", "16"))
DEFAULT_VOICE = os.getenv("VIENEU_DEFAULT_VOICE", "Minh Quân")
API_KEY = os.getenv("VIENEU_API_KEY", "")

_tts = None
_infer_lock = threading.Lock()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _tts
    started = time.perf_counter()
    from vieneu import Vieneu

    kwargs = {"threads": THREADS, "steps": STEPS} if MODE == "v3nano" else {"steps": STEPS}
    _tts = Vieneu(mode=MODE, **kwargs)
    log.info(
        "ready mode=%s threads=%d steps=%d voices=%d in %.1fs",
        MODE,
        THREADS,
        STEPS,
        len(_tts._preset_voices),
        time.perf_counter() - started,
    )
    yield


app = FastAPI(title="VieNeu TTS local", lifespan=lifespan)


def require_api_key(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_KEY:
        return
    expected = f"Bearer {API_KEY}".encode()
    if not hmac.compare_digest((authorization or "").encode(), expected):
        raise HTTPException(status_code=401, detail="invalid api key")


class SpeechRequest(BaseModel):
    model: Optional[str] = None
    input: str = Field(min_length=1, max_length=20_000)
    voice: Optional[str] = None
    speed: Optional[float] = Field(default=None, ge=0.5, le=2.0)
    response_format: Optional[str] = None
    stream_format: Optional[str] = None


@app.get("/health")
def health() -> dict:
    if _tts is None:
        raise HTTPException(status_code=503, detail="model not loaded")
    return {"status": "ok", "mode": MODE, "sample_rate": _tts.sample_rate}


@app.get("/v1/models", dependencies=[Depends(require_api_key)])
def models() -> dict:
    return {
        "object": "list",
        "data": [
            {
                "id": f"vieneu-{MODE}",
                "object": "model",
                "owned_by": "vieneu",
                "sample_rate": _tts.sample_rate if _tts else None,
            }
        ],
    }


@app.get("/v1/voices", dependencies=[Depends(require_api_key)])
def voices() -> dict:
    if _tts is None:
        raise HTTPException(status_code=503, detail="model not loaded")
    presets = _tts._preset_voices
    return {
        "object": "list",
        "data": [
            {
                "id": name,
                "name": name,
                "description": preset.get("description", ""),
                "gender": preset.get("gender", ""),
            }
            for name, preset in presets.items()
        ],
    }


@app.post("/v1/audio/speech", dependencies=[Depends(require_api_key)])
def speech(req: SpeechRequest) -> Response:
    if _tts is None:
        raise HTTPException(status_code=503, detail="model not loaded")
    fmt = (req.response_format or "wav").lower()
    if fmt not in ("wav", "pcm"):
        raise HTTPException(status_code=400, detail="response_format must be wav or pcm")
    voice = (req.voice or DEFAULT_VOICE).strip()
    try:
        _tts.get_preset_voice(voice)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    started = time.perf_counter()
    try:
        with _infer_lock:
            wav = _tts.infer(
                req.input,
                voice=voice,
                speed=req.speed or 1.0,
                apply_watermark=False,
            )
    except Exception as exc:
        log.exception("synthesis failed voice=%s chars=%d", voice, len(req.input))
        raise HTTPException(status_code=500, detail="TTS synthesis failed") from exc

    audio = np.asarray(wav, dtype=np.float32)
    sr = int(_tts.sample_rate)
    elapsed = time.perf_counter() - started
    audio_seconds = len(audio) / sr if sr else 0.0
    rtf = elapsed / audio_seconds if audio_seconds else 0.0
    log.info(
        "synthesized voice=%s chars=%d audio=%.2fs elapsed=%.2fs rtf=%.2f",
        voice,
        len(req.input),
        audio_seconds,
        elapsed,
        rtf,
    )

    if fmt == "pcm":
        return Response(
            content=(np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes(),
            media_type="audio/pcm",
        )

    buf = io.BytesIO()
    sf.write(buf, audio, sr, format="WAV", subtype="PCM_16")
    return Response(content=buf.getvalue(), media_type="audio/wav")
