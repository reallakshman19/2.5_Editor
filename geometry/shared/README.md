# Shared geometry v1

The editor owns mesh.mjs and its declarations. Both are plain ES modules with no renderer dependency.
The simulator vendors a byte-identical copy under src/contracts/shared. Update both files together
and verify against the recorded editor commit. Geometry is local indexed triangles and a column-major
affine rest matrix in Y-up metres. buildPart bakes the linear transform, corrects winding on reflection
and returns translation separately. Apply translation exactly once. The source asset stays unchanged.
Run node --test tests/shared-geometry.test.mjs from the editor root.
