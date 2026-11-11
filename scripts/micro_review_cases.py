import json
import re
from pathlib import Path

frozen = {c["case_id"]: c for c in [json.loads(l) for l in Path("issuegate/resources/eval_real_world.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]}

for cid in ("rw-hardneg-46218", "rw-hardneg-47487", "rw-question-10920"):
    c = frozen[cid]
    b = c["issue"].get("body", "")
    hist = c.get("historical_issues", [])
    has_ver = bool(re.search(r"(?:version|transformers|tokenizers)\s*[\d.]+|\d+\.\d+\.\d+", b, re.I))
    has_repro = "`" in b or "reproduc" in b.lower() or "minimal" in b.lower()
    has_tb = "Traceback" in b or "Error" in b
    print("=" * 70)
    print(cid, "|", c["issue"]["title"][:65])
    print("  ver=", has_ver, "repro=", has_repro, "traceback=", has_tb)
    print("  body:", " ".join(b.split())[:450])
    for h in hist:
        print("  RELATED:", h.get("id"), h.get("title", "")[:60])
