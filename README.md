# HireVue AI (placeholder name)

An AI-powered web platform for practicing behavioral interviews. Users answer interview questions by audio (and optionally video) and get private, personalized coaching on **what** they said (STAR structure, clarity, better-fitting experiences from their resume) and **how** they said it (filler words, pace, pauses, eye contact).

See the full [project proposal](docs/project-proposal.pdf).

**Team:** Nimish Goel (ng449) · Rahul Basak (rab547) · Brandon Vazquez Munoz (bv99)

## Tech stack

| Area              | Tools                                                      |
| ----------------- | ---------------------------------------------------------- |
| Frontend          | Next.js (React, TypeScript), Tailwind CSS                  |
| Backend API       | FastAPI (Python)                                           |
| Auth / DB / Files | Supabase                                                   |
| Speech-to-text    | OpenAI Whisper                                             |
| Response feedback | Llama (Hugging Face)                                       |
| Delivery analysis | Librosa / PyDub (pauses, pace), MediaPipe Face Mesh (gaze) |
| Media processing  | FFmpeg, browser MediaRecorder / WebRTC                     |

## Repository layout

```
.
├── apps/
│   ├── web/          # Next.js frontend (Yarn workspace @ai-interviewer/web)
│   └── api/          # FastAPI backend (Yarn workspace @ai-interviewer/api, wraps Python tooling)
│       ├── app/      # main.py, config.py, routers/
│       └── tests/
├── docs/             # Proposal and other project docs
└── .github/workflows # CI: lint, typecheck, build, and test on every push/PR
```

This is a Yarn (v1) workspaces monorepo. The API is a Python project, but it also has a small `package.json`, so everything can be run from the repo root with `yarn`.

## Prerequisites

- **Node.js 22** (`nvm use` picks it up from `.nvmrc`; Node 20.19 or newer is the minimum)
- **Yarn 1.22** (`npm install -g yarn`)
- **Python 3.11+** (the Whisper/PyTorch install is roughly 1 GB)
- **FFmpeg** (`brew install ffmpeg`), which the API uses to decode browser recordings for Whisper. If the `ffmpeg` on your PATH is the wrong one, set `FFMPEG_PATH` in `apps/api/.env`.

> **Apple Silicon note:** make sure your Python is a native arm64 build (for example `brew install python@3.12` from `/opt/homebrew`). An Intel/Rosetta build fails with `bad CPU type in executable`.

## Getting started

```bash
git clone <repo-url> ai-interviewer
cd ai-interviewer
nvm use

# Install JS deps and create the Python venv at apps/api/.venv
yarn setup
# To use a specific Python interpreter:
PYTHON=python3.12 yarn workspace @ai-interviewer/api setup

# Environment variables
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
# ...then fill in Supabase / Hugging Face keys (ask a teammate)

# Run frontend + backend together
yarn dev
```

- Web: http://localhost:3000
- API: http://localhost:8000 (interactive docs at http://localhost:8000/docs, health check at `/health`)
- Practice interview: http://localhost:3000/interview

## Features so far

