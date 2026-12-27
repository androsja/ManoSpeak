# LSC Sign Interpretation & Authoring Manual

This manual guides agents and developers **every time a new Colombian Sign Language (LSC) sign is researched, authored, or refined** in Vozual. It condenses the grammatical, lexicographic, and non-manual principles from the INSOR / Instituto Caro y Cuervo *Diccionario Básico de la Lengua de Señas Colombiana* (DBLSC, `docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`, printed pp. XXI–LII / PDF pp. 21–52 and Annexes 1–4, printed pp. 565–578 / PDF pp. 617–630) and maps them to Vozual's authoring workflow and runtime capabilities.

> **Linguistic Boundary:** This manual is an authoring guide derived from published INSOR reference material. It does **not** replace visual approval by the owner or regional linguistic validation by Deaf LSC users.

---

## 1. Core Principle: Neutral Citation Form vs. Discourse Form

Dictionary entries show a **neutral (citation) form**, just as a Spanish dictionary lists *comer* rather than *comido* or *saltaríamos*. In real conversation, LSC modifies many signs in space, speed, handedness, handshape, and non-manual markers.

When creating a new sign in Vozual:
- Author the **neutral canonical gloss** (never create separate clips for every Spanish conjugation or person pair such as *me ayudas*, *te ayudo*, *le ayudo*).
- Document **which discourse modifications** the sign can undergo so future grammar/speech-interpretation layers can apply them safely without duplicating clips.
- Record **Spanish equivalents** cleanly in `lsc_linguistic_catalog.json` (`lemmas`, `synonyms`, `forms`) and keep the Spanish phrase distinct from the LSC `glossSequence`.

---

## 2. Step-by-Step Interpretation Checklist for Every New Sign

Before generating a draft (`mobile/assets/motions/drafts/...`), answer these 8 questions in the authoring recipe notes (`<slug>.authoring.json`) and/or review notes:

### A. Entry Identity & Motivation
1. **Is it a single sign, a compound, or a phrase?**
   - **Single sign:** one canonical gloss (may correspond to multiple Spanish words, e.g., `HACE-MUCHO-TIEMPO`).
   - **Compound:** two or more signs whose combined meaning differs from the literal sum **and whose components often drop repetitions or segments** (e.g., `PADRES` = `PAPÁ+MAMÁ` without repeating each part; `MATRIMONIO-CIVIL` = `CASARSE+CORBATA` dropping the neck/head part of `CORBATA`; `ENVIAR` = `METER+LANZAR-OBJETO`; `BUCEO` modifies the direction of a Cali dialect variant of `NADAR`). Treat as its own lexical unit rather than assuming compositional order.
   - **Productive phrase vs. compositional phrase (`3.b`):** some multi-sign expressions keep each sign intact and allow **flexible order** (and may drop the modifier in clear context):
     - **Professions:** `DISCIPLINE + PERSONA` (e.g., `ARQUITECTURA+PERSONA`, `ARTE+PERSONA`).
     - **Commercial places:** `ITEM_SOLD + ALMACÉN` or reversed (e.g., `CAFÉ+ALMACÉN` = *cafetería*, `CARNE+ALMACÉN`, `PASTILLA+ALMACÉN` = *droguería*).
     - Store these as reviewed sequences in `lsc_recommended_phrases.json`, not as fused single motions.
2. **Doublets & homonymous forms:**
   - Check if the same execution maps to different grammatical categories (e.g., `AYUDAR` / `AYUDA`, `SEÑAR` / `SEÑA`) or different meanings resolved by context (e.g., `AQUÍ` vs. `ABAJO`, noted as identical in DBLSC p. XXIX, fn. 6).
   - Do not create cross-sign alias collisions in `speechAliases`; resolve true homographs explicitly (as with `como` → `COMER` vs. `¿CÓMO?`).
