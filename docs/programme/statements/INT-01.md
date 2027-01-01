# INT-01: Independent integration, regression and acceptance of the architecture

**State.** All five games work on the engine: [report](../reports/INT-01.md). Left: speed and look on a real graphics card.

**Objective.** Someone who built none of it says whether the result holds together, with evidence.

**Why.** Every workstream checks itself. The integration report now covers all five games in software; older acceptance registers remain open until their own conditions are met.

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

## Done when

- Every game that was playable before is playable
- No open regression without an owner
- A short summary is on `main`
- The agent worked on none of the modules it judges

**Existing work.** Continues AR-13, WG-10, VQ-14, GPU-10 and LBS-10, ARC-10 as far as they concern the architecture.

**Others wait for this.** The owner.

## How to work

- Merge your own pull request as soon as the code builds, the unit tests pass and each affected game starts, all in your own container. Do not wait for GitHub's checks, a review or an approval. If `main` breaks, fix it or revert.
- Small pull requests, started from the latest `main`. A few lines of description are enough.
- No mandatory pre-refactor pictures or comparison sets. Maintain the short integration report and regression register required by this workstream; do not impose extra reports as routine DEV merge gates. Look at the game when you changed what it draws.
- No large files or new `.blend` masters in Git: they go to the [project files](../../architecture/decisions/0006-large-files-stay-out-of-git.md).
- Keep the line "State" at the top of this page true. Leave the table of the [programme](../README.md) alone.
- Say plainly what does not work. Ask the owner only before a public release, a paid service, or destroying what is kept nowhere else.
