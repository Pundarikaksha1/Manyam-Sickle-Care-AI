"""Phase 16: inference-only API, separate from backend/main.py.
From ml/:  .venv/Scripts/python.exe -m uvicorn api.app:app --host 127.0.0.1 --port 8001"""
import logging
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from src.common import DISCLAIMER
from src.predict import MAX_BYTES, InvalidImage, Predictor

log = logging.getLogger("uvicorn.error")
lock = threading.Lock()


@asynccontextmanager
async def lifespan(app):
    app.state.predictor = Predictor()  # loaded once, at startup
    yield


app = FastAPI(title="Manyam Sickle Care AI - RBC morphology (research)", lifespan=lifespan)


def failure(status, message):
    return JSONResponse({"status": "error", "error": message, "disclaimer": DISCLAIMER}, status)


@app.exception_handler(HTTPException)
async def http_error(_, e):
    return failure(e.status_code, str(e.detail))


@app.exception_handler(RequestValidationError)
async def bad_request(_, e):
    return failure(422, "Send one image in the multipart form field 'file'.")


@app.get("/health")
def health(request: Request):
    return {"status": "ok", "model_loaded": True, "model_version": request.app.state.predictor.meta["model_version"]}


@app.get("/model-info")
def model_info(request: Request):
    return {**request.app.state.predictor.meta, "disclaimer": DISCLAIMER}


@app.post("/predict")
async def predict(request: Request, file: UploadFile = File(...)):
    data = await file.read(MAX_BYTES + 1)

    def work():
        with lock:  # one inference at a time keeps memory bounded
            return request.app.state.predictor.predict(data)

    try:
        return await run_in_threadpool(work)
    except InvalidImage as e:
        raise HTTPException(422, str(e)) from None
    except Exception:
        log.exception("prediction failed")
        raise HTTPException(500, "Prediction failed.") from None
