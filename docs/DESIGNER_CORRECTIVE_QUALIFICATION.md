# Designer benchmark corrections — scope and qualification

Baseline: main `30ef9a44f09e79b1e2edb6127972367d4fb5075f` (the frozen production baseline). This is a development candidate, not engineering approval or commercial E3D/Smart 3D equivalence.

## Engineering contracts

- Normal Pipe/Run uses the same pinned PIPE catalogue resolver and field trace as catalogue authoring. Exact nominal size/schedule selects OD, wall and stock kg/m when an unambiguous source is available. Missing or ambiguous inputs remain schematic, with warnings; the pressure class is not a material or wall-thickness authority. No density, grade, dry or operating mass is fabricated.
- PCF import/export stores each native endpoint's bore/end suffix under its role; attached and spaced tokens survive. Unknown suffixes stay visible and warn; native bore semantics follow declared units and nominal mappings. Current edited coordinates and represented bore values drive export, not raw-source replay.
- The shared transform gizmo binds interaction to the current document and revision and retires stale handles before consuming pointer events. Compact-desktop inspector opens over a stable canvas rather than changing its pixel aperture.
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
| Scale rapid selection | 150 exact, 122 page exceptions | final exact replay required |
| 1280 / 1440 / 1920 usable canvas | 59.59 / 64.75 / 72.36% | final exact replay required |

Run the targeted unit and actual browser gates:
```
node --test tests/designer-corrections.test.mjs tests/commands.test.mjs
node tests/site/designer-corrections-browser.mjs --site reports/site
node tests/site/commands-browser.mjs --site reports/site
```

These tests use independent literal geometric values and pinned source dimensions. They do not simulate commercial designer productivity. Source-qualified industrial originals, sealed independent holdouts, licensed paired commercial trials, full WSW2 35-click reconstruction, broad PCF dialect coverage and physical multi-system clash volume remain NOT_RUN / unqualified. No production deployment or solver-default change.
