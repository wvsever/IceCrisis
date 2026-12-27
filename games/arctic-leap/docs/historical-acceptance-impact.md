# Read-only post-merge acceptance impact analysis (#67)

historical_impact.assess(api, archive_path, expected_digest, current_policy_raw)
first verifies the retained archive against a separately trusted digest.
It verifies the merged PR's exact candidate head and that the observed merge
commit is on the bounded first-parent history from the accepted base to main.
It reconstructs the original transitive closure from the archived exact
candidate head and accepted base, reading original blobs and verifying their
hashes and descriptor bindings. It compares immutable revision directory
tree IDs at merge and on current main, reporting the exact affected asset and
revision. It also checks intermediate first-parent snapshots between those
endpoints, retaining the earliest intermediate mismatch per affected asset or
inventory with the exact commit SHA. A restored endpoint does not erase the
intermediate finding. Adding a different revision or unrelated main commit is not damage
to the archived closure. Changed inventory and trusted policy are reported
separately. The current gate review must retain the originally observed
authenticated approval; dismissal, replacement or unauthorized approval is
not repaired by the archive. Main and reviews are reread at completion.

This is read-only impact evidence, not current acceptance: no promotion
authorization, persistent revocation, successor reapproval, source provenance
authentication, or external witness is provided. A missing historical Git
object, inaccessible PR identity, malformed tree or unproven bounded ancestry
refuses the analysis rather than inventing an outcome. Historical verification
remains independent from current eligibility. The scan covers only bounded first-parent main history (at most 255
parent edges), not intermediate side-branch commits or off-Git policy changes.
Extra immutable object reads are capped at 2048, individual tree listings at
4096 entries, and the per-scan cache at 64 objects. Exhausted budgets refuse
analysis rather than returning a clean report. The output records interior
commits inspected and extra object reads; it does not claim a complete
repository history audit. No live production identities are configured.

The regression uses an actual isolated Git repository and synthetic fixtures
only. It distinguishes unrelated commits, additional immutable revisions,
dependency corruption, policy changes, dismissed reviews, restored dependency
and inventory mutations, and exhausted history budgets.


## Post-merge successor revalidation

For a successor archive, impact analysis proves bounded first-parent ancestry
from the original publication base to the accepted base and checks the
candidate head has exactly the original parent. It independently reconstructs
the complete candidate/dependency file digest inventories and revision trees
from both pinned bases, and compares them to the retained successor closure.
Any mismatch refuses analysis rather than inferring a clean history.

The same current GitHub review snapshot used for gate analysis is used to
recheck the originally retained revalidator receipt under current role policy.
Dismissed, replaced, missing or unauthorized revalidator approvals produce
separate findings. Version-1 successor archives explicitly report missing
historical revalidator observations even if their summaries still match live
reviews. Version-2 archives retain those original observations. The output
distinguishes reconstructed successor closure and currently observed matching
successor review from overall current acceptance (always false); these are null
for a non-successor archive. Review and main freshness checks remain bounded,
non-atomic observations, not live authorization or promotion.
