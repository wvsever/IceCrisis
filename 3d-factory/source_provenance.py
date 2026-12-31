"""Authenticate independently attested model source evidence against accepted Git bytes.

The operator independently pins the source-attester policy and structural archive.
This does not enroll keys, prove the report was executed in GitHub Actions, rerun
Blender, or grant production acceptance.
"""
from pathlib import Path
import sys

sys.path.append(str(Path(__file__).resolve().parent / "release"))  # dormant release code
from acceptance_evidence import POLICY_LIMIT, verify_archive
from acceptance_revocation import decode, verify_signature
from historical_impact import historical_closure, tree_identity
from publish_candidate import MANIFEST, lookup, read_remote
from successor_revalidation import tree_at
from verify_acceptance import (HEX, SHA, REPO, NAME, asset_descriptors, canonical,
                               load_policy, need, numeric_id, sha, strict_json)

MAX_REPORT = 8 * 1024 * 1024
MAX_ATTESTATION = 16_384


def _digest(value):
    return isinstance(value, str) and HEX.fullmatch(value) is not None


def _policy(raw, expected_digest, acceptance_raw):
    need(isinstance(raw, bytes) and 0 < len(raw) <= POLICY_LIMIT
         and _digest(expected_digest) and sha(raw) == expected_digest,
         "Independent source provenance policy mismatch")
    need(isinstance(acceptance_raw, bytes) and 0 < len(acceptance_raw) <= POLICY_LIMIT,
         "Acceptance policy size limit")
    acceptance = load_policy(acceptance_raw)
    policy = strict_json(raw)
    need(isinstance(policy, dict) and set(policy) == {
        "version", "repository", "acceptancePolicySHA256", "attesterId", "publicKey",
        "verificationHead", "profile", "evidenceName"}
        and type(policy["version"]) is int and policy["version"] == 1
        and policy["repository"] == REPO
        and policy["acceptancePolicySHA256"] == sha(acceptance_raw)
        and isinstance(policy["verificationHead"], str) and SHA.fullmatch(policy["verificationHead"])
        and isinstance(policy["profile"], str) and 0 < len(policy["profile"]) <= 128
        and NAME.fullmatch(policy["profile"])
        and isinstance(policy["evidenceName"], str) and NAME.fullmatch(policy["evidenceName"])
        and policy["evidenceName"] in acceptance["gates"]["structural"]["requiredEvidence"],
        "Invalid source provenance policy binding")
    forbidden = set(acceptance["producerIds"]) | set(acceptance.get("revalidatorIds", []))
    for gate in acceptance["gates"].values():
        forbidden.update(gate["reviewerIds"])
    need(numeric_id(policy["attesterId"]) and policy["attesterId"] not in forbidden,
         "Source attester identity overlaps acceptance role")
    return policy, decode(policy["publicKey"], 32)


