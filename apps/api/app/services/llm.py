"""The Llama model shared by resume analysis and interview feedback."""

import logging
from functools import lru_cache
from threading import Lock
from time import monotonic

import torch

from app.config import get_settings

_generation_lock = Lock()
logger = logging.getLogger("uvicorn.error.llm")


class LLMUnavailableError(Exception):
    """Raised when the configured Llama model can't be loaded or run."""

    def __init__(self, message: str, reason: str = "model_unavailable"):
        super().__init__(message)
        self.reason = reason


@lru_cache
def get_llm():
    """Load Llama once per API process instead of once per request."""
    try:
        from transformers import AutoModelForCausalLM, AutoTokenizer

        settings = get_settings()
        started = monotonic()
        logger.info("LLM loading started: model=%s", settings.llm_model_id)
        tokenizer = AutoTokenizer.from_pretrained(
            settings.llm_model_id,
            token=settings.hf_token or None,
        )
        model = AutoModelForCausalLM.from_pretrained(
            settings.llm_model_id,
            token=settings.hf_token or None,
            torch_dtype="auto",
            device_map="auto",
        )
        model.eval()
        logger.info(
            "LLM loading finished in %.1fs; device=%s; dtype=%s",
            monotonic() - started,
            model.device,
            model.dtype,
        )
        return tokenizer, model
    except Exception as exc:
        logger.warning("LLM load failed: exception_type=%s", type(exc).__name__)
        raise LLMUnavailableError(
            "The language model could not be loaded.", "model_load_failed"
        ) from exc


def _generate(messages: list[dict[str, str]], max_new_tokens: int, max_time: float | None) -> str:
    """Run a chat prompt greedily and return only the model's reply."""
    started = monotonic()
    tokenizer, model = get_llm()
    logger.info("LLM ready in %.1fs; device=%s", monotonic() - started, model.device)
    try:
        rendered_prompt = tokenizer.apply_chat_template(
            messages,
            tokenize=False,
            add_generation_prompt=True,
        )
        inputs = tokenizer(rendered_prompt, return_tensors="pt").to(model.device)

        with torch.inference_mode():
            output = model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                max_time=max_time,
                do_sample=False,
                pad_token_id=tokenizer.eos_token_id,
            )
    except Exception as exc:
        logger.warning("LLM inference failed: exception_type=%s", type(exc).__name__)
        raise LLMUnavailableError(
            "The language model could not run.", "model_inference_failed"
        ) from exc

    logger.info("LLM request completed in %.1fs", monotonic() - started)
    generated_tokens = output[0][inputs["input_ids"].shape[1] :]
    return tokenizer.decode(generated_tokens, skip_special_tokens=True).strip()


def generate(
    messages: list[dict[str, str]], max_new_tokens: int, *, max_time: float | None = None
) -> str:
    """Serialize loading and inference. max_time is a cooperative generation limit."""
    if not _generation_lock.acquire(timeout=get_settings().llm_queue_timeout_sec):
        raise LLMUnavailableError("The language model is busy.", "model_busy")
    try:
        return _generate(messages, max_new_tokens, max_time)
    finally:
        _generation_lock.release()


def warmup() -> None:
    try:
        with _generation_lock:
            get_llm()
    except LLMUnavailableError:
        logger.warning("Optional LLM warmup failed; see load diagnostic above")
