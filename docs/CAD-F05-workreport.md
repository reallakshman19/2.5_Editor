# CAD-F05 — source-backed tee preview, station and role ownership

Base: b224fc8a44ebf58586d88069e142c71bc365025f, draft #132 stack. No solver/default/release change.

## Root cause and fix

An interior tee never trims a pre-existing branch pipe, so `trims[2]` correctly stayed zero. The UI mislabeled those actual removed lengths as fitting takeouts. The proposed and committed geometry already used the pinned branch centre-to-end. The change now separately carries physical face takeouts and straight pipe cut lengths; the same captured manifest is checked on commit. On roll, the prior code swapped run port IDs even though both weld points were physically unchanged. Branch roll now keeps the original run roles and exact connection identities.

## Station editing (deliberately bounded)

The attachment inspector exposes an exact tee centre station measured from the run-1 outer endpoint. Preview does not write. Automatic split tees with pinned source dimensions, straight opposed run spans, a single separately linked isolated straight branch, and no conflicting locks/hosted attachments are allowed to slide. Both run outer endpoints, weld identities, source identity and branch pipe length remain unchanged. A free branch endpoint moves only after explicit user permission; preserving its current endpoint is refused because a perpendicular straight branch cannot retain that endpoint during an along-run translation without rerouting. Connected/locked/hosted/non-isolated branches and geometry/clearance conflicts are refused without write. No guessed constraints or implicit reroute. Existing hosted support forms prefill their exact source host, segment, station and known offsets; the desired placement remains an explicit choice.

## Evidence

Pinned catalogue revision `85e2c1ae0c49703ebbe3e23ae42942852d24ba7d`, source record `FITTING|TEE_REDUCING|NPS4x2|SCH40|METRIC`, ASME B16.9, `docs/Pipedata/Database/Ftbw/ReducingTee40.csv`, source row 14. Independent geometry expectation: 6000 mm total run, tee station 2500 mm, centre-to-end 105 mm each run, 89 mm branch, straight cut 1511 mm. Physical takeout triplet 105/105/89; physical cuts 2395/3395/1511. Station 3000 mm yields 2895/2895/1511; free branch endpoint translates 500 mm without changing its own cut. Native test checks explicit-intent, short station, locks and host attachments, original link identity, preview non-write, one undo and redo, plus existing P3 equal-tees, separately linked corner flip, reducer flip, class and export. The native test uses the exact pinned catalogue, not a reconstruction. Commercial CAD comparison remains unrelated and not verified here.

Browser acceptance journey `tests/site/smart2d-p3-browser.mjs --only=F05`: open source-supported native straight-run fixture, issue automatic tee with reducing branch through the toolbar, inspect actual preview and commit, use the attachment inspector to refuse absent translation intent, then preview and commit station and undo/redo. Browser receipt is separate from native evidence; results must be reported from its actual execution.
