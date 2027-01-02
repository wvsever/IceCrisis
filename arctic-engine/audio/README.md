# Audio

[`synth.ts`](synth.ts) is what Ice Race, Last Ice and the two games on foot each had a copy of: starting sound after a click, loudness and mute, noise, a note, a hiss, and noise that goes on for good. A game extends `Synth` and keeps its own sounds, engine, wind and echo.

Three small things are the same everywhere now. Notes come up in 12 ms (15 ms before in the games on foot). A hiss starts from two seconds of noise that repeat, so the long ones in Last Ice sound to their end. A sound cannot be asked for at loudness 0.

[`engine.ts`](engine.ts) makes the sound of an engine from the firings of its cylinders: short recordings for some turns a minute, with the gas down and off, and `EngineVoice` that plays them. `V8` is the one of Charge Rage. Bear Left Rally still has its own.

**Not here:** the mixer of Arctic Leap, with recordings, voices and priorities. It has one user. It comes here when a second game takes it.
