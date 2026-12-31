# INT-01: Independent integration, regression and acceptance of the architecture

**State.** Ready.

**Objective.** Someone who built none of it says whether the result holds together, with evidence.

**Why.** Every workstream checks itself. Nobody has yet looked at all games together, and four older acceptance registers are still open.

## Before you start

- It starts with the first merged move and ends when the GM workstreams are done.

Read:

- [Repository architecture](../../architecture/README.md), [migration](../../architecture/migration.md), [CI and regression](../../architecture/ci-and-regression.md)

## Boundaries

Yours:

- [`docs/programme/registers.md`](../registers.md): the regression part
- Reports in `docs/programme/reports/`

Not yours:

- Fixing what it finds. The owner of the module does that
- Approving registered models, promoting to PRD or releasing

## Deliverables

1. After each wave: play or run all five games on `main`, look at each one, and write down each regression with commit, view and owner.
2. Check the boundaries by reading, not only with the script: hidden globals, copies, names of games in the engine.
3. Keep one register that links to the older open ones: AR-13 [#802](https://github.com/wvsever/IceCrisis/issues/802), WG-10 [#517](https://github.com/wvsever/IceCrisis/issues/517), VQ-14 [#419](https://github.com/wvsever/IceCrisis/issues/419), GPU-10 [#345](https://github.com/wvsever/IceCrisis/issues/345), VPT [#669](https://github.com/wvsever/IceCrisis/issues/669). Close them when their own conditions are met, not because the programme ends.
4. Final report: is each rule of the architecture true, what remains double and why, what did the refactor do to speed and look.

## Verification

- Original pictures, opened in full size
- Its own runs, not the summaries of others
- At least one planted fault for each kind of check

## Done when

- Every game that was playable before is playable, with evidence
- No open regression without an owner
- The final report is on `main`
- The agent worked on none of the modules it judges

**Existing work.** Continues AR-13, WG-10, VQ-14, GPU-10 and LBS-10, ARC-10 as far as they concern the architecture.

**Others wait for this.** The owner.

## How to work

- Start from the latest `main`. Look at open pull requests and at the [programme](../README.md) for work on the same files. Read the root [AGENTS.md](../../../AGENTS.md) and those of the folders you change.
- One purpose for each pull request. A move and an improvement never share one. Behaviour, look, identifiers and frozen records stay as they are unless this page says otherwise.
- Nothing waits for an approval ([decision 0007](../../architecture/decisions/0007-nothing-is-approved-yet.md)). Ask the owner only before a public release, a paid service, or destroying what neither Git nor the project files keep.
- No large files, new `.blend` masters or capture sets in Git: they go to the project files, with a [manifest](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Say what you ran, on which commit and backend, and what you did not check. Software drawing is no evidence for speed.
- Keep the line "State" at the top of this page true, in the same pull request as the work. Leave the table of the [programme](../README.md) alone. Update a [register](../registers.md) only when a line there became wrong.
