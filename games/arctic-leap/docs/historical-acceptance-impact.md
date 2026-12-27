# Read-only post-merge acceptance impact analysis (#67)

historical_impact.assess(api, archive_path, expected_digest, current_policy_raw)
first verifies the retained archive against a separately trusted digest.
It verifies the merged PR's exact candidate head and that the observed merge
commit is on the bounded first-parent history from the accepted base to main.
It reconstructs the original transitive closure from the archived exact
candidate head and accepted base, reading original blobs and verifying their
hashes and descriptor bindings. It compares immutable revision directory
tree IDs at merge and on current main, reporting the exact affected asset and
revision. Adding a different revision or unrelated main commit is not damage
to the archived closure. Changed inventory and trusted policy are reported
separately. The current gate review must retain the originally observed
authenticated approval; dismissal, replacement or unauthorized approval is
not repaired by the archive. Main and reviews are reread at completion.

This is read-only impact evidence, not current acceptance: no promotion
authorization, persistent revocation, successor reapproval, source provenance
authentication, or external witness is provided. A missing historical Git
object, inaccessible PR identity, malformed tree or unproven bounded ancestry
refuses the analysis rather than inventing an outcome. Historical verification
remains independent from current eligibility. A changed-then-restored tree
between sampled revisions is not detectable here; no complete history scan
is claimed. No live production identities are configured.

The regression uses an actual isolated Git repository and synthetic fixtures
only. It distinguishes unrelated commits, additional immutable revisions,
dependency corruption, policy changes and dismissed reviews.
