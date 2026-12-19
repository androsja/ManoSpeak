# TÍO motion draft

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
Nacional, 2006, entry **TÍO**, printed page **216**, PDF page **268**, section
*Sociedad — Familia y relaciones personales*.
Local file:
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`
([Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=268)).

INSOR describes **TÍO** as:
> *La mano en ‘1’ con la palma hacia adentro toca con la yema del índice, varias
> veces, la punta del índice de la mano contraria, que también se encuentra en
> ‘1’ y ligeramente inclinada.*

This procedural draft authors both hands in configuration `'1'` (index finger
extended, middle/ring/pinky curled into the palm, thumb folded across the
middle finger) starting from relaxed rest beside the hips. At mid-upper chest
height, the non-dominant left hand stays steady with its index angled slightly
upward toward the midline while the dominant right hand turns palm inward and
taps down-and-inward with the palmar pad (*yema*) of its index finger onto the
left index tip three times, then both arms return smoothly to rest.

All timing, chest clearance, wrist coordinates, tap amplitude, and gentle
resting smile are procedural draft parameters awaiting owner visual review.
Uncaptured face landmarks stay zero; no face contact anchor is used.

Regenerate from `mobile/`:

```sh
node tools/generate-tio-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=T%C3%8DO&draft=1>

## Owner approval and promotion

On December 2, 2026, the owner explicitly requested Firebase publication of
this saved TÍO draft. `ownerApproval` in the recipe records the timestamp and
scope. The approved `../../tío.motion.json` preserves the draft's frames and
avatar profile exactly. The draft itself remains marked `draft` for
deterministic regeneration; the approval record supersedes the pending-review
notes above for the promoted revision.

The release catalog includes the aliases `tío`, `tio`, `tíos`, and `tios`.
This is project-owner approval, not professional linguistic certification.
Publication uses the standard `publish:sign` command; its release and
verification result are recorded below once complete.

## Firebase publication — December 2, 2026

Published and verified in project `vozual-lsc-prod` as immutable JSON release
`signJsonReleases/lsc-co-json-v67`, with the active LSC pointer selecting v67
at the end of the standard command. It contains **35 signs and 32 phrases**.
All 34 previous signs, including the approved HERMANO from v66, retain their
motion/profile hashes and aliases; all existing phrases are unchanged.
Reviewed TÍO aliases are `TÍO`, `tío`, `tio`, `tíos`, and `tios`.

Validation passed: published-sign build, avatar audit, release-asset checks,
1,039 Jest tests with one skipped across 121 suites, TypeScript, and ESLint
(zero errors, 79 existing warnings). All uploaded JSON and fallback chunks
were verified before activation, followed by active-pointer and TÍO readback.
The resulting backup cadence is 2/20 changed or new signs since the most
recent backup checkpoint.

Evidence is outside the repository at
`../Vozual-Firebase-Backups/vozual-lsc-prod/publication-staging/run-Pbq3Qs/`.
Install TÍO in the device's library before checking voice playback; local
authoring files alone do not install a sign on a user's device.
