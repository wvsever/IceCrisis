#!/usr/bin/env python3
"""Operator-only audit/reconciliation. No candidate or lease mutation commands."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # the factory itself
from authority import Authority, Refused, need
from authority_service import ReadOnlyAPI, TOKEN, private_external
from factory_paths import FACTORY_PATH
from publish_candidate import HERE, ROOT
from verify_acceptance import REPO, load_policy

def build_audit(authority,remote_api=None,limit=100,after=None,*,page_only=False):
    need(not page_only or remote_api is not None,"INVALID_AUDIT_SCOPE")
    need(after is None or remote_api is not None,"INVALID_CURSOR")
    result={"version":1,"auditScope":"remote-page-only" if page_only else "full-local-audit",
            "localState":{"status":"not-performed"} if page_only else authority.audit_state(),
            "telemetry":None if page_only else authority.telemetry(),
            "remoteReconciliation":None,"productionReady":False}
    if remote_api is not None:
        result["remoteReconciliation"]=authority.reconcile_projections(remote_api,limit,after,
                                                                       include_totals=not page_only)
    return result

def audit_exit(result):
    remote=result["remoteReconciliation"]
    # A page-only result never substitutes for the full local integrity audit.
    if result["auditScope"]=="remote-page-only" or (remote and
            (not remote["complete"] or any(f["status"]!="completed-exact-verified"
             or not f["baseCurrent"] for f in remote["findings"]))):
        return 2
    return 0

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db",type=Path,required=True)
    parser.add_argument("--policy",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--remote",action="store_true")
    parser.add_argument("--limit",type=int,default=100)
    parser.add_argument("--page-only",action="store_true",help="Skip global local audit and telemetry; remote observation only, exit 2")
    parser.add_argument("--after-request",help="Immutable request cursor from preceding remote page")
    args=parser.parse_args()
    need(args.after_request is None or args.remote,"INVALID_CURSOR")
    need(not args.page_only or args.remote,"INVALID_AUDIT_SCOPE")
    need(re.fullmatch(r"[a-f0-9]{40}",args.expected_head)
         and subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()==args.expected_head,
         "UNTRUSTED_CHECKOUT")
    need(not subprocess.check_output(["git","status","--porcelain","--untracked-files=all","--",
         FACTORY_PATH,"tools"],cwd=ROOT,text=True).strip(),"UNTRUSTED_CHECKOUT")
    db=private_external(args.db,secret=True)
    policy_path=private_external(args.policy,secret=True)
    need(0<policy_path.stat().st_size<=65536,"INVALID_POLICY")
    policy=load_policy(policy_path.read_bytes())
    authority=Authority(db,(HERE/"manifest.json").read_bytes(),policy["producerIds"],None)
    remote_api=None
    if args.remote:
        credential=os.environ.get("ARCTIC_LEAP_READ_TOKEN")
        need(credential and TOKEN.fullmatch(credential),"READ_CREDENTIAL_UNAVAILABLE")
        remote_api=ReadOnlyAPI(REPO,credential)
    result=build_audit(authority,remote_api,args.limit,args.after_request,page_only=args.page_only)
    print(json.dumps(result,indent=2))
    return audit_exit(result)

if __name__=="__main__":
    try:
        raise SystemExit(main())
    except Refused as exc:
        raise SystemExit(exc.code+"; operator audit refused.") from None
    except Exception:
        raise SystemExit("AUDIT_UNAVAILABLE; reconcile trusted configuration.") from None