3. **Motivation (`racional` — helpful learning cue, not etymology):**
   - **Arbitrary** (e.g., `AMARILLO`, `AZUL`, `GRIS`, `MORADO`),
   - **Iconic / pantomimic / natural gesture** (e.g., `BLANCO`, `NEGRO`, `ROJO`, `COMER/COMIDA`), or
   - **Initialized** from the Spanish manual alphabet (e.g., `VERDE` → “V”, `SEPTIEMBRE` → “S”).

---

### B. Spatial & Demonstrative Behavior (Oviedo's 7 Verb Types + Reference)

Spanish part-of-speech labels (*verb*, *adjective*, *noun*) do **not** always predict LSC spatial behavior (e.g., `SUCIO` and `¿CÓMO-ESTAR?` behave as spatially directed predicates). Classify every new sign against the reference:

| Category | Space / Direction Behavior | DBLSC Examples |
| :--- | :--- | :--- |
| **Pronouns** | Point toward the referent's real/assigned locus (**except** `YO` and `YO-MISMO`, anchored on the chest). | `TÚ`, `ÉL/ELLA`, `NOSOTROS`, `NOSOTROS-DOS` |
| **Demonstrative adverbs** | Point to the referenced location; may require non-manual markers (e.g., `ALLÁ` pairs pointing with torso lean + lip stretch — DBLSC p. XXIX, fn. 7). | `AQUÍ`, `ABAJO`, `ALLÁ`, `ARRIBA` |
| **1. Intransitive → subject (`Σ`)** | Oriented/located relative to the subject. | `DOLER`, `CRECER`, `NO-SABER`, `¿CÓMO-ESTAR?`, `SUCIO`, `MALO`, `OCUPADO`, `TRAER`, `VENIR` |
| **2. Transitive → object (`Ω`)** | Oriented/moved toward the recipient/object (`Ω`). | `NECESITAR`, `BUSCAR`, `CORTAR`, `GRACIAS`, `CON GUSTO`, `HOLA`, `ADIÓS`, `PERDÓN` |
| **3. Transitive → `Σ → Ω`** | Starts at subject (`Σ`) and ends at object (`Ω`). Neutral citation form is `YO → TÚ`. | `AYUDAR/AYUDA`, `DAR`, `PEDIR`, `ENSEÑAR`, `VER`, `NO` (f.1), `SÍ` (f.1) |
| **4. `Σ → Ω` + body contact** | Initial body contact, then `Σ → Ω`. In fluent signing, contact may be dropped (`DECIR`, `PREGUNTAR`, `RESPONDER`, `VER`). | `RESPETAR`, `DECIR`, `PREGUNTAR`, `RESPONDER`, `VER` |
| **5. Reciprocal** | Mutual alternating action between two assigned loci (`Σ ↔ Ω`). | `DISCUTIR`, `COMUNICAR`, `CONFIANZA`, `EMPATAR`, `ENEMIGO` |
| **6. Locative (location `x`)** | Uses metaphor *my body = here*; near body = near signer, far = far. | `CASA`, `MESA`, `LIBRO`, `ABRIR`, `CERRAR`, `BUSCAR` |
| **7. Locative (displacement `x → y`)** | Trajectory and relative distance between source `x` and goal `y`. | `CAMINAR`, `AVIÓN`, `BARCO`, `LLEVAR`, `ASISTIR`, `CAER` |

> **Runtime Note:** Vozual's catalog currently encodes `lsc.verbType` as `none`, `plain`, `directional_review_required`, or `spatial_review_required`. Do not apply automatic runtime trajectory shifts until Deaf-led review approves the spatial model. Record the finer DBLSC subtype above in authoring notes so future grammar work does not have to re-research the sign.

---

### C. Modifiability: Intensity, Quantity, Modality, Aspect

Check whether the new sign accepts any of these productive LSC modifications in discourse (DBLSC pp. XXXVI–XLV / PDF pp. 36–45):

