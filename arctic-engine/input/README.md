# Input

| File | Does | Used by |
|---|---|---|
| [`held.ts`](held.ts) | Which keys are down, and none after the window loses the keyboard | Ice Race, Last Ice, the games on foot |
| [`capture.ts`](capture.ts) | Asks for the mouse, copes with a refusal or a late answer, tells when it is gone | Last Ice, the games on foot |

Each game listens to `keydown` itself: which keys it takes from the browser, and what they do, is its own.

The gamepad stays in Ice Race, its one user. Arctic Leap keeps its own input, which is one piece with how it aims.
