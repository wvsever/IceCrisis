# Producer render sharding

Refs #234. Starting point: #223 retained audited path exclusions and #232 introduced explicit PR/full profiles. The final #232 producer run [52160007914](https://github.com/wvsever/IceCrisis/actions/runs/52160007914) took 11m40s from first job start to final job completion; scene review step 4m15s. #229 took 16m23s and its scene step took 10m26s, but different revisions and profiles prevent a controlled speedup claim.

On an impacted PR, two bounded render workers receive the same immutable generated candidates and exact checkout. Each evaluates the entire original deterministic diagnostic sequence but invokes Cycles for only its 22 assigned views. Repeating diagnostics avoids partitioning cross-view state and transition calculations; it increases runner minutes and can limit speedup. The static partition covers the 44 unmapped producer views exactly. The coordinator rebuilds the scene input from the original candidate package, requires identical input/configuration digests and complete disjoint image coverage, checks image hashes and compares independent diagnostics (exact identities and counts; small float roundoff tolerance). The original complete scene validation, PNG header check, effect comparison and package validation then run over the reconstructed evidence. The final `produce` check retains its name and existing non-acceptance semantics. Manual full-review and synthetic/mapped scene reviews remain sequential and unchanged.

No routing filters are broadened. No image cache, skipped required evidence or reduced diagnostic coverage is introduced. Actual time improvement, runner queue, and resource overhead require exact-head CI measurements. The per-shard report records elapsed worker time, render seconds and peak RSS; GitHub job timestamps distinguish runner waits from execution. The aggregate worker elapsed time is the maximum shard elapsed time, not overall wall-clock CI duration. Compare controlled same-profile, same-revision sequential and sharded runs before claiming a speedup.

## Controlled sequential comparison

A pull request always uses two shards and the `pr-regression` profile. A manual dispatch keeps the sequential `full-review` default, and can instead select `render_profile` and `scene_layout`. To compare layouts, dispatch the workflow twice at one commit with the same profile: once `sequential`, once `sharded`. Asset generation uses one runner in both.

Save the API answers and the final artifact of each run, then summarize and compare them offline:

```sh
gh api repos/wvsever/IceCrisis/actions/runs/RUN > run.json
gh api 'repos/wvsever/IceCrisis/actions/runs/RUN/jobs?per_page=100' > jobs.json
python3 games/arctic-leap/factory/producer_ci_timing.py observe --run run.json --jobs jobs.json --scene ARTIFACT/review/scene --out sharded.json
python3 games/arctic-leap/factory/producer_ci_timing.py compare --sequential sequential.json --sharded sharded.json
```

`observe` records the exact head, queue and wall time per job and stage, total runner minutes, render time per view and peak RSS. It refuses incomplete, failed, mixed-attempt or wrong-head evidence. `compare` refuses different commits, scene inputs, profiles or views. Each layout is one observation on shared runners, not a distribution.

First sharded observation, run [52680309325](https://github.com/wvsever/IceCrisis/actions/runs/52680309325) at `88cc28dd2304e5e9b6861c3a8c78c4c323476b0c` (`pr-regression`): 916 s from first job start to last job end, 17.2 runner minutes, longest queue 657 s, scene workers 84.5 s and 109.6 s for 172.8 s of rendering, peak RSS 955,514,880 bytes. No sequential run at that commit exists, so no speedup is claimed.