1. **Intensity (`2.b`)**
   - **Larger/tenser signing space** (e.g., `BIEN`, `MAL`, `CALIENTE`, `GRANDE`, `LIBRO`) — usually paired with marked facial expression (wider/narrower eyes, brow furrow or raise, open mouth/teeth).
   - **Speed change** — faster or slower execution (e.g., `COMER`, `APRENDER`, `PREGUNTAR`, `VENIR`).
   - **One-hand → two-hand intensification** — rare, specific signs (notably `BIEN` and `MAL`).
2. **Quantity (`2.c`)**
   - **Numeral incorporation** on time/quantity units: `AÑO`, `DÍA`, `HORA`, `MES`, `MINUTO`, `SEMANA`, `MIL` (e.g., *3 años* alters finger count directly inside `AÑO`).
   - **Spatial plural repetition** on select signs (e.g., `ÁRBOL`, `CASA`, `RÍO`, `SENTARSE`, `NIÑO`).
3. **Modality (`2.d.1`)**
   - **Doubt:** slower, smaller signing space + upward/sideways gaze, head slightly forward, raised shoulders, slightly open mouth (applies to `COMER`, `APRENDER`, `AYUDAR`, `PREGUNTAR`, `GRACIAS`, etc.).
   - **Imperative / order:** shorter, abrupt ending + furrowed brows and direct gaze toward the addressee (applies to `COMER`, `ENTENDER`, `AYUDAR`, `PREGUNTAR`, etc.).
   - **Politeness scale (lexical):** `+ polite: POR-FAVOR + VERB` → `TOCAR + VERB` → `- polite: DEBER + VERB` (DBLSC p. XLII, fn. 10).
4. **Aspect (`2.d.2`, mostly verbal signs)**
   - **Durative:** very slow single execution (for displacement verbs like `CAMINAR`, `AVIÓN`, `VENIR`) **or** slow, wide repetitions (for non-displacement verbs).
   - **Habitual:** shorter, faster repetitions.
   - **Iterative:** neutral repetition **or** `SIGN + REPETIR/OTRA-VEZ + SIGN`.
   - **Terminative:** abrupt final stop.

---

### D. Handshape Labels & Classifiers (`2.e`, DBLSC pp. L–LII)

DBLSC uses 32 handshape labels derived from the manual alphabet and numbers: `A`, `Ab`, `B`, `B°`, `Bb`, `Bc`, `Bd`, `C`, `D`, `F`, `G`, `H`, `I`, `K`, `L`, `M`, `N`, `O`, `Q`, `R`, `T`, `U`, `V`, `Vo`, `W`, `Y`, `Ø`, `1`, `3°`, `4`, `5`, `5°`.
- The diacritic `°` / `o` indicates a **relaxed / slightly flexed** form (e.g., `Vo` is a flexed `V`, used in `SENTARSE`; `5°` is a relaxed/curved `5`).
- Always verify the visual handshape illustration on PDF pp. 51–52 (printed pp. LI–LII) before authoring a sign that cites one of these labels—do **not** guess from the letter alone (e.g., `Ab`, `Bb`, `Bc`, `Bd`, `Ø`).

Some Spanish verbs map to **multiple specific handshapes** depending on the object's shape or entity type (DBLSC pp. XLV–XLVIII / PDF pp. 45–48). Always verify **which exact sense** the neutral sign covers:

- `ABRIR` / `CERRAR`: neutral form covers **hinged doors/windows**, not unscrewing a bottle or opening a book.
- `COMER`: general eating vs. spoon (`B°`) vs. small flat item (`C`/`O`).
- `TOMAR`: cylindrical cup (`Bc`) vs. pitcher (`A`) vs. mug (`CAFÉ`).
- `CAER`, `CAMINAR`, `ENTRAR`, `CHOCAR`: bipedal (`V`) vs. vehicle (`B`) vs. quadruped/insect (`5°`).
- `COGER`, `DAR`, `CORTAR`, `CRECER` (human vs. plant/animal orientation!), `FRENAR`.

If a sign has a **restricted semantic scope**, document that boundary explicitly so speech recognition does not misleadingly animate it for incompatible objects.

---

### E. Flexible Facial, Lip, Body & Optionality Evaluation

