# MARZO motion draft

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
Nacional, 2006, entry **MARZO**, printed page **136**, PDF page **188**, section
*Tiempo — Meses del año*
([Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=188)),
the **Z** configuration in Annex 3 (*Alfabeto manual*), printed page **573**,
PDF page **625**, and *Diccionario LSC SignWriting 2023*, printed page **81**,
PDF page **95** (`marzo`). Local references:
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf` and
`docs/references/lsc-manuals/diccionario-lsc-signwriting-2023.pdf`.

INSOR describes **MARZO** as:
> *Se realiza la ‘Z’ del alfabeto manual.*

This procedural draft authors the right hand rising smoothly from relaxed rest
beside the hip to eye/forehead level in front of the face while forming LSC
**‘Z’** (index and middle fingers extended straight together, ring and pinky
curled into the palm, and thumb folded across the ring finger with the palm
facing forward), tracing the three sharp strokes of a large letter **Z** across
the full face from the signer's perspective (`top-right → top-left → bottom-right → bottom-left` from the
viewer's perspective) with brief vertex holds, and returning smoothly to rest.
The left arm stays relaxed below the hip and uncaptured face landmarks stay
zero.

Regenerate from `mobile/`:

```sh
node tools/generate-marzo-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=MARZO&draft=1>

## Owner approval and promotion

On December 2, 2026, the project owner visually approved this face-centered
MARZO preview (`"es perfecto"`) and explicitly requested Firebase publication
(`"subela"`). `ownerApproval` in `marzo.authoring.json` records the timestamp and
scope. The promoted `../../marzo.motion.json` preserves the draft's frames and
avatar profile identically. The draft itself remains marked `draft` for
deterministic regeneration; the approval record supersedes the draft status for
the promoted revision.

The release catalog includes the speech alias `marzo`. This is project-owner
approval, not professional linguistic certification. Publication uses the standard
`publish:sign` command; its release and verification result are recorded below
once complete.
