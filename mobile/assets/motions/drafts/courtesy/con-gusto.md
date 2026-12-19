# CON GUSTO — authoring reference

This local draft follows the owner's still supplied on December 2, 2026, captioned
“CON GUSTO - MUCHO GUSTO”. The still shows the right hand crossing to the left
upper chest, the four long fingers extended together, the thumb separated, and
the palm facing the chest. The left arm rests at the side. It establishes the
initial handshape and placement, without establishing movement or timing.

The movement reference is Instituto Nacional para Sordos (INSOR) and Instituto
Caro y Cuervo, *Diccionario básico de la Lengua de Señas Colombiana*, Ministerio
de Educación Nacional, 2006, **printed page 488, PDF page 540**, entry
**CON-MUCHO-GUSTO**, under *Sociedad — Lenguaje y comunicación — Fórmulas de
cortesía*. The repository copy is
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
[Original PDF, page 540](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=540).
The illustrated entry describes an open hand moving from the chest forward,
turning palm up, with a slight head inclination.

`con-gusto.authoring.json` keeps the photo's chest pose at 500–700 ms, carries
the hand forward while turning the palm upward at 700–1400 ms, holds the finish
until 1700 ms, and returns to rest by 2300 ms. The motion has 73 frames at 30 FPS
over 2400 ms. Body coordinates, timing, chest clearance and the gentle smile
are authored choices awaiting owner review. The head inclination is procedural;
all 468 uncaptured face landmarks remain zero, and the smile uses the existing
avatar profile controls. The left hand landmark block remains inactive.

Draft speech aliases are “con gusto” and “con mucho gusto”. The caption alone
does not establish the introduction “mucho gusto” or approve “de nada” as an
alias. No alias has been published or linguistically approved.

Regenerate from `mobile/`:

```bash
node tools/generate-con-gusto-motion-draft.cjs
```

Start `npm run pose:reference`, then open
<http://127.0.0.1:4175/hand-pose-reference?gloss=CON%20GUSTO&draft=1>.
Review the chest placement, outward movement, palm turn, fingers, head and
expression before approving the sign. No release assets or Firebase data are
changed by generating or previewing this draft.

The project owner visually approved the preview and explicitly authorized
Firebase publication on December 2, 2026, requesting no backup for this upload.
The approved copy is `../../con gusto.motion.json`; its frames and avatar
profile match the reviewed draft. The linguistic catalog records owner approval
and the aliases “con gusto” and “con mucho gusto”. The editable draft retains
draft status for reproducible authoring.

Published through `npm --prefix mobile run publish:sign -- "CON GUSTO"` in
Firebase project `vozual-lsc-prod`, immutable JSON release **lsc-co-json-v65**,
on December 2, 2026. The active release contains **33 signs and 32 phrases**.
The publisher preserved all 32 previous signs and all phrases, verified the
uploaded JSON and fallback chunks before activation, then verified the active
pointer and downloaded JSON. The complete gate passed: 118 Jest suites,
1,014 passing tests and one skipped test, asset checks, typecheck and lint
(existing warnings, no errors).

No backup was created. The publication counter advanced from 2 to **3 of 20**.
Publication evidence is stored outside the repository under
`../Vozual-Firebase-Backups/vozual-lsc-prod/publication-staging/run-tgHc5k/`.