Non-manual markers are **linguistic**, not decoration—for example, `ALLÁ` requires torso lean + lip stretch, intensity uses eyes/brows/mouth, doubt uses gaze/head/shoulders/mouth, and commands use furrowed brows + direct gaze. At the same time, **never apply a rigid one-size-fits-all expression**:

- **Neutral / relaxed baseline** when a sign has no marked non-manual requirement.
- **Lips, mouth, teeth, tongue & jaw** *(DBLSC Annex 4, pp. 575–578 / PDF pp. 627–630)*:
  - Mouthing (partial or full), slight or wide vertical opening, or repeated open/close (`HABLAR`, `MAMÁ`).
  - Lip rounding/puckering (`ASPIRADORA`, `LINTERNA`), stretching/spreading (`MENTIROSO`, `EXPERIENCIA`, `ANGOSTO`), pressing (`PESADO`, `AUTORITARIO`), tension (`ALICATE`, `PELIGROSO`), or vibration/trill (`BATIDORA`, `ACELERAR`, `TALADRO`).
  - Teeth visible (`CHISME`, `CELOSO`, `EGOÍSTA`), biting lower lip (`CONEJO`), airflow inhale/exhale (`¡QUÉ ALIVIO!`, `BALLENA`, `BARCO`, `FAX`, `CHIMENEA`), tongue motion (`CULEBRA`, `ANCHO`, `DISCURSO`), or lateral/forward jaw shift (`DESORDENADO`, `INCUMPLIDO`, `DROGADICCIÓN`, `VIEJO`).
