#!/usr/bin/env python3
"""Operator-only audit/reconciliation. No candidate or lease mutation commands."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess

from authority import Authority, Refused, need
from authority_service import ReadOnlyAPI, TOKEN, private_external
from publish_candidate import HERE, ROOT
from verify_acceptance import REPO, load_policy

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db",type=Path,required=True)
    parser.add_argument("--policy",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--remote",action="store_true")
    parser.add_argument("--limit",type=int,default=100)
    parser.add_argument("--after-request",help="Immutable request cursor from preceding remote page")
    args=parser.parse_args()
    need(args.after_request is None or args.remote,"INVALID_CURSOR")
    need(re.fullmatch(r"[a-f0-9]{40}",args.expected_head)
         and subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()==args.expected_head,
         "UNTRUSTED_CHECKOUT")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=all","--",
         "games/arctic-leap/factory","tools"],cwd=ROOT,text=True).strip(),"UNTRUSTED_CHECKOUT")
    db=private_external(args.db,secret=True)
    policy_path=private_external(args.policy,secret=True)
    need(0<policy_path.stat().st_size<=65536,"INVALID_POLICY")
    policy=load_policy(policy_path.read_bytes())
    authority=Authority(db,(HERE/"manifest.json").read_bytes(),policy["producerIds"],None)
    result={"version":1,"localState":authority.audit_state(),"telemetry":authority.telemetry(),
            "remoteReconciliation":None,"productionReady":False}
    if args.remote:
        credential=os.environ.get("ARCTIC_LEAP_READ_TOKEN")
        need(credential and TOKEN.fullmatch(credential),"READ_CREDENTIAL_UNAVAILABLE")
        result["remoteReconciliation"]=authority.reconcile_projections(ReadOnlyAPI(REPO,credential),args.limit,args.after_request)
    print(json.dumps(result,indent=2))
    remote=result["remoteReconciliation"]
    if remote and (not remote["complete"] or any(
        f["status"]!="completed-exact-verified" or not f["baseCurrent"] for f in remote["findings"])):
        return 2
    return 0

if __name__=="__main__":
    try:
        raise SystemExit(main())
    except Refused as exc:
        raise SystemExit(exc.code+"; operator audit refused.") from None
    except Exception:
        raise SystemExit("AUDIT_UNAVAILABLE; reconcile trusted configuration.") from None