**Interview flow** (`/start` → `/interview` → `/interview/complete`): the user picks an interview type, which unlocks its behavioral questions (`apps/web/src/lib/questions.ts`: each type's own questions, then ones shared by every type). In the interview, the AI interviewer introduces itself and asks the question, with a typing indicator between messages; recording unlocks once the question is asked. After each main answer is transcribed, a STAR-aware follow-up is asked. After answering it, users can choose the next bank question, an optional second follow-up, or Complete interview. Only completion opens the results page and requests feedback. The completion page shows eye contact stats (or "Camera was not used") and STAR feedback from `POST /feedback`. The transcript and gaze track are handed to that page through `sessionStorage`, so gaze data stays in the browser.

- `POST /feedback` runs the same Llama model as resume analysis. It looks at the Situation, Task, Action, and Result, lists strengths and things to improve (no score), and can suggest a better-fitting experience from the user's newest resume profile. The API reads that profile from Supabase using the user's own token, so RLS still applies.

**Voice transcription** (`/interview`): the user records an answer in the browser (MediaRecorder; webm/opus, or mp4 on Safari) and the frontend uploads it to `POST /transcribe`. The API decodes it to 16 kHz mono with FFmpeg and transcribes it with Whisper, then the transcript appears in the interviewer panel. The camera can be toggled on and off, and the AI interviewer tile is a placeholder for now.

- The Whisper model size is set by `WHISPER_MODEL` (`tiny` / `base` / `small` / `medium` / `large`). The first request downloads the model (about 140 MB for `base`) to `~/.cache/whisper`, so it's slow; later requests are much faster.
- Recordings stop automatically after 5 minutes, and uploads are capped at `MAX_UPLOAD_MB`.
- Browsers only allow camera and mic access on `localhost` or HTTPS.

**Eye contact tracking** (in progress): runs entirely in the browser with MediaPipe Face Landmarker, so video never leaves the user's device. Only the gaze numbers are kept.

- `yarn dev` and `yarn build` first run `setup:gaze`, which copies the MediaPipe WASM files out of `node_modules` and downloads the model (about 3.7 MB, checked against a SHA-256 hash) into `apps/web/public/mediapipe/`. That folder is gitignored. The first run needs internet access.
- In development, a **Gaze debug** button appears next to the record button. It overlays face landmarks on your camera preview and shows live head angles and iris offsets. Its capture buttons record a few seconds of labelled samples ("camera", "screen", "away") and show the mean ± SD for each label, which we're using to choose the default thresholds. The button is hidden in production builds.

## Scripts (run from repo root)

| Command          | What it does                                             |
| ---------------- | -------------------------------------------------------- |
| `yarn setup`     | Install JS dependencies and create the Python venv       |
| `yarn dev`       | Run web and API together (`dev:web` / `dev:api` for one) |
| `yarn build`     | Production build of the web app                          |
| `yarn lint`      | ESLint (web) + Ruff (api)                                |
| `yarn typecheck` | TypeScript type check                                    |
| `yarn test`      | Web tests (Vitest) + backend tests (pytest)              |
| `yarn format`    | Auto-format with Prettier (web) and Ruff (api)           |

To add dependencies:

- **Web:** `yarn workspace @ai-interviewer/web add <pkg>`
- **API:** add the package to `apps/api/requirements.txt`, then run `apps/api/.venv/bin/pip install -r apps/api/requirements-dev.txt`. The heavy ML packages are already listed there, commented out, so uncomment them when you start that feature.

## Environment variables

Real secrets live in `apps/web/.env.local` and `apps/api/.env`, which git ignores. **Never commit them.** Keep each `.env.example` up to date whenever you add a new variable.

- Only `NEXT_PUBLIC_*` variables reach the browser. Never give a secret that prefix.
- The Supabase **service role key** belongs only in the API's `.env`.

## Git workflow

1. Branch off `main`: `git checkout -b <name>/<short-feature>` (e.g. `brandon/audio-recorder`).
2. Before pushing, run `yarn lint && yarn typecheck && yarn test`.
3. Open a PR into `main`. CI must pass, and get at least one teammate to review.
4. Don't commit recordings, model weights, or participant data. `.gitignore` covers the common file types, but double-check before committing.

## Roadmap

| Weeks | Milestone                                                                             |
| ----- | ------------------------------------------------------------------------------------- |
| 1–2   | Finalize scope, UI design, question bank, evaluation rubric, split responsibilities   |
| 3–4   | Question selection + audio recording → Whisper transcription                          |
| 5–6   | LLM feedback on response quality / STAR, resume-based personalization                 |
| 7–8   | Structured output, filler words, speaking rate, pause detection; recruit participants |
| 9–10  | Pilot study, iterate on UI / feedback / evaluation                                    |
| 11–12 | Evaluate feedback quality, transcription and delivery accuracy; run user study        |
| 13–14 | Analyze results, write report and presentation, buffer                                |

## Privacy

Practice recordings and study participant data are sensitive. Store them only in Supabase storage (never in this repo). Present delivery feedback such as gaze and vocal patterns as coaching suggestions, not as measures of confidence or ability.

## Multi-question interviews and follow-ups

The interview room uses a versioned multi-turn session and explicit phases. Each
main question gets one automatic follow-up, with an optional second. Next question
selects the next unused question for the selected interview type. Completion
waits for an ongoing recording to be transcribed, saves the session in the tab,
and opens the results page. Gaze data remains in the browser. Refreshing the
active room starts a new interview; completed results survive a refresh.

Authenticated `POST /followup` accepts `interview_type`, `question` (parent),
`latest_question`, `transcript`, `competencies`, `history` (question/answer pairs),
`followup_index` (1–2), and `generate_followup` (default true). Supply bank question
texts in `excluded_questions` to exclude them from generated and fallback probes.
Set `generate_followup: false` to assess a follow-up answer without asking another.
The response includes `star`, `followup`, `target`, `source`, and `used_resume`.
A fallback has `star: null`: it does not pretend STAR analysis succeeded.

The endpoint bounds history to 20 turns and the complete JSON context to 30,000
characters. The resume is loaded with the caller's token; no migration is needed.
Use the API's `/docs` page to exercise this endpoint before UI integration.

`FOLLOWUP_MAX_TOKENS` defaults to 256, `FOLLOWUP_TIMEOUT_SEC` to 25, and
`LLM_QUEUE_TIMEOUT_SEC` to 2. `LLM_WARMUP=true` optionally loads the model in a
background startup thread. Loading and generation share a per-process lock;
run one model-owning API worker per device unless memory permits multiple copies.
Generation limits are cooperative, not GPU preemption. A request can time out
with a deterministic fallback while model loading or an in-flight operation finishes; the lock
remains held until it finishes. Clients should offer retry or continuation.

### Final feedback

`POST /feedback` accepts either the original single-answer body or
`{interview_type, questions: [{question_id, question, competencies, transcript,
followups: [{question, answer}]}]}`. The grouped response is `{feedback, errors}`,
keyed by question ID. Follow-up details count toward the original story's STAR
assessment. Groups are processed sequentially and successful results are cached
in sessionStorage; retry requests include only missing groups. The first results
request is made only after the user chooses Complete interview. No scores are added.

### Manual verification for stages 4–6

- Start with a bank question, record an answer, and verify a candidate bubble and
  automatic follow-up appear without navigating away.
- Answer the follow-up. Try Next question and then the optional second follow-up;
  verify recording is locked during transcription and analysis, and no third
  follow-up is offered for the same question.
- Complete during recording, transcription, and follow-up generation. Check that
  recorded answers are preserved and late responses do not reopen the interview.
- Inspect network requests: `/feedback` must only run on completion. Verify that
  a result given in a follow-up is credited to the correct parent question.
- Test empty audio, microphone denial, LLM timeout, retry, camera toggling,
  exhausted question banks, and multiple Safari MP4 recordings.
- Refresh completed results; successful cached feedback should not be requested
  again. Check partial failure retries and retry links for each original question.
- Run `yarn lint`, `yarn typecheck`, `yarn test`, and `yarn build` locally. The
  stage 4–6 test additions have not been run in the cloud.

### Slow local follow-ups (including Apple Silicon)

For a local Llama 8B installation, try `LLM_WARMUP=true` and
`FOLLOWUP_TIMEOUT_SEC=90` in `apps/api/.env`, then restart the API. Warmup runs
in the background; wait for the model to finish loading before interviewing.
The generation log reports the model device (`mps` for Apple GPU, `cpu` for CPU)
and loading/request timings without logging transcripts. Enable INFO logging for
`app.services.llm` if your API logging configuration hides those messages.

Resume lookup has a separate three-second budget. If the complete follow-up
request reaches its deadline, the API returns a deterministic, non-repeating
practice prompt with `source: fallback` and `star: null`. The UI identifies this
as unavailable personalized analysis. The browser's 125-second upper bound
allows the backend's configurable maximum of 120 seconds to return first.
This prevents a stalled interview; it does not make model inference faster.

Follow-up diagnostics appear through the Uvicorn logger by default:
`LLM loading started`, `LLM loading finished ... device=...`, and
`Follow-up fallback: reason=...`. Wait for `loading finished` when warmup is on.
The `/followup` response also includes `reason` for fallback responses:
`model_load_failed`, `model_inference_failed`, `model_busy`, `request_timeout`,
or a JSON/question-validation reason. These diagnostics contain no transcript
or raw model output. A fallback is a continuity measure, not successful
personalization; use its reason to diagnose the underlying failure.
