# SORDO motion review draft

Source: INSOR / Ministerio de Educación Nacional, *Diccionario básico de la
Lengua de Señas Colombiana*, printed page 470, PDF page 522,
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
The source describes a hand in the 1 shape touching the ear with the pad of
the index finger, then touching the mouth or chin. This draft uses the chin
variant. The trajectory joins the positions derived from source frames 6 and 33.
The hand and forearm move away from the ear together before approaching the
chin. The index stays extended and the thumb rests against the folded fingers.
The wrist roll and position edits ease into the final pose. Chin alignment
ramps in gradually and reaches full weight at draft frame 27.

The project owner approved this revision for publication after reviewing the
local preview. The generated draft remains reproducible from the preserved
capture. The release copy records the approval in its publication metadata.

Rebuild from `mobile/` with:

```bash
node tools/generate-sordo-motion-draft.cjs
```

Preview at:

```text
http://127.0.0.1:4175/hand-pose-reference?gloss=SORDO&draft=1
```
