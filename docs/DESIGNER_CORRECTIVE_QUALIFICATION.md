# Designer benchmark corrections — scope and qualification

Baseline: main `30ef9a44f09e79b1e2edb6127972367d4fb5075f` (the frozen production baseline). This is a development candidate, not engineering approval or commercial E3D/Smart 3D equivalence.

## Engineering contracts

- Normal Pipe/Run uses the same pinned PIPE catalogue resolver and field trace as catalogue authoring. Exact nominal size/schedule selects OD, wall and stock kg/m when an unambiguous source is available. Missing or ambiguous inputs remain schematic, with warnings; the pressure class is not a material or wall-thickness authority. No density, grade, dry or operating mass is fabricated.
- PCF import/export stores each native endpoint's bore/end suffix under its role; attached and spaced tokens survive. Unknown suffixes stay visible and warn; native bore semantics follow declared units and nominal mappings. Current edited coordinates and represented bore values drive export, not raw-source replay.
- The shared transform gizmo binds interaction to the current document and revision and retires stale handles before consuming pointer events. Compact-desktop inspector opens on explicit Properties/double-click/toggle over a stable canvas rather than changing its pixel aperture. Context action placement avoids visible view chrome.
- Native ISO Studio uses the canonical occurrence inventory snapshot. Pipe stock mass is distinct from dry mass. Bolt sets attached to actual gasket occurrence IDs contribute their finite integer quantity, without fabricated lengths or masses. Native editor geometry and inventory must have the same model identity; external drawing import remains a separate advisory scope.
- 3D Edit Pipe is a direct WCS-plane click/drag tool with explicit plane offset and optional grid, editable typed XYZ increments and preview. It uses the shared atomic Pipe Run path. New routes are geometry-only with explicit review of physical end connectivity and catalogue bends; corners without fitted elbows are not counted as physical fittings.

## Acceptance evidence

| Test | Baseline | Candidate (local) |
|---|---|---|
| B14 ordinary Pipe MTO | 3 nominal-only, missing OD/wall/source | 3 exact pins; 6 m, 200.25 kg stock (16.08+56.52+127.65); 24 logged actions |
| B15 clearance | 8 schematic; 20 mm gap missed | 8 dimensioned, 20.000 mm clearance, known overlap flagged, transverse contact volume unquantified; 49 actions |
| S08 nozzle | Explicit binding refused due missing OD | Explicit EP2 connectivity applied at coincident nozzle face, 41 actions |
| External PCF cohort | 4/10 scoped pass, 68 dropped end codes | 10/10 scoped pass; 67 source records, 543 scalars, original end codes preserved |
| Attached bore falsifier | 5/9 bores, 0/7 codes | 9/9 bores and 7/7 codes (attached / spaced / bare) |
| S10 ISO drawing | 16 bolts omitted | Two 8-bolt sets, M20; both SVG and PDF show 16 and LENGTH ?, 5552.4 mm pipe cut/156.910824 kg stock (rounded display) |
| Direct 3D Edit | P unsupported | Direct click/drag on XY, typed +Z, three exact WCS points, DN100 Sch40 pin, atomic undo; typed Smart 2D Run DN150 Sch40 also exact |
| Scale rapid selection | 150 exact, 122 page exceptions | 150/150 exact picks, 0 exceptions at 100/500/1000/5000/10000 (v10 Chrome) |
| 1280 / 1440 / 1920 usable canvas | 59.59 / 64.75 / 72.36% | 78.38 / 81.83 / 72.51% Smart 2D; 78.53 / 83.28 / 74.10% 3D Edit (v10 Chrome) |

Additional regression evidence: 132/132 targeted Node tests; exact desktop 1100 px native and engineering drag, endpoint, arrow, undo and Escape journey passed (v10). The first hosted routing failure exposed a nonblocking catalogue warning placed in the HUD error bucket. The correction retains a distinct visible advisory and the actual PR2 geometry/PCF browser qualification passes with zero errors. A separate hosted P4 interaction exposed overlap with the view toolbar; context panel placement now considers all visible chrome and the floating inspector starts below the view toolbar. The exact former P4 browser gate passed locally, including 10,007 spans, mounted nozzle/saddle, two dimensions, split undo and native reopen. Final hosted gates remain pending.

Run the targeted unit and actual browser gates:
```
node --test tests/designer-corrections.test.mjs tests/commands.test.mjs
node tests/site/designer-corrections-browser.mjs --site reports/site
node tests/site/commands-browser.mjs --site reports/site
```

These tests use independent literal geometric values and pinned source dimensions. They do not simulate commercial designer productivity. Source-qualified industrial originals, sealed independent holdouts, licensed paired commercial trials, full WSW2 35-click reconstruction, broad PCF dialect coverage and physical multi-system clash volume remain NOT_RUN / unqualified. No production deployment or solver-default change.

### Compact inspector regression replay

The superseding hosted run exposed old browser journeys assuming the inspector and 3D tree were already open. The actual collapsed layout now exposes an accessible inspector toggle (expanded state and controlled region). Tests explicitly open the panel when editing and close it before a competing canvas tool; no engineering assertions or tolerances were removed. Typed wall tests wait for each observed committed wall before submitting another point. The expanded inspector is verified not to shift the camera pixel aperture at 1280 and 1440 pixels. CAT02 also revealed a genuine previously masked product error: a double-click on a whole pipe run selected the run via the group-selection path but did not open Properties. The handler now opens the Inspector for both group and single-part selection.

Observed locally: 9/9 UXML actual journeys, full-app join/span and linked-view editing, IR45/47/48/49, 84/84 CAT02 cases, seven room checkpoints, all 132 targeted unit/native tests. Earlier CADC evidence remains source-qualified to the prior v12 working tree; the latest v14 changes above are bounded interaction/accessibility and test-path corrections. Fresh exact-head hosted qualification is required.
Final local v14: 132/132 targeted tests; 3/3 designer canvas viewport checks (including stable aperture twice), 84/84 CAT02; seven plant-export workflows (35 actual RVM/ATT part records, supports/bend/tee and line labels). All verified locally across the original journeys. The full hosted renderer and packaging workflows must rerun on the next head.
