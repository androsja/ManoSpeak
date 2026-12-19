# ¿CÓMO? authoring review

Source: INSOR / Ministerio de Educación Nacional, *Diccionario básico de la
Lengua de Señas Colombiana*, printed page 479, PDF page 531,
`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.
The entry defines **¿CÓMO?** as “De qué modo o manera ocurre una cosa” and
describes two open “5” hands that turn outward from fingertips-down, palms-back
to fingertips-forward, palms-up. The shoulders and eyebrows rise.

The source does not specify a precise hand location or timing. This procedural
draft places both hands in front of the chest and uses a 1.2 second rotation so
the owner can review the pose and timing in the avatar preview. Those are
authoring choices, not claims from the dictionary.

The separate fixed expression **¿CÓMO ESTÁS?** remains its approved greeting
sign. Voice matching reserves an interrogative “cómo” before “haces” for the
new question-word sign; the unaccented standalone “como” continues to match
**COMER** when context does not distinguish the meanings. The new sign remains
a draft and must not be promoted or published until its avatar preview receives
owner approval.

The currently published sign manifest does not contain **HACER**. After this
question-word sign is approved, **¿cómo haces?** can only render as a complete
spoken sequence once the **HACER** motion and vocabulary are also approved,
published, and installed.

Rebuild from `mobile/` with:

```bash
node tools/generate-como-motion-draft.cjs
```

Preview at:

```text
http://127.0.0.1:4175/hand-pose-reference?gloss=%C2%BFC%C3%93MO%3F&draft=1
```
