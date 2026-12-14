# fully-managed-agent

A small, readable agent loop with self-hosted open-weights inference, lazy cloud sandboxes, and a Next.js chat UI.

## Stack

- **Backend / Agent Service:** Python + FastAPI
- **Frontend:** Next.js (React)
- **Inference:** Self-hosted open-weights model (OpenAI-compatible endpoint)
- **Sandbox:** Hosted cloud sandbox (provisioned lazily per session on first tool call)
- **Database:** PostgreSQL
