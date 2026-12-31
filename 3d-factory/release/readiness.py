#!/usr/bin/env python3
"""Read-only, exact-head operational inventory; never confers acceptance."""
import argparse
from datetime import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from factory_paths import FACTORY as HERE, FACTORY_PATH
from runtime_preview import GitSource, parse, canonical, HEX, ID, PREFIX
from publish_candidate import API, token

REPO = "wvsever/IceCrisis"

def need(ok, message):
    if not ok:
        raise ValueError(message)

def inventory_paths(source, specs):
    """Read identities from the committed Git tree, not a mutable working directory."""
    entries = source.git("ls-tree", "-r", "-z", source.head, "--", PREFIX)
    revisions = {k: {} for k in specs}
    findings = []
    for line in entries.split(b"\0"):
        if not line:
            continue
        meta, raw = line.split(b"\t", 1)
        path = raw.decode("utf-8")
        mode, kind, oid = meta.decode("ascii").split()
        if path.endswith("/README.md"):
            continue
        parts = path[len(PREFIX):].split("/")
        if (len(parts) != 4 or parts[1] not in specs or
                specs[parts[1]]["category"] != parts[0] or not HEX.fullmatch(parts[2])
                or mode != "100644" or kind != "blob"):
            findings.append({"path": path, "message": "Unexpected committed candidate entry"})
            continue
        _, asset, rev, filename = parts
        revisions[asset].setdefault(rev, {})[filename] = oid
    return revisions, findings

def open_prs(api, specs):
    data = api.get("pulls?state=open&per_page=100")
    need(isinstance(data, list) and len(data) < 100, "Open PR listing incomplete")
    rows = {k: [] for k in specs}
    prefix = "arctic-leap/candidate/"
    for pr in data:
        head = pr["head"]
        ref = head["ref"]
        if not ref.startswith(prefix):
            continue
        parts = ref[len(prefix):].split("/")
        need(len(parts) == 2 and parts[0] in specs and HEX.fullmatch(parts[1]),
             "Malformed candidate PR branch")
        need((head["repo"] or {}).get("full_name", "").lower() == REPO.lower(),
             "Candidate PR from unexpected repository")
        need(pr["base"]["ref"] == "main" and
             re.fullmatch(r"[a-f0-9]{40}", head["sha"]), "Unexpected candidate PR base/head")
        rows[parts[0]].append({"number": pr["number"], "revision": parts[1],
                              "head": head["sha"], "draft": bool(pr["draft"])})
    return rows

