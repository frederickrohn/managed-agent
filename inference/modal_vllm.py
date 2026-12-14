"""Deploy a self-hosted open-weights model (Qwen/Qwen3-8B) with vLLM on Modal.

Usage:
    pip install modal
    modal setup
    modal deploy inference/modal_vllm.py

Once deployed, Modal prints a URL like:
    https://<workspace>--fully-managed-agent-vllm-serve.modal.run

Set that in backend/.env:
    INFERENCE_BASE_URL=https://<workspace>--fully-managed-agent-vllm-serve.modal.run/v1
    INFERENCE_MODEL=Qwen/Qwen3-8B
"""

import subprocess

import modal

APP_NAME = "fully-managed-agent-vllm"
MODEL_NAME = "Qwen/Qwen3-8B"
VLLM_PORT = 8000

vllm_image = (
    modal.Image.from_registry("nvidia/cuda:12.8.0-devel-ubuntu22.04", add_python="3.12")
    .pip_install("vllm>=0.8.5", "huggingface-hub>=0.30.0")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)

hf_cache = modal.Volume.from_name("huggingface-cache", create_if_missing=True)
vllm_cache = modal.Volume.from_name("vllm-cache", create_if_missing=True)

app = modal.App(APP_NAME)


@app.function(
    image=vllm_image,
    gpu="L40S",
    scaledown_window=5 * 60,  # scale to zero after 5 minutes idle
    timeout=10 * 60,
    volumes={
        "/root/.cache/huggingface": hf_cache,
        "/root/.cache/vllm": vllm_cache,
    },
)
@modal.concurrent(max_inputs=32)
@modal.web_server(port=VLLM_PORT, startup_timeout=10 * 60)
def serve() -> None:
    cmd = [
        "vllm",
        "serve",
        MODEL_NAME,
        "--host",
        "0.0.0.0",
        "--port",
        str(VLLM_PORT),
        "--served-model-name",
        MODEL_NAME,
        "--enable-auto-tool-choice",
        "--tool-call-parser",
        "hermes",
    ]
    subprocess.Popen(cmd)
