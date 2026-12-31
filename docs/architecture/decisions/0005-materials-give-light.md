# 0005 Materials give light, the picture finishes it

**Context.** Ice Race's materials develop their own colour with the film curve, so that spray and haze mix as finished colours, and its last pass reads the light back from that. The games on foot do the same. Arctic Leap and the Arctic Factory's viewer write linear light and develop it at the end. A material from one side looks wrong on the other.

**Decision.** Shared materials end with linear light and the share that comes from the sky. The game passes in a finish that turns this into what its picture expects. The existing film curve of Ice Race becomes such a finish, unchanged.

**Consequences.** Materials can be shared before the last passes are merged, and no game changes its look because of a move. Whether all games end with one finish is a question of art direction for later, decided by looking at the games.
