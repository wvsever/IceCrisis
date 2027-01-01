# Assets

| File | Does |
|---|---|
| [`models.ts`](models.ts) | Loads GLB files, tells how many bytes have come in, and reads the pictures inside without a request that a strict page refuses |

Used by Ice Race, Last Ice, Last Bear Standing and Arctic Rescue. Three copies became this one; it joins the bytes as Last Ice did, which needs no `Blob`.

- A game keeps its own list of files, the total for its progress, and what it does with a model.
- The files reach the page through [`tools/assets/vite.ts`](../../tools/assets/vite.ts). It checks their hashes against the [catalogue](../../tools/assets/README.md) when the game is built or served.
- Arctic Leap has its own loader, which can be stopped halfway, adds levels of detail and records where its files came from.

`nearness.ts` gives a hard thing, such as the pickup, fewer triangles by distance and one plain shape for its shadow. Each form stays within a stated number of metres of the true shape. Made once when the model is loaded; copies share it.
