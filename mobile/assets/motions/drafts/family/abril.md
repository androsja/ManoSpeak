# ABRIL motion draft

References:
- Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
  *Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
  Nacional, 2006, **ABRIL**, printed page **136**, PDF page **188**, section
  *Tiempo — Meses del año*.
  [Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=188).
- *Diccionario LSC SignWriting 2023*, **Jesús** (cross-referenced by INSOR p. 136),
  printed page **69**, PDF page **83** (`docs/references/lsc-manuals/diccionario-lsc-signwriting-2023.pdf`).
- Owner-supplied reference stills (2026-12-18) showing both hands upright in
  configuration **5** with thumb, index, ring, and pinky extended upright while only
  the middle finger bends inward (~85°) to touch the opposite palm.

The draft performs two alternating right-left cycles (four taps at `500 ms`,
`900 ms`, `1300 ms`, and `1700 ms`) at native `1.0` palm scale.

Regenerate from `mobile/` with:

```sh
node tools/generate-abril-motion-draft.cjs
```

Preview locally after starting `npm --prefix mobile run pose:reference`:

<http://127.0.0.1:4175/hand-pose-reference?gloss=ABRIL&draft=1>

This motion is a draft awaiting owner visual review. It has not been promoted to
`mobile/assets/motions/` or published to Firebase.
