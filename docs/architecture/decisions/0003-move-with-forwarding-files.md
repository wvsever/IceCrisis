# 0003 Code moves in one step and leaves a forwarding file

**Context.** Several agents work at the same time, and games must keep working. If the same pull request moves a module and changes every consumer, all games collide in it.

**Decision.** An engine workstream moves a file with `git mv`, without changing what it does. At the old place it leaves a file with one line:

```ts
// Moved to arctic-engine. Remove when nothing imports this path (GM-02).
export * from '../../../../arctic-engine/gpu/renderer.ts';
```

The game workstream changes the imports of its own game later and deletes the forwarding file. Improvements come in a pull request after the move, never in it.

**Why it is safe.** A forwarding file gives the same module, not a copy. State that a module keeps, such as the settings of the last pass or the shared noise picture, stays one thing.

**Consequences.** `export *` does not carry a default export; add it by hand if there is one. A test that searches source text by path must follow the file. A forwarding file without an importer is removed in the next pull request that touches the game.