def assess(api, archive_path, expected_archive_digest, report_raw, attestation_raw,
           source_policy_raw, expected_source_policy_digest, acceptance_raw):
    """Check an independently signed exact source report against a structural archive.

    The report may have been produced on a later trusted verification commit,
    but its inventory and every accepted revision tree must be identical.
    """
    policy, key = _policy(source_policy_raw, expected_source_policy_digest, acceptance_raw)
    historical = verify_archive(archive_path, expected_archive_digest)
    binding = historical["binding"]
    need(binding["gate"] == "structural" and binding["policySHA256"] == sha(acceptance_raw),
         "Structural archive policy binding required")
    need(isinstance(report_raw, bytes) and 0 < len(report_raw) <= MAX_REPORT,
         "Source report size limit")
    report_digest = sha(report_raw)
    need(binding["evidence"].get(policy["evidenceName"]) == report_digest,
         "Source report not bound to structural acceptance evidence")
    need(isinstance(attestation_raw, bytes) and 0 < len(attestation_raw) <= MAX_ATTESTATION,
         "Source attestation size limit")
    envelope = strict_json(attestation_raw)
    need(isinstance(envelope, dict) and set(envelope) == {"payload", "signature"}
         and canonical(envelope) == attestation_raw, "Invalid source attestation envelope")
    expected = {"version":1,"kind":"arctic-leap-model-source-provenance","repository":REPO,
                "sourcePolicySHA256":expected_source_policy_digest,
                "acceptancePolicySHA256":sha(acceptance_raw),
                "attesterId":policy["attesterId"],"archiveSHA256":expected_archive_digest,
                "acceptanceBindingSHA256":sha(canonical(binding)),
                "publicationBindingSHA256":historical["publicationBindingSHA256"],
                "reportSHA256":report_digest,"verificationHead":policy["verificationHead"],
                "profile":policy["profile"]}
    need(canonical(envelope["payload"]) == canonical(expected), "Source attestation binding mismatch")
    verify_signature(key, canonical(expected), decode(envelope["signature"], 64))
    report = strict_json(report_raw)
    need(isinstance(report,dict) and report.get("synthetic") is False
         and report.get("head") == policy["verificationHead"]
         and report.get("artisticAcceptance") is False and report.get("runtimeAcceptance") is False
         and isinstance(report.get("assets"),list) and len(report["assets"]) == 1,
         "Nonproduction or mismatched source report")
    asset = report["assets"][0]
    need(isinstance(asset,dict) and asset.get("asset") == binding["asset"]
         and asset.get("revision") == binding["revision"] and asset.get("profile") == policy["profile"]
         and asset.get("sourceVerified") is True and asset.get("exactReexport") is True
         and asset.get("artisticAcceptance") is False and asset.get("runtimeAcceptance") is False
         and "fixtureVariant" not in asset
         and asset.get("blenderVersionTuple") == [4,5,14],
         "Source report asset or verification profile mismatch")
    # Reconstruct the accepted closure from original Git objects. A later
    # trusted verifier commit must contain the same inventory and exact trees.
    closure = historical_closure(api, binding)
    need(binding["asset"] in closure, "Missing accepted source revision")
    tree = tree_at(api, policy["verificationHead"])
    inventory = read_remote(api, lookup(api, tree, MANIFEST), 65536)
    need(sha(inventory) == binding["inventorySHA256"], "Source verification inventory mismatch")
    specs = [s for s in strict_json(inventory)["assets"] if s["id"] == binding["asset"]]
    need(len(specs) == 1 and specs[0]["kind"] == "model", "Source provenance requires model")
    for entry in closure.values():
        need(tree_identity(api, tree, entry["path"]) == entry["tree"],
             "Source verification dependency tree mismatch")
    root = closure[binding["asset"]]["path"]
    descriptor_raw = read_remote(api, lookup(api, tree, root + "/candidate.json"), 65536)
    need(sha(descriptor_raw) == binding["descriptorSHA256"], "Source descriptor mismatch")
    descriptor = strict_json(descriptor_raw)
    need(descriptor.get("id") == binding["asset"] and descriptor.get("revision") == binding["revision"],
         "Source descriptor identity mismatch")
    files = {f["path"]:f["sha256"] for f in asset_descriptors(descriptor, specs[0])}
    need(files == binding["assetFiles"], "Source descriptor file binding mismatch")
    source_digest = descriptor["source"]["sha256"]
    runtime_digest = descriptor["runtime"]["sha256"]
    need(asset.get("sourceSHA256") == source_digest and asset.get("runtimeSHA256") == runtime_digest
         and asset.get("reexportSHA256") == runtime_digest,
         "Source/runtime/re-export digest mismatch")
    return {"status":"authenticated-historical-model-source-provenance",
            "archiveSHA256":expected_archive_digest,"acceptanceBindingSHA256":expected["acceptanceBindingSHA256"],
            "publicationBindingSHA256":expected["publicationBindingSHA256"],
            "sourcePolicySHA256":expected_source_policy_digest,"attestationSHA256":sha(attestation_raw),
            "reportSHA256":report_digest,"attesterId":policy["attesterId"],
            "verificationHead":policy["verificationHead"],"profile":policy["profile"],
            "asset":binding["asset"],"revision":binding["revision"],
            "sourceSHA256":source_digest,"runtimeSHA256":runtime_digest,
            "dependencyClosure":closure,"sourceAttestationAuthenticated":True,
            "sourceReportBindingVerified":True,"verificationCommitClosureVerified":True,
            "workflowExecutionVerified":False,"currentAcceptanceVerified":False,
            "promotionAuthorized":False}
