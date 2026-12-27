# CAD-F06 — drawing quantity and structural exchange reconciliation

Baseline: b224fc8a44ebf58586d88069e142c71bc365025f (stacked draft). No merge or deployment.

## Independent audit witness
Prior owner-authorized CAD-AUD-01-T07-Steel-Evidence.zip SHA-256
4fc9bd3e231d33eb0d08e7e73b316ddc8b20afab130989c9527e3d398914604d.
No original project source files committed. Replay exact RUN-ST/frame.uxml
against RUN-ST/steel-members.csv and ST-cutback-oracle.json:

| mark | authored cut mm | old drawing cut mm | corrected drawing cut mm | kg/m |
|---|---:|---:|---:|---:|
| C-01 | 4500 | 4500 | 4500 | 46.1 |
| B-01 | 5750 | 5750 | 5750 | 31.1 |
| BR-01 | 7500 | 7375.2 | 7500 | 31.1 |

Native authored route contract omits default zero setbacks; the author take-off nevertheless uses zero.
Plan Studio inferred 111.8 + 13 mm at BR-01 ends, causing 124.8 mm lost and about 3.881 kg
(the prior report rounded to 125 mm). Corrected authored total is exactly 17.750 m and 619.525 kg
versus old 17.625 m and 615.644 kg. Native marker requires route-engine, ROUTE_ID, member SEGMENT_ID
and catalogue identity, not arbitrary absent source fields. Explicit raw setbacks/physical cut stay intact.
Existing standard connection drawings remain provisional, never fabrication approval. Legacy rich snapshots
with native-cut conflict are separately labelled provisional, not silently promoted.

Actual drawing quantity group basis now separates authored cut, workpoint estimate, provisional inferred
cut, and held missing/invalid. Member IDs identify the basis. Zero, negative, or invalid cut is held
and excluded; missing cut is separately held. No fallback of invalid cut to workpoint. Partial generic
setback data is held rather than treated as explicit zero. Subtotal identifies authored, provisional
and held quantities. Snapshot includes quantity authority and split where computed; preset-only
summary has no fabricated authority split. Existing explicit drawing-choice adjustment is provisional.

## Rich source envelope
The native adapter formerly skipped eight enriched structural sections. Retain their markup tokens in
Header.engineeringStructuralSource, status SOURCE_ONLY_UNQUALIFIED. They are inert, not live analysis,
MTO, connection or fabrication authority. Export warns and keeps the existing supported v1 model editable.
No claim of v2.1 active semantic support. The envelope contains original attribute markup and ordering
but does not claim exact whole-file bytes (whitespace, comments, unexpected character data not preserved;
character data omission flagged). Retain original source separately for full rollback. Rich source scope:
ConnectionTemplates, Connections, DrawingContract, GridSystem, HoldLedger, MtoSnapshot, Nodes, SectionCatalog.
Headers survive native save and editable export; geometry edit cannot refresh source-only evidence.
Repeated rich imports retaining a prior envelope keep prior evidence explicitly. Existing source header
metadata stays as provenance. No source-only rows inserted into v1 active sections.

## Evidence and limitations
Falsifiers include 200 mm × 31.1 kg/m; setbacks 150+49 = 1 mm / 0.0311 kg;
150+50 and 150+70 held/excluded; missing, null, zero and negative cuts distinct.
Targeted native tests include both text/blob readers and editable export after coordinate revision.
Actual audit source replay records generated outside repo in authorized audit workspace.
Source-only records are not executable structural data, nor a replacement for the rich original.
No licensed CAD/STAAD use, no claim of fabrication readiness or external engineering qualification.
