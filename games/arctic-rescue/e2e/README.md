# Browser checks
`npm run test:browser` (needs a build) runs [`play-on-foot.mjs`](../../../arctic-engine/e2e/README.md). It writes pictures and `record.json`, with commit, backend, adapter and SHA-256, to `test-results/play`. Add `-- --gpu` for the graphics card in Chrome, or `-- --only=together` for one part. `at.ts` is a server for checks that begins in the middle of a match. See the [qualification register](../docs/qualification.md).

`node e2e/views.mjs` (needs a build) takes pictures to compare: the same match, moment and place to look from every time, as `views.ts` lists them. `--only=storm,crack` takes some of them, `--size=960x540` smaller ones, `--backend=webgl2` the other backend, `--gpu` the graphics card.