- **Eyebrows, forehead & nose:** relaxed, raised (`BONITO`, `GRANDE`, `INTELIGENTE`, `CUIDADO`, `URGENTE`), furrowed/lowered (`BRAVO`, `MALO`, `ODIO`, `¿POR QUÉ?`, `¿QUÉ PASÓ?`), or nose wrinkle/raise (`SUCIO`, `CERDO`).
- **Cheeks:** sucked in (`FLACO`, `DESOCUPADO`), both puffed (`GORDO`, `FURIOSO`, `BARCO`), or single/asymmetric puff (`ENGAÑAR`, `ALMOHADA`).
- **Eyes & gaze:** relaxed, widened, narrowed/squinted (`CIENTÍFICO`, `TIERNO`, `CURIOSO`), blinking (`APAGAR LA LUZ`), closed (`REZAR`, `EXTRAÑAR`, `COBARDE`), or gaze up (`DIOS`), down/side (`ORGULLOSO`), forward (`VENTANA`), or tracking the hand (`ALTO`).
- **Head, shoulders & torso:** nod/bow (`OBEDIENTE`), tilt (`PARECER`, `DEPRIMIDO`, `TIERNO`, `EXTRAÑAR`), shake (`INFIEL`, `TACAÑO`), head back (`DELFÍN`, `JIRAFA`), shoulder raise (`MIEDO`, `¿POR QUÉ?`, `TIERNO`) or drop (`¡QUÉ ALIVIO!`), and torso lean forward/back, sway, or rigid posture (`AMABLE`, `CONFUNDIDO`, `COQUETO`, `DISCOTECA`, `ÉTICA`).
- **Optional vs. obligatory:** explicitly separate **required** markers from **optional/contextual** ones (just as DBLSC notes `BICICLETA`'s torso rock *may be omitted*, `REZAR` *may* tilt the head and close eyes, or `PREGUNTAR` may omit initial body contact in fluent signing).
- **Dynamic timing:** transition smoothly through onset, hold, and release—never snap abruptly or freeze a stiff mask.

**Mapping to current Vozual runtime controls:**
- Currently animatable via `rigHandKeyframes` (`mobile/src/services/AvatarMotionPresentation.ts`):
  - `smile`
  - `mouthPucker`
  - `mouthOpening`
  - `eyeWidening`
  - `browRaise` (positive = raised, negative = lowered/furrowed)
- **Not yet directly animatable** (record in authoring recipe notes so nothing is silently lost): lip stretching/spreading, lip tension/vibration/biting, visible teeth, airflow cues, tongue motion, jaw shift, cheek puff/suck (bilateral or asymmetric), nose wrinkle, eye blink/close/gaze target, head tilt/nod/shake/back/forward lean, shoulder raise/drop, and torso lean/sway/rigidity.

---

## 3. Compact Authoring Note Template

Include a concise note block in each new sign's `<slug>.authoring.json` metadata (or documentation comment):

- **Reference:** exact source, printed page, and PDF page (plus regional review status).
- **Entry type:** `single` | `compound` | `doublet` (plus cross-reference / homonym note if any).
- **Motivation (`racional`):** `arbitrary` | `iconic` | `initialized (<letter>)` — one short phrase.
- **Scope / Classifier caveat:** neutral meaning covered (and incompatible senses excluded, if any).
- **Spatial / Verb class:** `none` | `pronoun` | `dem_adverb` | `type_1`…`type_7` (Oviedo).
- **Modifiable axes:** `intensity (space/speed/bimanual)`, `numeral`, `plural`, `doubt`, `imperative`, `aspect` — list only those supported by the reference.
- **Non-manual markers:**
  - *Animated now* (`smile`, `mouthPucker`, `mouthOpening`, `eyeWidening`, `browRaise`) + phase timing.
  - *Documented for future rig* (lips, gaze, cheeks, head, shoulders, torso) + whether **obligatory** or **optional**.

---

## 4. Fast DBLSC Reference Map (Save Tokens on Lookups)

> **Page offset:** For body entries and annexes in `diccionario-basico-lsc-insor-mineducacion.pdf`, **`PDF page = printed page + 52`** (e.g., printed p. 13 `TÚ` → PDF p. 65; printed p. 135 `ENERO` → PDF p. 187). Use the alphabetical index near printed p. 558 (`PDF p. 610`) or `pdftotext` for exact pages instead of scanning the 632-page PDF.

- **Annex 1 — Abbreviations** (printed p. 565 / PDF p. 617): `adj.`, `adv.`, `conj.`, `loc.`, `n.`, `prep.`, `pron.`, `v.`
- **Annex 2 — Gloss Transcription** (printed p. 567 / PDF p. 619): `MAYÚSCULA` (gloss), `-` (compound / fingerspelling), `//` (pause), `CL` (classifier), `2m` (two hands), `x2` (repeat count), `(g: …)` (gesture), `ÍNDEX`, `PRO1`, `PRO1POS`, `PRO2`, `PROPOS`, `PRODUAL`.
- **Annex 3 — Visual Reference Diagrams** (printed pp. 569–574 / PDF pp. 621–626):
  - Head points: p. 569 / PDF p. 621
  - Body points: p. 570 / PDF p. 622
  - Hand points: p. 571 / PDF p. 623
  - Palm orientation & movement axes: p. 572 / PDF p. 624
  - Manual alphabet: p. 573 / PDF p. 625
  - Numbers: p. 574 / PDF p. 626
- **Annex 4 — Non-Manual / Gestural Inventory** (printed pp. 575–578 / PDF pp. 627–630): concrete LSC sign examples for mouth, lips, teeth, airflow, tongue, jaw, cheeks, nose, brows, eyes, gaze, head, shoulders, and torso.

---

## 5. Related Project Docs

- [AGENTS.md](../AGENTS.md) — Section 6 (*Authoring and Publishing New LSC Signs*) and approval/publication gates.
- [LSC_LINGUISTIC_CATALOG.md](LSC_LINGUISTIC_CATALOG.md) — Catalog schema, verb policy, and governance.
- [docs/references/lsc-manuals/README.md](references/lsc-manuals/README.md) — Local LSC reference PDFs and review log.
- [mobile/src/services/AvatarMotionPresentation.ts](../mobile/src/services/AvatarMotionPresentation.ts) — Supported `rigHandKeyframes` facial controls.
