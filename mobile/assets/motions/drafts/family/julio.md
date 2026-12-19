# JULIO motion draft

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
Nacional, 2006, entry **JULIO**, printed page **137**, PDF page **189**, section
*Tiempo — Meses del año*
([Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=189)),
the **L** configuration in Annex 3 (*Alfabeto manual*), printed page **573**,
PDF page **625**, and the two owner-supplied reference stills from 2026-12-18.
Local reference:
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.

INSOR describes **JULIO** as:
> *La mano en ‘L’ apoya el borde interno del dedo índice a un lado de la nariz e
> inmediatamente se mueve hacia adelante hasta quedar con la palma hacia adelante.*

Following INSOR and the owner's reference stills:
- **Start pose (`0–333 ms`):** The right hand starts directly in a compact
  GLB-posed **‘L’** (`0.76` palm scale, keeping `DEF-thumb.01.R` naturally
  anchored in the palm) with the palm facing forward, the horizontal thumb
  below the chin, the elbow angled out to the right, and the inward-tilted index
  finger resting beside the right side of the nose (`DEF-nose.R`).
- **Forward extension (`333–800 ms`):** The right hand extends straight forward
  (`-Z`) and slightly outward at face height, straightening the index finger
  upright while keeping the palm facing forward (`800–1200 ms` hold), with palm
  scale increasing smoothly from `0.76` to `0.92`.
- The left arm rests relaxed below the hip and uncaptured face landmarks stay
  zero.

Regenerate from `mobile/`:

```sh
node tools/generate-julio-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=JULIO&draft=1>

This draft is **not** approved, promoted to `mobile/assets/motions/`, or
published to Firebase.
