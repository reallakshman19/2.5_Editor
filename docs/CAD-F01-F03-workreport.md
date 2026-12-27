# CAD-F01–F03 corrective qualification
27 Dec 2026; corrective baseline b601afb7ced48d7583ad220bd9c2a8043dfb2793. Audit baseline 7b013fe7 unchanged. Scope excludes CAD-F04–F10 and eight unreceived source cases. Draft #132, no merge, deployment or solver-default change.

## Work queue
- [x] F01: PCF source fidelity. Retain unknown geometric blocks/TEE-SET-ON and ordered multi-centre records as **source-only**, not physical components. No anchors, no falsely computed quantities; visible import/restore and export warnings. Actual OLET bore preserved from independent source CENTRE-POINT bore and branch token. Preserve original order and declared units. Existing unknown non-geometric document sections remain document records. This is not multi-axis physical modelling.
- [x] F02: catalogue replacement. Strip old catalogue authority (including uppercase custom fields and stock mass) at definition replacement boundary while retaining unrelated author properties. New selected fitting record remains authoritative for native, PCF, UXML and MTO. SR→LR→SR actual pinned source; selected-only and undo confirmed.
- [x] F03: typed-first fitting/support host acquisition. Use the same screen-space hit test even with a pre-entered station until host is valid; preserve a selected host while typed. Pointer commit no longer enters accidental 1 mm model fallback; explicit coordinate entry retains separate existing behavior. One undo step, no mutation when invalid station.
- [x] Hosted engineering gate source helper extraction (600-line gate; no weakening the gate).
- [ ] Final exact-head hosted runtime/browser qualification. Hosted Pages deployment is not authorized; workflow should be skipped/preview-only for PR.
- [ ] Owner review and approval separate from coding. No full industrial/commercial claim.

## Results (local cloud)
50/50 targeted native tests, including existing roundtrip, part change and place on pipe tests and size gate. Pinned PipeComponentData 85e2c1ae0c49703ebbe3e23ae42942852d24ba7d, nine source family files, 13,022 source rows. Offline packed site 69 files, actual Chromium 147.0.7727.0 browser.

F01 seven browser input cases: tee-only, before pipe, after pipe, two centers, distinct first center, unknown-only, isolated OLET. Every source-only record retained original raw order with zero physical anchors, visible hold warnings, actual native save/reopen and repeated PCF export; OLET preserved DN150/DN50 and 2BW. Native independent quantities all null for held source, no fake geometry. Standard single-center positive and conventional control roundtrips passed. PCF unknown source records remain unresolved warnings not download blockers.

F02 independent source fixture two SR elbows: selected first changed to LR, source ID FITTING|ELBOW_90|NPS4|SCH40|METRIC in actual browser PCF, second unchanged and undo verified. Native forward/reverse test includes PCF, UXML and MTO record ID/source and original model on undo. Prepared fixture is revision testing, not cold authoring.

F03 actual blank pipe valve browser: hover first and typed first, exact distance, 447.6 mm assembly, whole undo, invalid 99,999 mm station refused atomically. Two projected elevations typed-first acquired correct low/high pipe, 1,200 mm station and other host unchanged. All six fitting tool families (tee, reducer, flange, support, elbow, valve) found and placed on their intended host in browser controls. Full views replay passed from above, front, isometric and solid 3D. Initial 2× DPR optional screenshot timed out after both elevation controls succeeded; same full-view journey without screenshots passed.

## Scope boundaries / falsifiers
Audit examples from owner-provided or previously qualified sources, plus explicit compact synthetic boundary controls. No copyright/source material added outside authorized repository. Unknown unsupported geometry does not count as physically evaluated; hold and warning are explicit. Native serialized source record may be re-exported to PCF; full UXML format interchange for unsupported raw PCF is not asserted. No commercial E3D equivalence, no new engineering release.

CI: first exact remote 28f06fe tree had 602-line viewer module failure; extracted status helper into PCF project module, reran local gate success without changing gate. Second remote 199a89d tree fixed Phase Gates; additional browser controls included in final candidate. See PR #132 exact-head checks, not previous head as replacement.
