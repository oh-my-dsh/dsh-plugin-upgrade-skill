"""Re-read the frozen solver delivery and verify byte integrity."""
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parent
manifest = root / "run-manifest.json"
m = json.loads(manifest.read_bytes())
rows = []
sizes = []
timestamp = datetime.now(timezone.utc).isoformat()

def hashes(path):
    return {p.relative_to(path).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in path.rglob("*") if p.is_file()}

def write(name, data):
    (root/name).write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf8")

for c in m["tasks"]:
    cell = root/c["arm"]/c["task"]
    out = cell/"agent-output"
    reports = hashes(out)
    sizes.extend((out/k).stat().st_size for k in reports)
    repo = root.parents[3]
    source = repo/"benchmark/tasks"/c["task"]
    original = (source/"instruction.md").read_bytes()
    brief = original
    for k in ["fixture","agent-output"]:
        brief = brief.replace(("/app/"+k).encode(),(cell/k).as_posix().encode())
    rows.append(dict(task=c["task"],arm=c["arm"],status=c["status"],attempts=c["attempts"],
        fixture_unchanged=hashes(cell/"fixture")==c["fixture_before"]==hashes(source/"environment/fixture"),
        report_files=len(reports),report_hashes_match=reports==c["report_hashes"],
        report_present=any((out/k).stat().st_size for k in reports),
        instructions_intact=(cell/"instruction.md").read_bytes()==original and (cell/"solver-instruction.md").read_bytes()==brief,
        skill_unchanged=(hashes(cell/"skills/plugin-upgrade")==c["skill_hashes"]==hashes(repo/"skills/plugin-upgrade")
                         if c["arm"]=="skill" else not (cell/"skills").exists())))
stats=Counter(r["status"] for r in rows)
integrity=dict(audit_type="Artifact existence and byte integrity only",time=timestamp,cells=len(rows),
    unique_cells=len({(r["arm"],r["task"]) for r in rows}),status_counts=stats,
    all_fixtures_unchanged=all(r["fixture_unchanged"] for r in rows),
    all_reports_present=all(r["report_present"] for r in rows),
    all_report_hashes_match=all(r["report_hashes_match"] for r in rows),
    all_skill_conditions_intact=all(r["skill_unchanged"] for r in rows),
    all_single_attempt=all(r["attempts"]==1 for r in rows),cells_detail=rows)
write("artifact-integrity.json",integrity)
write("completion-audit.json",dict(audit_type="Solver delivery completion review",checked_at=timestamp,
    manifest_sha256=hashlib.sha256(manifest.read_bytes()).hexdigest(),cells=len(rows),
    arm_counts=Counter(r["arm"] for r in rows),all_marked_complete=stats["solver_completed"]==48,
    all_have_finish_records=all(c.get("finished_at") for c in m["tasks"]),
    all_have_nonempty_reports=integrity["all_reports_present"],min_report_bytes=min(sizes,default=0),
    max_report_bytes=max(sizes,default=0),execution_notes=m["execution_notes"]))
