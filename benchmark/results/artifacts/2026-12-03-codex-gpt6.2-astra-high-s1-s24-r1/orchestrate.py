from pathlib import Path
import hashlib, json, os, shutil, subprocess, sys
from datetime import datetime, timezone

root = Path(__file__).resolve().parent
repo = root.parents[3]
tasks = repo / "benchmark/tasks"
skill = repo / "skills/plugin-upgrade"
manifest = root / "run-manifest.json"

def now():
    return datetime.now(timezone.utc).isoformat()

def hashes(path):
    return {f.relative_to(path).as_posix(): hashlib.sha256(f.read_bytes()).hexdigest()
            for f in sorted(path.rglob("*")) if f.is_file()}

def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf8")
    os.replace(tmp, path)

def git(*args):
    return subprocess.check_output(["git", "-C", str(repo), *args]).decode().strip()

op, *args = sys.argv[1:]
if op == "init":
    assert not manifest.exists() and git("branch","--show-current") == "main"
    head = git("rev-parse","HEAD")
    names = sorted(tasks.glob("S[0-9]*"), key=lambda p:int(p.name[1:].split("-")[0]))
    assert len(names) == 24
    cells = []
    notes = []
    for task in names:
        source = task / "environment/fixture"
        before = hashes(source)
        assert before
        for arm in ["skill","noskill"]:
            path = root / arm / task.name
            path.mkdir(parents=True)
            shutil.copytree(source,path/"fixture")
            assert hashes(path/"fixture") == before
            (path/"agent-output").mkdir()
            brief = (task/"instruction.md").read_bytes()
            (path/"instruction.md").write_bytes(brief)
            for key in ["fixture","agent-output"]:
                brief = brief.replace(("/app/"+key).encode(),(path/key).as_posix().encode())
            (path/"solver-instruction.md").write_bytes(brief)
            snapshot = {}
            if arm == "skill":
                shutil.copytree(skill,path/"skills/plugin-upgrade")
                snapshot = hashes(skill)
                assert snapshot == hashes(path/"skills/plugin-upgrade")
            else:
                refs = [f for f in before if b"skills/plugin-upgrade" in (source/f).read_bytes()]
                if refs:
                    notes.append(dict(time=now(),event=f"{arm}/{task.name} contains skill path references in {refs}"))
            cells.append(dict(task=task.name,arm=arm,status="pending",attempts=0,fixture_before=before,
                              skill_hashes=snapshot,report_hashes={},skill_use_attestation=None,model_identity="identity_unverified"))
    m=dict(run_id=root.name,commit_sha=head,base_commit=head,model="gpt-6.2-astra",model_identity="identity_unverified",
           effort="high",harness="Codex native subagents",codex_cli_version=None,host_cli_detected="0.172.0",
           judge_model=None,judge_status="NOT JUDGED — solvers only; judging deferred to DSH session",
           started_at=now(),finished_at=None,max_concurrency=2,round=1,protocol="BENCHMARK-AUTH-v1",
           tasks=cells,execution_notes=notes,arms=["skill","noskill"],cells_planned=48,run_status="running",
           limitations=["Workspace, tool and network restrictions are prompt constraints. Served model identity unverified."],
           completed_cells=0,remaining_cells=48)
else:
    m=json.loads(manifest.read_text(encoding="utf8"))
    if git("rev-parse","HEAD") != m["base_commit"]:
        m["execution_notes"].append(dict(time=now(),event="HEAD drift observed at "+str(sys.argv[1:])))
    if op == "close":
        assert len(m["tasks"]) == m["completed_cells"] == 48
        assert all(c["status"] == "solver_completed" and c["attempts"] == 1 for c in m["tasks"])
        m.update(run_status="solver_complete_unjudged", finished_at=now())
        m["execution_notes"].append(dict(time=now(),event="All 48 original attempts delivered reports. Solver phase complete."))
    elif op == "archive":
        integrity=json.loads((root/"artifact-integrity.json").read_bytes())
        by_cell={(r["arm"],r["task"]):r for r in integrity["cells_detail"]}
        for c in m["tasks"]:
            cell=root/c["arm"]/c["task"]
            row=by_cell[c["arm"],c["task"]]
            c.update(agent_task=c["agent_id"],model_requested=m["model"],effort_requested=m["effort"],
                     instruction_sha256=hashlib.sha256((cell/"instruction.md").read_bytes()).hexdigest(),
                     fixture_after=hashes(cell/"fixture"),reports=c["report_hashes"],
                     skill_read_reported=c["arm"]=="skill",fixture_unchanged=row["fixture_unchanged"],
                     skill_unchanged=row["skill_unchanged"])
    elif op == "note":
        m["execution_notes"].append(dict(time=now(),event=" ".join(args)))
    elif op in ["start","finish","bind"]:
        arm, number, *info = args
        c=next(c for c in m["tasks"] if c["arm"]==arm and c["task"].startswith(f"S{number}-"))
        p=root/arm/c["task"]
        if op=="start":
            assert c["status"]=="pending"
            c.update(status="running",attempts=1,started_at=now())
        elif op=="bind":
            c["agent_id"]=info[0]
        else:
            assert c["status"]=="running"
            reports=hashes(p/"agent-output")
            status="solver_completed" if reports else "missing_report"
            if hashes(p/"fixture")!=c["fixture_before"]:
                status="invalid"
            c.update(status=status,report_hashes=reports,finished_at=now(),skill_use_attestation=" ".join(info))
            m["completed_cells"]=sum(t["status"]=="solver_completed" for t in m["tasks"])
            m["remaining_cells"]=sum(t["status"] in ["pending","running"] for t in m["tasks"])
save(manifest,m)
