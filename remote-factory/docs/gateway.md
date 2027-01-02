# The gateway

`contracts/gateway.py`, run by [remote-factory-requests.yml](../../.github/workflows/remote-factory-requests.yml). It always runs the code of `main`; request branches are only read as data. The registry [operations.json](../contracts/operations.json) says what can be asked, which workflow that is, and how much it may cost.

| Step | When | What happens |
|---|---|---|
| Take in | A push to `remote-factory/requests/<session>` | Is the sender a person who may write to this repository? Does the push add only valid request files? What does "Frost", the landscape or the part of views mean at that commit? The answer goes into the ledger |
| Start | After every step, if there is room | The reservation and the complete dispatch are stored first, then the workflow is started once on `main` |
| Collect | When a capture run ends (its last job says so), and every half hour; GitHub may be late | The run is looked up, the archives are downloaded and every picture is checked. Only then does the request succeed |

The branch `remote-factory/responses` holds everything that must be remembered. The gateway makes it on first use.

| File | Content |
|---|---|
| `responses/<request id>.json` | The current answer, [schema](../contracts/response.schema.json) |
| `events/<request id>/<number>.json` | Every change of that answer |
| `refusals/<commit>.json` | Why a push was not a valid request |
| `state/ledger.json` | What the gateway works with |

## Limits

In `limits` of the registry, and `budget` for each operation. The budget is what a run reserves; `measured` names the run it was derived from. Runners and artifacts cost nothing while the repository is public. The limits only keep enough of the 20 runners of GitHub Free for the checks of pull requests; until 2 January 2027 they were so low that 25 of the first 55 requests were refused and the others waited about 40 minutes in the middle case.

- 120 requests a day are accepted. The next one is rejected with `DAILY_REQUEST_LIMIT`.
- 1200 runner minutes a day and 20 GB of artifacts that GitHub still keeps. A capture of Frost reserves 40 minutes and 80 MB; the measured one took 12 minutes and 52 MB. A landscape view reserves 20 minutes and 20 MB; the measured one took 6 minutes and 3 MB. A part of the views of the games reserves 60 minutes and 30 MB; the slowest of five measured took 18 minutes on one runner (Last Ice), the largest 9 MB. The workflow divides the slow parts over runners (`shares` in `views.json`) and makes one archive of them, so they are ready sooner for somewhat more minutes.
- Three captures at a time of each operation, five in total, and none while more than 100 runs wait at GitHub. A request that finds no room waits, and expires after a day.
- A run that has not finished six hours after its start was asked is cancelled.

## What can go wrong

- **No clear answer from GitHub after a start.** The request stays `UNKNOWN` and nothing is sent again. Sweeps look for the run by its name, `REF <request id>:<random number>`. After a day without a run the request fails with `RUN_NEVER_APPEARED`.
- **A lost push event.** Start the workflow by hand with the branch and the commit. Whoever does that counts as the one who asked.
- **A green run with wrong pictures** ends as `FAILED` with the reason, for example `BACKEND_MISMATCH`.
- **`main` moves on.** A request without `selection` means the state at its `baseCommit`, so the result does not depend on the moment of handling.

## Who is trusted

People with write access, as GitHub reports it for the sender of the push. Forks, readers and bots are refused. The workflow file of a push comes from the pushed branch, so somebody with write access could change it; that is the accepted risk of the [trusted-writer decision](intake-security-decision.md).

## Tests

`python3 -m unittest test_contracts test_security test_dispatch_transport test_gateway` in `contracts/`. `test_gateway` runs the whole route against a local Git remote and an invented GitHub.
