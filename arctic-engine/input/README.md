# Input

| File | Does | Used by |
|---|---|---|
| [`held.ts`](held.ts) | Which keys are down, and none after the window loses the keyboard | Ice Race, Last Ice, the games on foot |
| [`capture.ts`](capture.ts) | Asks for the mouse, copes with a refusal or a late answer, tells when it is gone | Last Ice, the games on foot |
| [`pad.ts`](pad.ts) | The sticks and buttons of a gamepad, and which went down just now | Ice Race, the games on foot |
| [`wheel.ts`](wheel.ts) | A steering wheel for keys: it takes a moment to turn, and lets go faster | Bear Left Rally, Charge Rage |

Each game listens to `keydown` itself: which keys it takes from the browser, and what they do, is its own.

Arctic Leap keeps its own input, which is one piece with how it aims.
