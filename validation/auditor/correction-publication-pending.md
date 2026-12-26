# Auditor correction — binary publication recovered

**Current status: original replacement binaries published and independently read back by the authenticated Python publisher. Artistic and runtime acceptance remain pending.**

Recovery run: https://github.com/wvsever/IceCrisis/actions/runs/51906466391. Publication commit: `148c23b6182c4daba53879d0ec338407bd7d34d1`. All six saved original payloads matched the byte lengths, Git blob SHA-1 and SHA-256 values recorded below. A connector readback of the committed tree independently confirmed all six Git blob bindings. No artwork was regenerated. The following original record is preserved as historical evidence, not the current publication status. See `recovery.md` and the exact-head Artwork QA workflow for current review.

---

# Auditor correction — publication pending

Refs #16. Draft tracking record only. **Do not merge or promote**: none of the six replacement binary files below has been uploaded or independently verified on GitHub. The existing auditor candidates and their original validation evidence remain unchanged.

Base commit inspected: `ea6320b3f2a3f0c456c04546bf9cb2377e6915ea`. Existing candidate blob IDs: A `10ed5f2af13a220ee5c16324df9529f430e7f219`, B `89c6c897ff5678f00fb22e3fb41b217597280d0f`. Previous auditor PR #15 is merged.

The locally prepared `auditor-candidate-review.zip` contains two 1600×1088 RGBA candidate sheets, sixteen distinct poses, a separately drawn dive, complementary horizontal swim poses, three GIFs and an offline gameplay-scale comparison. Local per-cell structural review reported a minimum 23 px margin. This is not a full repository validator run or independent artistic acceptance. Gait alternation and clipboard-hand continuity require further review; actual engine execution is unverified. Local SHA values are expected identifiers, not remote verification receipts.

| Intended path | Bytes | Expected Git blob SHA-1 | Expected SHA-256 |
|---|---:|---|---|
| `candidates/characters/auditor-a.png` | 774800 | `6626d1fd6bfcaa4d49e49b00360736115ce2b7dd` | `e7a1c1b683a4cc87c5bce99fba5c5e8f56a87c77266d96e88af46063a10ce428` |
| `candidates/characters/auditor-b.png` | 734804 | `94172206400cda2a96e73e2cb96cf6d679635d91` | `206a60e41b4f78c843604f901cb72ee4799434da20050ae175a1b7493d12df25` |
| `validation/auditor/actions.gif` | 67633 | `ac5a29c26e17cbd5de699567ea2d25805483a5ca` | `43a40153ea5ddd58a164dc5df1dbd0da6cdc6d9159b18f69bd227ccfaf5e55c1` |
| `validation/auditor/swim.gif` | 15789 | `6972df8beadf447e9f64cc22513540c5f7098e29` | `a2a890704816be936454ee0996adcf6056eecd3464b11c041a6e6c8838f52c33` |
| `validation/auditor/walk.gif` | 54391 | `99977ba5f5bcd298f4a707617a7b1c923ca686e8` | `46dea989361faf5342d339d133843c616da5635238f68ef6753d773d9ba955ec` |
| `validation/auditor/gameplay-scale.png` | 484708 | `d94c0da36fffeffc298b4c01e700b49a9f2c6a33` | `2ff304c309aef181030e326e0cf4f9bd6d4dfe9e563fc8fde3e12282ed97f192` |

## Required completion

1. Reconcile this draft and current main. Extract the actual archive in an authenticated environment.
2. Use `tools/publish_artwork.py` and `tools/transfer_binary.py` according to current `AGENTS.md`; verify all six binary blobs and committed bytes. The local Python environment lacked authenticated API access, and a lossless connector payload bridge was unavailable.
3. Submit the archive's structural JSON and final review evidence with the exact binaries, rerun the canonical validator, review gait and clipboard continuity and clearly label offline scale comparisons.
4. Keep all replacement artwork in `candidates/` until independent QA. Remove this pending marker only after binary readback and reconciliation succeed. Do not close #16 or merge this partial draft.
