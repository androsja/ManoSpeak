# OYENTE motion review draft

Source: INSOR / Ministerio de Educación Nacional, *Diccionario básico de la Lengua de Señas Colombiana*, printed page 469, PDF page 521, `docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
Secondary reference: *Diccionario LSC SignWriting 2023*, printed page 96, PDF page 110, `docs/references/lsc-manuals/diccionario-lsc-signwriting-2023.pdf`.

The source describes the right hand in the `1` handshape touching the ear with the fingertip of the index finger, then joining the thumb and index pads (`F`/OK shape) while moving outward in an undulatory wave with middle, ring, and pinky fingers extended.

Draft status: generated procedurally from `oyente.authoring.json` and awaiting owner visual approval.

Rebuild from `mobile/` with:

```bash
node tools/generate-oyente-motion-draft.cjs
```

Preview at:

```text
http://127.0.0.1:4175/hand-pose-reference?gloss=OYENTE&draft=1
```
