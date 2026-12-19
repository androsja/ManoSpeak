# HERMANO motion draft

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario basico de la Lengua de Senas Colombiana*, Ministerio de Educacion
Nacional, 2006, entry HERMANO, printed page **208**, PDF page **260**.
The local reference is
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
[Original reference PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=260).

The reference describes both hands in configuration 1, palms down and index
fingers directed forward. The adjacent index fingers repeatedly approach and
separate. The draft uses three bilateral approaches at lower chest height;
both index fingers remain extended and the other fingers remain folded.
After reviewing the first preview, the owner requested a small downward hand
tilt to make the finger configuration legible from the frontal camera. The
recipe applies a 10-degree rotation to each hand's forward/palm basis, keeping
the wrist/elbow paths, lateral separation, finger lengths and timing identical.
Each approach preserves a small clearance between the sides of the indices,
without crossing them or pointing toward each other. This timing and avatar
placement are procedural approximations requiring owner review.

The editable recipe is `hermano.authoring.json`. Its hand geometry and
constant finger-joint controls are shared by both hands through mirrored
landmarks. Uncaptured face landmarks remain zero; a mild neutral smile is
carried by the avatar profile. No face contact or legacy mouth anchor is used.

Regenerate from the repository root:

```sh
node mobile/tools/generate-hermano-motion-draft.cjs
```

Start `npm --prefix mobile run pose:reference` and open:

<http://127.0.0.1:4175/hand-pose-reference?gloss=HERMANO&draft=1>

Use **EJECUTAR SEÑA** to play the complete movement. Review index extension,
thumb closure, palm direction, bilateral contact clearance, and repetition
timing. The older `mobile/assets/motions/hermano.motion.json` is a separate
legacy capture, now superseded by the owner-approved procedural motion. A copy
of that earlier capture remains in the full Firebase project backup captured
before this sign was authored; a scratch copy is also kept in
`tmp/hermano-reference/previous-legacy.motion.json`.

## Owner approval and promotion

The owner approved the final preview including the 10-degree downward hand
tilt and explicitly requested Firebase publication on December 2, 2026. The
recipe's `ownerApproval` records the exact timestamp and scope. The approved
`../../hermano.motion.json` preserves every reviewed frame and the complete
avatar profile; only approval metadata and the description differ. The draft
itself remains marked `draft` for deterministic regeneration.

The local release catalog now includes HERMANO with the reviewed speech aliases
`hermano` and `hermanos`. Owner visual approval does not claim professional
linguistic certification. Firebase publication uses the standard
`npm --prefix mobile run publish:sign -- "HERMANO"` command; its result and
immutable release ID are recorded below after verification.

## Firebase publication — December 2, 2026

Published and verified in `vozual-lsc-prod` as immutable JSON release
`signJsonReleases/lsc-co-json-v66`, selected by the active LSC pointer at the
end of the command. The release contains 34 signs and 32 phrases. The other
33 live motions and all existing phrases were retained unchanged. Reviewed
aliases are `HERMANO`, `hermano`, and `hermanos`.

The standard publication gate passed: 1,028 tests passed and one skipped
across 120 suites, TypeScript, ESLint (zero errors, 79 existing warnings),
published-sign build, avatar audit, and release-asset verification. Every
uploaded JSON and fallback chunk was verified before activation; HERMANO and
the active pointer were verified again afterward. Publication evidence is
stored outside the repository under
`../Vozual-Firebase-Backups/vozual-lsc-prod/publication-staging/run-1U4FbA/`.
The backup cadence advanced to 1/20 changed or new signs since the most recent
backup checkpoint. Future releases may supersede v66 while retaining HERMANO.

The subsequent TÍO publication activated `lsc-co-json-v67` with 35 signs and
32 phrases, retaining HERMANO's verified motion, profile, and aliases unchanged.
