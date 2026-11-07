import pytest

from app.services import llm


def test_lock_released_after_error(monkeypatch):
    def fail(*args):
        raise llm.LLMUnavailableError("failed")

    monkeypatch.setattr(llm, "_generate", fail)
    with pytest.raises(llm.LLMUnavailableError):
        llm.generate([], 1)
    monkeypatch.setattr(llm, "_generate", lambda *a: "ok")
    assert llm.generate([], 1) == "ok"


def test_generation_serializes_callers(monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Event

    entered = Event()
    release = Event()
    calls = []

    def generate(*args):
        calls.append(len(calls))
        entered.set()
        assert release.wait(1)
        return "ok"

    monkeypatch.setattr(llm, "_generate", generate)
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(llm.generate, [], 1)
        assert entered.wait(1)
        second = pool.submit(llm.generate, [], 1)
        assert len(calls) == 1
        release.set()
        assert first.result() == second.result() == "ok"
