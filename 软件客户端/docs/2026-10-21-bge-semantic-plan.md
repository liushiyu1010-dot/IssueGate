# BGE-M3 Web and Desktop Integration

Goal: real BGE-M3 dense semantic retrieval in the Windows EXE and web backend.

## Design

Use the existing BM25 + vector + RRF pipeline. Add a CPU ONNX INT8 BGE-M3
provider using onnxruntime and Hugging Face tokenizers. Pin the public
Xenova/bge-m3 export to commit 4de13258303883538bd53b696b452bf8099f0858
and verify each downloaded file's size and SHA256 before loading it.
The EXE contains the inference engine; about 587 MB of model files are
downloaded once into the runtime model cache. Offline cached use requires no
DeepSeek key. Loading or download failure keeps BM25 available and reports
the actual error with a retry command. Only a successful real encode marks
the semantic provider ready. CPU batches and token length are bounded.

Keep vector indexes separate by model identity and quantization. Never reuse
the legacy hash-lexical vectors as BGE vectors. Preserve all existing history.
Web and desktop use the same provider, readiness contract, and retrieval code.
The web server owns its model instance; the EXE owns its local model instance.

All work and generated files stay in this client directory. Changes to the
shared backend and portfolio are staged in semantic-release for review.
Applying those changes to the original website requires the user's specific
directory exception. The existing website files are read-only until then.

## Tasks

- [x] Reproduce disabled EXE embedding and locate original web backend.
- [x] Verify existing BGE-M3 weights with the real SentenceTransformer provider.
- [ ] Add and test pinned ONNX provider, downloads, readiness, and retry.
- [ ] Stage provider selection, status API, model-specific indexes, and fallback.
- [ ] Wire desktop status, progress, retry, and automatic refresh.
- [ ] Stage honest web status reporting.
- [ ] Package a single Windows EXE containing the CPU inference dependencies.
- [ ] Run real cross-language semantic and HybridRetriever acceptance checks.
- [ ] Verify web and packaged EXE APIs and UI, including smaller windows.
- [ ] Request the exact website synchronization exception and apply if approved.

## Verification

Focused regression tests cover hash readiness, provider selection, isolated
vector indexes, download corruption, retry, and BM25 fallback on inference
failure. Real acceptance loads the pinned ONNX weights, checks normalized
1024-dimensional vectors, compares paraphrases and unrelated distractors,
and runs the existing sqlite-vec/HybridRetriever path. Browser checks verify
that both UIs display the live backend state and preserve their layout.
The packaged EXE must launch and expose the same semantic provider as source.
No test result may substitute hash vectors for the real-model acceptance.
