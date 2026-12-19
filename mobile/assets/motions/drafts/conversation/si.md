# SÍ motion draft

The movement follows Instituto Nacional para Sordos (INSOR) and Instituto
Caro y Cuervo, *Diccionario básico de la Lengua de Señas Colombiana*,
Ministerio de Educación Nacional, 2006, entry **SÍ**, printed page **458**,
PDF page **510**. See the
[dictionary reference](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=510).

INSOR documents two forms for **SÍ**:

1. *"La mano cerrada con la palma hacia adelante se flexiona hacia abajo varias
   veces."*
2. *"(Gesto natural) La cabeza se mueve de arriba hacia abajo, varias veces."*

Following the owner's selection to combine the manual sign and the natural head
nod:

- The right hand closes into a compact fist (`rigRightHandShape: "fist"`,
  `rigRightPalmScaleMin: 1.08`, with landmarks calibrated from
  `family/abuela.authoring.json`) raised beside the right cheek/shoulder with
  the palm facing forward toward the viewer.
- After a brief 167 ms upright hold, the wrist flexes forward and downward
  (`62°`) and returns three times over 1500 ms (46 frames at 30 FPS),
  accompanied by three synchronized affirmative head nods (`headOrientation.pitch`
  peaking at `0.18 rad`).
- The left arm rests relaxed beside the left hip throughout; all uncaptured
  `face` landmarks remain zero.

Regenerate from `mobile/` with:

```sh
node tools/generate-si-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=S%C3%8D&draft=1>

## Firebase publication — 2026-12-17

The owner visually approved the avatar draft and authorized Firebase
publication on December 17, 2026. The approved copy at `../../sí.motion.json`
was published to `vozual-lsc-prod` in immutable JSON release
`signJsonReleases/lsc-co-json-v79` (pointer `signJsonReleasePointers/lsc-co`),
alongside **NO**, bringing the active release to **46 signs and 53 phrases**.

- Reviewed `speechAliases`: `SÍ`, `sí`, `si`.
- Added owner-approved recommended phrases:
  - `lsc-co-si-yo-quiero-aprender` — “Sí, yo quiero aprender.” (`SÍ → YO → QUERER → APRENDER`).
  - `lsc-co-si-ahora-entiendo-bien` — “Sí, ahora entiendo bien.” (`SÍ → AHORA → ENTENDER → BIEN`).
- Backup cadence after publication: `14/20` (`signsSinceBackup: 14`).
