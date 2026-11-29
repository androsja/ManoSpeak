# COMO ESTAS authoring review

Source: INSOR / Ministerio de Educacion Nacional, *Diccionario basico de la
lengua de senas colombiana*, printed page 488, PDF page 540,
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
The source entry is **¿CÓMO-ESTÁ?** and includes the greeting “¿cómo estás?”.

Both hands use configuration 5. Following owner visual review (`2026-11-28`),
both hands start in a relaxed, symmetric open `'5'` pose in front of the torso
with gently curved fingers pointing downward-forward and palms toward the body,
rise cheerfully to shoulder/collarbone height (wrist y: `0.92 -> 0.66 -> 0.94`, 70% of the peak-elevation span) as they supinate naturally (palms turning
inward toward each other with thumbs upward) to convey cheerful energy and closeness,
and settle cleanly down into the final question pose with palms up, fingers
forward, raised shoulders, lifted brows, and a bright smile (`1667 ms` / `51`
frames at `30 FPS`). The sign concludes directly in that question pose (frames
`39–50`) without rotating back to the initial fingers-down
state, leaving phrase continuation and `IDLE` return to the runtime.

The project owner visually approved this revision and requested Firebase
publication on `2026-11-28`; the approved publication copy is
`../../¿cómo estás?.motion.json`, included in `../../published_signs.json` and
published in Firebase JSON release `lsc-co-json-v52` with reviewed speech
aliases `¿CÓMO ESTÁS?`, `cómo estás`, `como estas`, and `¿cómo estás?`. The
editable files in this `drafts/courtesy/` directory retain draft status.

Rebuild with `node tools/generate-como-estas-motion-draft.cjs` from `mobile/`.
Preview at
`http://127.0.0.1:4175/hand-pose-reference?gloss=%C2%BFC%C3%93MO%20EST%C3%81S%3F&draft=1`.

The editable authoring files remain drafts. The approved publication copy and
its review metadata live outside this directory; keep the draft status here.

Speech matching treats the complete greeting before the verb alias `como`.
If the greeting is not installed, its words cannot fall back to COMER. An
ambiguous trailing prefix waits briefly for the next recognition update;
`yo como` and `como arroz` retain the eating interpretation. This is explicit
phrase disambiguation, not a general Spanish semantic model.
