# FEBRERO motion draft

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
Nacional, 2006, entry **FEBRERO**, printed page **135**, PDF page **187**, section
*Tiempo — Meses del año*
([Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=187)),
the **F** configuration in Annex 3 (*Alfabeto manual*), printed page **573**,
PDF page **625**, and the two owner-supplied reference frames provided on
2026-12-02. Local file:
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.

INSOR describes **FEBRERO** as:
> *(La ‘F’, letra inicial de la palabra) La mano en ‘F’ realiza movimientos cortos
> hacia los lados.*

Following the owner's reference frames and INSOR:
- The right hand holds the LSC **‘F’** handshape beside the lower face at
  native `1.0` palm scale: extended upright index finger, curled
  middle/ring/pinky fingers, and thumb resting upright against the front-radial
  side of the index base.
- The palm faces **continuously forward** toward the viewer without axial
  rotation on its own axis (`wristYaw = 0`, `forearmAxialRollDegrees = 0`).
- After a 200 ms centered hold, the wrist translates horizontally side-to-side
  (`x` sweeping smoothly between `0.245` and `0.325` across three cycles) with a
  subtle frontal-plane elbow pendulum tilt (`-7°` outward to `+4°` inward),
  while the left arm rests relaxed below the hip.
- Uncaptured face landmarks remain zero.

Regenerate from `mobile/`:

```sh
node tools/generate-febrero-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=FEBRERO&draft=1>

This draft is **not** approved, promoted to `mobile/assets/motions/`, or
published to Firebase.
