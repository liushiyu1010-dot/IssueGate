import json
import re
from pathlib import Path

src = [json.loads(l) for l in Path('issuegate/resources/eval_real_world.jsonl').read_text(encoding='utf-8').splitlines() if l.strip()]
gold = [json.loads(l) for l in Path('artifacts/v5-6-benchmark/gold_proposal.jsonl').read_text(encoding='utf-8').splitlines() if l.strip()]
used = {g['source_case_id'] for g in gold}


def is_question(t, b):
    return ('?' in t or 'how' in t.lower() or 'is there' in b.lower() or 'what' in b.lower() or 'where' in b.lower() or 'can i' in b.lower())


print('=== remaining QUESTION (A/B candidates) ===')
for c in src:
    if c['case_type'] == 'question' and c['case_id'] not in used:
        t = c['issue']['title']
        b = c['issue'].get('body', '')
        q = is_question(t, b)
        print(f"  {'Q?' if q else 'BUG?'} {c['case_id']}: {t[:70]}")

print()
print('=== remaining FEATURE (E candidates) ===')
for c in src:
    if c['case_type'] == 'feature' and c['case_id'] not in used:
        t = c['issue']['title']
        b = c['issue'].get('body', '')
        has_v = bool(re.search(r'\d+\.\d+', b))
        has_r = '```' in b
        print(f"  {c['case_id']}: ver={has_v} repro={has_r} | {t[:60]}")
