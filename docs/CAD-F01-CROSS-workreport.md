# CAD-F01 CROSS follow-on
27 Dec 2026. Authorized owner decision: fix CROSS first, then requalify draft PR #132. Protected previous qualified head 49d3b899e52cbfa74001398272a5e26e14ec1c48 / 0b28b07b43edc0d1636bdcfe6334f6991ccd86b5. No merge, deployment or solver-default changes.

## Root cause / engineering contract
[PTC's ISOGEN cross example](https://support.ptc.com/help/creo/creo_pma/r13/usascii/piping/piping/Example__ISOGEN_Identifiers_on_a_Component__Non_.html) identifies both branch ports and center, and [component information documentation](https://support.ptc.com/help/creo/creo_pma/r12/usascii/piping/piping/Creating_Pipe_Component_Information__Spec-Driven.html) identifies coordinate, nominal size and end form fields. Exact prior normalizer classified CROSS as physical while BRANCH2-POINT was only raw attribute, no fourth typed port or warning. New independent distinction/hold falsifiers failed on prior code. The canonical topology and renderer currently provide only one branch role and generic CROSS proxy; pretending to render or connect a physical cross would incorrectly credit incomplete geometry. Chosen bounded correction: preserve all four typed **source** port records (mm coordinates, nominal bore, suffix/form, attached token, source line order), retain original ordered PCF block, and classify CROSS or additional branch rows as source-only / explicit engineering hold. No fabricated fourth physical anchor, no false topology or MTO quantity, no silent dropped row. Incomplete/malformed/duplicate source ports explicitly warned, with raw rows retained. A normal three-port TEE remains physical. Full editable four-port topology, rendering and analysis are separate, unqualified implementation scope, not claimed by this correction.

## Work queue
- [x] Confirm exact head and source format, reproduce new failing tests.
- [x] Source parser: safe source-only classification and typed source port evidence, preserve original PCF order for export; separate from canonical anchors.
- [x] Native controls: complete distinct fourth port, mixed source/bystander, inch units and attached token, missing/malformed/duplicate port, unexpected second branch on TEE and ordinary positive TEE. 9/9 dedicated tests after fix; original two new hold tests failed before fix.
- [ ] Actual browser file-input import, native save/reopen and PCF export/re-export for four additional cases and seven prior cases. Verify typed source rows and zero anchors, warning on each.
- [x] Broader previous 50 native target tests plus three new tests: 53/53 passed, including architecture gate.
- [ ] Exact final hosted qualification. Keep prior F02/F03 scope and previous browser tests.
- [ ] Owner review separate from qualification; no deploy or merge.

## Acceptance limits
Synthetic independent fixture, not an original plant cross: two run endpoints, unequal second branch variants 80BW at -100mm and 50SW at -125mm; second case mixed with an ordinary pipe. Inch control explicitly maps -5in to -127mm and 2SW to DN50, retaining exact source token. Malformed coordinate remains unresolved, not inferred. Quantity fields null in independent inventory component check. Other pipe unchanged, native source record retains raw/typed rows even after save/reopen. See browser receipts once qualified. No broad commercial or engineering release claim.