def observed_run_timing(run):
    """API workflow timestamps, not runner queue time or billable compute."""
    def stamp(key):
        value = run.get(key)
        if not isinstance(value, str) or not re.fullmatch(
                r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", value):
            return None
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
    created, started, updated = (stamp(k) for k in
                                 ("created_at", "run_started_at", "updated_at"))
    # On a rerun created_at may refer to the first attempt.
    prestart = None
    if run.get("run_attempt") == 1 and created and started and created <= started:
        prestart = int((started - created).total_seconds())
    elapsed = None
    if run.get("status") == "completed" and started and updated and started <= updated:
        elapsed = int((updated - started).total_seconds())
    return {"creationToRunStartSeconds": prestart,
            "runStartToLastUpdateSeconds": elapsed}

def exact_head_ci(api, head):
    """Bounded observational run inventory, never a required-check verdict."""
    need(re.fullmatch(r"[a-f0-9]{40}", head), "Invalid exact head")
    runs = []
    seen = set()
    total = None
    for page in range(1, 4):
        data = api.get(f"actions/runs?head_sha={head}&per_page=100&page={page}")
        need(isinstance(data, dict) and type(data.get("total_count")) is int
             and isinstance(data.get("workflow_runs"), list), "Malformed CI inventory")
        if total is None:
            total = data["total_count"]
        need(data["total_count"] == total and 0 <= total <= 300, "CI inventory incomplete")
        batch = data["workflow_runs"]
        need(len(batch) <= 100, "Malformed CI page")
        for run in batch:
            need(run["head_sha"] == head and type(run["id"]) is int and run["id"] not in seen,
                 "Stale or duplicate CI observation")
            seen.add(run["id"])
            row = {k: run.get(k) for k in (
                "id", "workflow_id", "name", "event", "head_sha", "run_attempt",
                "status", "conclusion", "created_at", "run_started_at", "updated_at")}
            row["timing"] = observed_run_timing(row)
            runs.append(row)
        if len(runs) == total:
            return {"status": "observed", "head": head, "runs": runs,
                    "requiredCheckVerdict": "not-verified"}
        need(len(batch) == 100 and len(runs) < total, "CI inventory incomplete")
    raise ValueError("CI inventory exceeds bounded pagination")


def claims_snapshot(api, specs):
    # Reuse the lease parser when the independent lease PR has been integrated.
    try:
        from claims import LeaseStore
    except ModuleNotFoundError as exc:
        if exc.name != "claims":
            raise
        return None
    store = LeaseStore(api, specs, set())
    now = int(time.time())  # observational runner time, never an allocation decision
    return {asset: store.receipt(asset, *store.read(asset), now) for asset in specs}

def assemble(head, inventory_sha, specs, revisions, tree_findings, structural, duration,
             validator_exit, claims=None, pending=None, observations=None, authority_observations=None):
    need(structural.get("head") == head and structural.get("base") == head,
         "Structural report is not a full exact-head run")
    need(isinstance(structural.get("findings"), list) and isinstance(structural.get("validated"), list),
         "Malformed structural report")
    findings = list(tree_findings) + structural["findings"]
    checked = {}
    for item in structural["validated"]:
        key = (item["id"], item["revision"])
        need(key not in checked and key[0] in specs and key[1] in revisions[key[0]],
             "Structural evidence identifies unknown or duplicate revision")
        checked[key] = item
    clean = validator_exit == 0 and not findings
    rows = []
    for asset, spec in sorted(specs.items()):
        candidates = []
        for revision, files in sorted(revisions[asset].items()):
            item = checked.get((asset, revision))
            state = "validated-current-head" if clean and item else (
                "validated-with-global-findings" if item else "not-verified")
            candidates.append({"revision": revision, "gitBlobs": files,
                               "publication": "committed-candidate",
                               "publicationReceipt": "not-verified",
                               "structural": state,
                               "dependencyIntegrity": "no-findings-in-structural-run" if clean and item else "not-verified",
                               "dependencies": item.get("dependencies", []) if item else None,
                               "visualEvidence": "not-verified",
                               "artisticFindings": None,
                               "artisticAcceptance": "not-verified",
                               "runtimeAcceptance": "not-verified",
                               "optimization": "not-verified",
                               "distribution": "not-verified"})
        rows.append({"id": asset, "category": spec["category"], "kind": spec["kind"],
                     "required": spec["required"], "candidates": candidates,
                     "claim": claims[asset] if claims is not None else {"status": "unavailable"},
                     "openCandidatePRs": pending[asset] if pending is not None else None,
                     "productionReady": False})
    required = [x for x in rows if x["required"]]
    missing = [x["id"] for x in required if not x["candidates"]]
    blockers = ["Authoritative production publication and protected repository enforcement not deployed",
                "Independent artistic acceptance not verified",
                "Independent runtime acceptance and actual Keystone engine performance not verified",
                "Production promotion authority not enabled",
                "Runtime optimization and distribution acceptance not verified",
                "Historical publication/claim failure and recovery telemetry not available"]
    if missing:
        blockers.insert(0, "Missing committed candidates: " + ", ".join(missing))
    if not clean:
        blockers.append("Structural run incomplete or findings present")
    if claims is None:
        blockers.append("Claim status unavailable")
    if pending is None:
        blockers.append("Open candidate PR inventory unavailable")
    return {"version": 1, "type": "operational-readiness-not-release", "head": head,
            "inventorySHA256": inventory_sha, "assets": rows,
            "totals": {"requiredAssets": len(required), "missingAssets": len(missing),
                       "committedRevisions": sum(len(a["candidates"]) for a in rows),
                       "validatedRevisions": len(checked) if clean else 0,
                       "activeClaims": None if claims is None else sum(a["status"] == "active" for a in claims.values()),
                       "expiredClaims": None if claims is None else sum(a["status"] == "expired" for a in claims.values()),
                       "verifiedArtisticAcceptances": 0, "verifiedRuntimeAcceptances": 0,
                       "productionReadyAssets": 0},
            "findings": findings, "observations": observations or [],
            "claimObservationSource": "legacy-cooperative-git-refs" if claims is not None else "unavailable",
            "telemetry": {"scope": "current-full-structural-run", "durationSeconds": round(duration, 3),
                          "processedRevisions": len(checked), "validatedRevisionsPerSecond": round(len(checked)/duration, 6) if duration > 0 else None,
                          "validatorExitCode": validator_exit, "findingCount": len(findings),
                          "historicalLatency": None, "historicalRecoveryOutcomes": None,
                          "authoritativePublication": authority_observations if authority_observations is not None else {"status":"unavailable", "successes":None,
                          "staleRejections":None,"authorizationFailures":None,"duplicateSuppression":None,
                          "claimContention":None,"recoveryOperations":None,"publicationLatency":None,
                          "strandedStates":None}},
            "missingRequiredAssets": missing, "blockers": blockers, "releaseReady": False}

def summary(report):
    t = report["totals"]
    lines = ["# Arctic Leap operational readiness", "", "Head: `"+report["head"]+"`",
             "", "**Release ready: NO**", "",
             "Required assets: "+str(t["requiredAssets"]),
             "Missing committed candidates: "+str(t["missingAssets"]),
             "Verified structural revisions: "+str(t["validatedRevisions"]),
             "Verified artistic/runtime acceptance: 0 / 0",
             "", "| Asset | Category | Revisions | Structural | Claim | Candidate PRs |",
             "|---|---|---:|---|---|---:|"]
    for row in report["assets"]:
        statuses = sorted({c["structural"] for c in row["candidates"]})
        prs = row["openCandidatePRs"]
        lines.append("| "+row["id"]+" | "+row["category"]+" | "+str(len(row["candidates"]))+
                     " | "+(", ".join(statuses) or "missing")+" | "+row["claim"]["status"]+
                     " | "+("unavailable" if prs is None else str(len(prs)))+" |")
    ci = report.get("exactHeadCI", {"status": "unavailable", "runs": None})
    lines += ["", "## Exact-head CI observations", "",
              "Status: "+ci["status"]+"; required check verdict: not verified."]
    if ci["runs"] is not None:
        lines += ["", "Times below are workflow API timestamp differences, not runner wait or billable compute.",
                  "", "| Run | Workflow | Event | Attempt | State | Conclusion | Created to start (s) | Start to last update (s) |",
                  "|---:|---|---|---:|---|---|---:|---:|"]
        def cell(value):
            return str(value if value is not None else "unknown").replace("|", "&#124;").replace("\n", " ")
        for run in ci["runs"]:
            cells = [cell(run.get(k)) for k in
                     ("id", "name", "event", "run_attempt", "status", "conclusion")]
            timing = run.get("timing", {})
            cells.extend(cell(timing.get(k)) for k in
                         ("creationToRunStartSeconds", "runStartToLastUpdateSeconds"))
            lines.append("| "+" | ".join(cells)+" |")
    lines += ["", "## Blockers", *("- "+b for b in report["blockers"])]
    return "\n".join(lines)+"\n"

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--no-remote", action="store_true", help="Offline inventory only; remote fields remain unknown")
    parser.add_argument("--authority-db", type=Path, help="Operator-only trusted database, never supply to untrusted PR CI")
    parser.add_argument("--trusted-policy", type=Path, help="Operator-only policy for local authority observation")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    source = GitSource(args.head)
    need(not source.git("status", "--porcelain", "--untracked-files=no", "--",
                        FACTORY_PATH, "tools").strip(), "Modified factory checkout")
    raw = source.inventory()
    inventory = parse(raw)
    specs = {s["id"]: s for s in inventory["assets"]}
    need(len(specs) == len(inventory["assets"]) and all(ID.fullmatch(k) for k in specs), "Invalid inventory")
    revisions, tree_findings = inventory_paths(source, specs)
    start = time.monotonic()
    structural_out = args.out / "structural"
    command = ["node", str(HERE/"validate.cjs"), args.head, args.head, str(structural_out.resolve())]
    try:
        run = subprocess.run(command, cwd=source.root, timeout=600)
        rc = run.returncode
    except subprocess.TimeoutExpired:
        rc = 124
    duration = time.monotonic()-start
    path = structural_out/"readiness.json"
    if path.exists():
        structural = parse(path.read_bytes())
    else:
        structural = {"head": args.head, "base": args.head, "validated": [],
                      "findings": [{"path":"structural", "message":"Full structural run produced no report"}]}
    observations = []
    ci = {"status": "unavailable", "head": args.head, "runs": None,
          "requiredCheckVerdict": "not-verified"}
    claims = pending = None
    if not args.no_remote:
        try:
            ci = exact_head_ci(API(REPO, token()), args.head)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            observations.append("Exact-head CI inventory unavailable: "+str(exc))
        try:
            api = API(REPO, token())
            pending = open_prs(api, specs)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            observations.append("Open candidate PR inventory unavailable: "+str(exc))
        try:
            api = API(REPO, token())
            claims = claims_snapshot(api, specs)
        except (ValueError, KeyError, TypeError, OSError) as exc:
            observations.append("Claim snapshot unavailable: "+str(exc))
    authority_observations = None
    if args.authority_db or args.trusted_policy:
        need(args.authority_db is not None and args.trusted_policy is not None, "Authority DB and policy must be paired")
        try:
            from authority import Authority
            from verify_acceptance import load_policy
            need(0 < args.trusted_policy.stat().st_size <= 65536, "Policy size limit")
            policy = load_policy(args.trusted_policy.read_bytes())
            authority = Authority(args.authority_db,raw,policy["producerIds"],None)
            audit = authority.audit_state()
            authority_observations = dict(authority.telemetry(),localStateAudit=audit)
        except (ValueError, KeyError, TypeError, OSError):
            observations.append("Trusted authority observation unavailable; do not infer zero events")
    report = assemble(args.head, hashlib.sha256(raw).hexdigest(), specs, revisions, tree_findings,
                      structural, duration, rc, claims, pending, observations, authority_observations)
    report["exactHeadCI"] = ci
    (args.out/"readiness.json").write_bytes(canonical(report))
    md = summary(report)
    (args.out/"readiness.md").write_text(md, encoding="utf-8")
    print(md)
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as stream:
            stream.write(md)
    return 1 if rc or report["findings"] else 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as exc:
        print("Readiness report refused: "+str(exc), file=sys.stderr)
        sys.exit(1)
