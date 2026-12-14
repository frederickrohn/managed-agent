# fully-managed-agent

A small, readable agent loop with self-hosted open-weights inference, in-process message queueing + pause/cancel, and a Next.js chat UI.

## Project Layout

```
backend/
  app/
    config.py     # Env config (INFERENCE_BASE_URL, INFERENCE_MODEL, etc.)
    agent.py      # Core streaming agent loop (OpenAI-compatible)
    session.py    # In-process session runner: message queue, pause/resume/cancel, SSE pub/sub
    main.py       # FastAPI routes + SSE event stream
frontend/
  src/app/
    page.tsx      # Minimal Next.js streaming chat UI
inference/
  modal_vllm.py   # Self-hosted Qwen/Qwen3-8B via vLLM on Modal
```

## Quickstart

### 1. Deploy self-hosted inference on Modal (optional if you already have an OpenAI-compatible server)

```bash
pip install modal
modal setup
modal deploy inference/modal_vllm.py
```

Copy the printed Modal URL (`https://<workspace>--fully-managed-agent-vllm-serve.modal.run`).

### 2. Run the FastAPI backend

```bash
cd backend
cp .env.example .env
# Edit .env and set INFERENCE_BASE_URL=<your-modal-url>/v1
uv run uvicorn app.main:app --reload --port 8000
```

### 3. Run the Next.js frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
