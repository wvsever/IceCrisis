# Ledger and budgets

`ledger.py` holds the life of a request, `git_store.py` writes it to the branch `remote-factory/responses`. The [gateway](../docs/gateway.md) is the only caller.

- Every change is one commit with the ledger, the event and the answer together. If another worker was first, the push fails and nothing is stored; the caller reads again.
- `reserve` stores the complete dispatch before anything is sent. Only the worker whose commit was accepted may send, once. An intent that was read back is never sent.
- An intent without a run keeps its reservation. The absence of a run in a list does not prove that nothing was started; `abandon` ends it after a day.
- Minutes count for 24 hours, bytes for as long as GitHub keeps the artifacts. A finished answer never changes again.
- Limits come from `limits` and `budget` in [operations.json](../contracts/operations.json).

## Measured baseline (2026-12-31)

Actual GitHub Actions job and artifact inventories:
- [52933753318](https://github.com/wvsever/IceCrisis/actions/runs/52933753318): targeted two-backend witness; 6 rounded job-minutes, 40,041,000 artifact bytes, 10m58s elapsed.
- [52925400189](https://github.com/wvsever/IceCrisis/actions/runs/52925400189): targeted two-backend witness; 6 rounded job-minutes, 40,040,313 bytes, 13m49s elapsed.
- [52925393488](https://github.com/wvsever/IceCrisis/actions/runs/52925393488): targeted two-backend witness plus report; 12 rounded job-minutes, 40,040,325 bytes, 17m52s elapsed.
- [52934892791](https://github.com/wvsever/IceCrisis/actions/runs/52934892791): failed build, no artifacts; 11m53s elapsed including runner queue.

- [52960226870](https://github.com/wvsever/IceCrisis/actions/runs/52960226870): the 14 pictures of `adult-dev-initial` on both backends; 12 rounded job-minutes, 52,450,067 bytes, 1h46m elapsed, almost all of it in the queue. The budget of `visual.capture` is based on this run.

Rounded minutes are sum of per-job ceiling of observed started/completed durations, excluding skipped jobs, not an invoice.

Tests: `python3 -m unittest discover -s remote-factory/scheduler`.

Flie references: [request runner](https://github.com/wvsever/Flie/blob/main/scripts/legal-factory-remote.py), [Git store](https://github.com/wvsever/Flie/blob/main/scripts/legalfactory/remotestore.py), [claim ledger](https://github.com/wvsever/Flie/blob/main/scripts/legalfactory/claims.py), [lane workflow](https://github.com/wvsever/Flie/blob/main/.github/workflows/legal-factory-requests.yml).
