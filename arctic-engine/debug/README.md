# Debug

Tools that look at a game from outside. They may read every module, and nothing depends on them. Owner: [AE-10](../../docs/programme/statements/AE-10.md).

| File | Does |
|---|---|
| [`picture.ts`](picture.ts) | `look` counts what a captured picture consists of, `faults` says why it may not be compared: one flat colour, another size, another backend than asked. It does not say whether a picture is good. Used by the [baselines](../../docs/programme/baselines/README.md) |
