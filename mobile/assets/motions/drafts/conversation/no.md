# NO motion draft

The movement follows Instituto Nacional para Sordos (INSOR) and Instituto
Caro y Cuervo, *Diccionario básico de la Lengua de Señas Colombiana*,
Ministerio de Educación Nacional, 2006, entry **NO**, printed page **452**,
PDF page **504**
([dictionary reference](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=504)),
and the lexical entries for **no** in the *Diccionario LSC SignWriting* (2023),
printed page **89**, PDF page **103**.

INSOR documents the lexical manual form and natural head movement:

1. *"La mano en ‘V’, pero con el pulgar enfrentado a los dos dedos y las puntas
   de estos hacia adelante, une las yemas de los tres dedos."*
2. *(Acepción 3)* *"(Gesto natural) La cabeza gira de un lado a otro, repetidas
   veces."*

Following the owner's selection of the lexical 3-finger pinch form paired with
the natural side-to-side head shake, refined against the owner's 2026-12-17
reference photograph:

- The right hand is raised in front of the right shoulder at `1.18` palm scale
  (`rigRightPalmScaleMin: 1.18`, `rigRightPalmScaleMax: 1.18`, calibrated from
  `family/abuela.authoring.json`) so the fingers read clearly near the viewer,
  with ring and pinky folded neatly into the palm (`foldedFingerJointAngles:
  [92, 102, 68]`).
- The index and middle fingers open into a natural upright-forward `'V'` while
  the thumb extends forward and medially, then snap closed onto the thumb pad
  three times across 1600 ms (49 frames at 30 FPS), preserving exact calibrated
  phalanx lengths.
- The head shakes gently side to side (`headOrientation.yaw` alternating between
  `±0.18 rad` and `±0.16 rad`) with rounded lips (`mouthPucker: 0.4`,
  `mouthOpening: 0.32`) matching INSOR's illustration and the owner's photo.
- The left arm rests relaxed beside the left hip throughout; all uncaptured
  `face` landmarks remain zero.

Regenerate from `mobile/` with:

```sh
node tools/generate-no-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=NO&draft=1>

## Firebase publication — 2026-12-17

The owner visually approved the avatar draft (refined against the 2026-12-17
reference photo) and authorized Firebase publication on December 17, 2026. The
approved copy at `../../no.motion.json` was published to `vozual-lsc-prod` in
immutable JSON release `signJsonReleases/lsc-co-json-v79` (pointer
`signJsonReleasePointers/lsc-co`), alongside **SÍ**, bringing the active release
to **46 signs and 53 phrases**.

- Reviewed `speechAliases`: `NO`, `no`.
- Added owner-approved recommended phrases:
  - `lsc-co-no-gracias-yo-estoy-bien` — “No, gracias, yo estoy bien.” (`NO → GRACIAS → YO → BIEN`).
  - `lsc-co-no-gracias-despues-quiero-comer` — “No, gracias, después quiero comer.” (`NO → GRACIAS → DESPUÉS → YO → QUERER → COMER`).
- Backup cadence after publication: `14/20` (`signsSinceBackup: 14`).
