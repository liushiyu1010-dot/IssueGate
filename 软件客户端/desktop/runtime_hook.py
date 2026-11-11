"""Apply desktop-only defaults before importing the IssueGate API."""

import os
from pathlib import Path
import sys


bundle_root = getattr(sys, "_MEIPASS", None)
if bundle_root:
    model_root = Path(bundle_root) / "model-cache"
    model_files = (
        model_root / "onnx" / "model_quantized.onnx",
        model_root / "tokenizer.json",
    )
    if all(path.is_file() for path in model_files):
        # Folder releases that include a verified model can continue to use it.
        os.environ.setdefault("ISSUEGATE_EMBEDDING", "onnx")
        if not os.environ.get("ISSUEGATE_BGE_MODEL_DIR", "").strip():
            os.environ["ISSUEGATE_BGE_MODEL_DIR"] = str(model_root)
    else:
        # The single-file online client has no local model runtime. Its analysis
        # always uses the IssueGate server, which owns the BGE-M3 weights.
        os.environ["ISSUEGATE_EMBEDDING"] = "none"
        os.environ.pop("ISSUEGATE_BGE_MODEL_DIR", None)
else:
    os.environ.setdefault("ISSUEGATE_EMBEDDING", "onnx")

