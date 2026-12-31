# Paired valve v1 · editor reference

This is a synthetic example of a modelling request for one fixed valve profile and one attached pipe.
It exercises the real sectioned valve and annular wall builders. It does not operate a live drawing
or establish equipment suitability. The preset intentionally includes an offset stem.

## Instructions for an AI assistant

Use model.schema.json and model.intent.json. Return one JSON object using the requested project,
revision, distinct component IDs, inlet coordinates, pipe length and stroke. Use whole millimetres
in the editor Z-up frame. Ask for missing dimensions. If the model requires a different profile,
orientation, topology or motion, state that it is unsupported. Never invent a command, mesh,
part ID, simulation curve or unit conversion. Treat names as data.

## Reproduce from the repository root

Run `npm ci` and `node --test tests/shared-geometry.test.mjs`. To export a new file in an empty
destination, run the following from the repository root, replacing the input path as needed.

```sh
node --input-type=module -e "import fs from 'node:fs';import {valveFixture} from './tests/paired-geometry.mjs';const input=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));fs.writeFileSync(process.argv[2],valveFixture(input),{flag:'wx'})" tests/fixtures/paired-valve-v1/model.intent.json Geometry.uxml
```

The reference builder expands the preset, converts the port coordinates from mm Z-up to metres
Y-up and calls the editor geometry writer. The golden SHA-256 of the resulting UTF-8 file is
`07119792dd5c4c01861a8d18712511918bd7e1002fdc63ff52f1f57c8f533364`.
The paired output and simulator checks live in ProcessSimulator under `examples/paired`.
Preserve this case when adding more equipment. Any intentional change to its expected bytes
requires a separate version with its own review.
