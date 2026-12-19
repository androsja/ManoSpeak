# Authored courtesy drafts

For the owner-referenced **CON GUSTO** draft (INSOR printed page 488, PDF page
540), see [its authoring reference](con-gusto.md). Preview it at
<http://127.0.0.1:4175/hand-pose-reference?gloss=CON%20GUSTO&draft=1>.

GRACIAS is procedurally authored. The editable files in this folder retain draft status; the owner-approved publication copy is `../../gracias.motion.json`. The owner approved the web preview and explicitly requested publication on 2026-11-26. The source is the INSOR / Instituto Caro y Cuervo *Diccionario básico de la lengua de señas colombiana*, printed page 485 (PDF page 537 in the repository copy). Its manual sequence starts with the dominant fingertips at the chin, palm facing the signer, then moves to the opposite palm with a small head inclination. No video, recorded landmarks, or previous GRACIAS motion is used to generate this draft.

Edit `gracias.authoring.json`, then run from `mobile/`:

```sh
node tools/generate-gracias-motion-draft.cjs
npm run pose:reference
```

Open <http://127.0.0.1:4175/hand-pose-reference?gloss=GRACIAS&draft=1>. The existing preview offers playback, millisecond seeking, both hand controls, and the formatted motion JSON. The recipe uses normalized body coordinates; head pitch is in radians. The runtime interpolates 73 frames over 2400 ms. Chin contact holds at 700–900 ms, opposite-palm contact at 1400–1600 ms, then both hands return to rest. The right hand starts and finishes against the dress at the abdomen, palm facing the torso and fingers diagonally downward. An explicit across-palm direction rotates smoothly during the ascent while preserving the approved chin contact. The left support palm faces upward throughout. These timings and geometric choices are an authored interpretation for review, not measurements of a signer.

The creator preview installs the JSON through `installVozualMotionJson`, matching the mobile JSON playback path. The shared runtime now preserves explicit `headOrientation` without requiring captured facial landmarks. A mobile runtime rebuild is required to include that head-orientation correction before publishing this draft for mobile users.

Measured gzip level 9 payloads: old local GRACIAS 510,999 bytes; authored draft 20,751 bytes (95.9% reduction). This compares motion files, not total application or speech-model downloads.

Review the hand orientation, both contacts, finger spacing and nod in the web before approving. Publication requires the approved-sign workflow and an explicitly published immutable JSON release. The approved copy is included in the 12-sign publication catalog; its release retains HOLA and numerals 1–10. The editable recipe remains available for future local review.

## PERDÓN

`perdon.authoring.json` defines the owner-requested PERDÓN draft (owner visual review 2026-11-26; INSOR p.491 two-hand variant was rejected). The dominant right hand closes into a fist (all fingers including thumb closed, palm toward chest), rises from the abdomen rest position, crosses to the avatar's left pectoral (opposite chest side, x ≈ 0.61), and traces two small clockwise circles (radius ≈ 0.045 vertical / 0.038 depth) in the chest plane over 36 frames. The hand then returns smoothly to the abdomen rest. The left hand remains inactive (all-zero slots). Timing and avatar geometry are authored choices awaiting visual review.

Regenerate with `node tools/generate-perdon-motion-draft.cjs` from `mobile/`. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=PERD%C3%93N&draft=1>.

## BUENAS NOCHES

`buenas-noches.authoring.json` defines a local procedural draft based on INSOR's dictionary, printed page 486 (PDF page 538). First the right fingertips contact the chin (550–700 ms) and then the opposite palm (1050–1200 ms). Both hands rise open with palms facing inward, cross while closing (1550–2050 ms), hold with the fists centered at the chest, right in front and left slightly higher, until 2400 ms, and return to rest by 3000 ms. Total timeline: 3200 ms / 97 frames at 30 FPS. Timing and coordinates are authored choices pending owner visual review.

Regenerate from `mobile/` with `node tools/generate-buenas-noches-motion-draft.cjs`. This reuses the analytic greeting frame builder and contact profile, with sign-specific crossing and closing controls. No captured video landmarks are read. Gzip level 9 payload: 26,934 bytes. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=BUENAS+NOCHES&draft=1> to prepare the existing avatar preview, timeline, and formatted JSON view. Firebase and the released sign catalog are unchanged.

## QUERER

`querer.authoring.json` defines a local procedural draft based on INSOR's dictionary, printed page 266 (PDF page 318), refined per owner visual review (`2026-11-27`) using a continuous Hermite spline (`zero pauses`) so both open '5' hands lift smoothly from rest through a low palms-up forward pass (`~500 ms`), rise into a wide-open spider shape at the chest (`~967 ms`), and descend clearly (`y = 0.89 → 1.045`) while closing the fingers further (`~1467–1567 ms`, `48` frames at 30 FPS) as the sign completes, leaving phrase continuation and IDLE return to the runtime. Timing, coordinates, and curl profile are authored choices pending owner visual review.

Regenerate from `mobile/` with `node tools/generate-querer-motion-draft.cjs`. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=QUERER&draft=1> to review the 3D avatar preview, timeline, and formatted JSON. Firebase and the released sign catalog are unchanged.

## YO

`yo.authoring.json` defines a local procedural draft based on INSOR's dictionary, printed page 15 (PDF page 67), refined per owner visual feedback (`2026-11-27`). From relaxed rest (`0 ms`), the right hand forms configuration `'1'` (extended index finger, middle/ring/pinky closed in a compact fist, thumb tucked) and lifts cleanly in front of the chest showing the extended index (`367 ms`), then pivots inward so the fist/dorsal hand faces outward and the index points directly back into the center of the chest (`600–900 ms`) before returning smoothly to rest (`1333 ms`, `41` frames at 30 FPS), keeping the left arm relaxed at the side. Timing and coordinates are authored choices pending owner visual review.

Regenerate from `mobile/` with `node tools/generate-yo-motion-draft.cjs`. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=YO&draft=1> to inspect the 3D avatar preview, timeline, and formatted JSON before promotion or Firebase publication.

## TÚ

`tu.authoring.json` defines a local procedural draft based on INSOR's dictionary, printed page 13 (PDF page 65), refined per owner feedback (`2026-11-28`) to make the index visible before pointing. From relaxed rest (`0 ms`), the right hand forms configuration `'1'` and lifts with the extended index visibly raised (`433 ms`), then progressively turns and moves toward the listener (`667–1000 ms`) with the palm angled downward/inward and subtle lip rounding (`mouthPucker: 0.28`). It holds (`1000–1267 ms`) before returning smoothly to rest (`1800 ms`, `55` frames at 30 FPS), keeping the left arm relaxed at the side. Both landmark and rig finger curls stay closed throughout the pointing hold. The project owner visually approved this revision on `2026-11-28`; the approved copy is `../../tú.motion.json`. Published in the immutable Firebase JSON release `lsc-co-json-v49` with reviewed speech aliases `TÚ`, `tú`, `tu`, and `usted`. The editable authoring files remain drafts.

Regenerate from `mobile/` with `node tools/generate-tu-motion-draft.cjs`. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=T%C3%9A&draft=1> to inspect the 3D avatar preview, timeline, and formatted JSON before promotion or Firebase publication.

## NOSOTROS

`nosotros.authoring.json` defines a local procedural draft based on INSOR's dictionary, printed page 11 (PDF page 63), refined against the owner's 3-frame reference photos and wide-circle spatial feedback (`2026-11-27`). With the right elbow lifted outward and the dominant right hand in `'1'` pointing downward over the lower right shoulder (`433–533 ms`), the hand sweeps outward and forward in a wide shoulder-to-shoulder U-shaped semicircle encompassing the front group space (`767–1233 ms`, apex at `1000 ms`) and finishes pointing diagonally downward toward the lower left shoulder (`1433–1567 ms`) before returning smoothly to rest (`2000 ms`, `61` frames at 30 FPS). Timing, coordinates, and arc depth are authored choices pending owner visual review.

Regenerate from `mobile/` with `node tools/generate-nosotros-motion-draft.cjs`. Open <http://127.0.0.1:4175/hand-pose-reference?gloss=NOSOTROS&draft=1> to review the 3D avatar preview, timeline, and formatted JSON. Firebase and the released sign catalog are unchanged.

## APRENDER

`aprender.authoring.json` is based on the INSOR / Ministry of Education *Diccionario básico de la lengua de señas colombiana*, printed page **115**, PDF page **167** (`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`). The photograph and description show a concave dominant hand touching the opposite palm, then moving to the forehead while changing to configuration **Q**. The Q handshape is also illustrated in the same dictionary on printed page **LI**, PDF page **51**. No linguistic approval is implied by this procedural reconstruction.

Following owner feedback (`2026-11-28`), the right hand starts open above the supporting left palm. At frame `6` (`200 ms`), the thumb is fully extended, the long fingers use `-80%` curl and a `15.5°` neighboring finger fan, and the hand has a `10%` vertical position offset. The fingers gather over the palm by frame `13` (`433 ms`). The hand then lifts smoothly while transitioning into the owner-specified forehead closing pose (`wristPitch: -22°`, `wristYaw: 74°`, `wristRoll: 4°`, `elbowRotation: 14°`, `elbowDepthOffset: -0.09`, `forearmAxialRollDegrees: -7°`), reaching the final hold at `1300–1400 ms` and stopping at frame `42` (`43` frames total at `30 FPS`); the left hand stays raised throughout.

The owner rejected the distorted beak in the forehead preview. The revised draft keeps neighboring fingertips side by side with separate pad targets (`pinchTarget` plus `pinchTipOffsets`), rather than forcing every bone endpoint into the same point. The long fingers now flex within one plane with coupled PIP/DIP bends, preventing sideways and reversed knuckles. The thumb closes through its authored landmarks and opposes the index pad. The rig's `thumbExtension` remains `1` throughout: this preserves the authored trajectory and prevents the runtime from folding the already closed thumb back into the palm. Opening controls, wrist and elbow edits, and timeline remain as previously requested. The project owner visually approved these corrections and requested Firebase publication on `2026-11-28`.

The right hand uses measured MCP roots and phalanx lengths from `vozual_woman_avatar_hands_v4_mobile.glb` at the authored palm scale (`0.88`), stored in `rightHandRigCalibration` together with the model hash. Both the planar finger solver and the thumb chain solver preserve those lengths. Initial fingertip targets remain near the supporting palm in `shoulder-relative` space without inter-hand depth overrides. All facial landmarks remain zero.

Regenerate from `mobile/` with `node tools/generate-aprender-motion-draft.cjs`. Review at <http://127.0.0.1:4175/hand-pose-reference?gloss=APRENDER&draft=1>. The editable recipe and generated draft remain available for future review. The approved copy is `../../aprender.motion.json`, and `APRENDER` is included in `published_signs.json` with owner approval recorded in the linguistic catalog.

Six requested phrase entries are prepared in `mobile/assets/data/lsc_recommended_phrases.json`: “Yo quiero aprender.”, “Tú quieres aprender.”, “Él quiere aprender.”, “Yo aprendo.”, “Tú aprendes.”, and “Él aprende.” Their gloss sequences use `APRENDER` with the existing pronouns and `QUERER`. The approved sign and all six phrases were published in the immutable Firebase JSON release `lsc-co-json-v53` on `2026-11-28`. Its active pointer exposes **25 signs and 25 phrases**, preserving the previous 24 signs and their speech aliases. The release publishes the approved JSON motion; the editable draft stays local.

## POR FAVOR

`por-favor.authoring.json` defines a local procedural draft based on the INSOR / Instituto Caro y Cuervo *Diccionario básico de la Lengua de Señas Colombiana*, printed page **491**, PDF page **543** (`docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`, section *Sociedad — Lenguaje y comunicación — Fórmulas de cortesía — POR-FAVOR*). The entry describes a closed hand with the palm facing backward making circles over the chest (*“La mano cerrada con la palma hacia atrás describe círculos sobre el pecho”*).

Starting from a relaxed rest pose beside the right hip (`[0.265, 1.36, 0]`, `5` frames), the active right hand closes into a compact fist (`rigRightHandShape: "fist"`, palm toward the chest, dorsal side toward the viewer, tilted `0.56 rad` along the forearm line with `rigRightForearmFollowUpperArmRoll: true` and palm scale `1.0`) and rises (`9` frames) to the bottom of a frontal XY chest circle centered over the sternum (`center: [0.50, 0.865, -0.39]`, `radiusX: 0.05`, `radiusY: 0.042`). It traces two smooth counter-clockwise circles (`36` frames, `18` frames per turn, following the INSOR diagram arrow), holds briefly (`4` frames), and returns smoothly to rest (`14` frames plus `5` end rest frames; `73` frames total at `30 FPS`, `2400 ms`). The left arm remains relaxed beside the hip (`[0.735, 1.36, 0]`) throughout. Timing, radii, and chest coordinates are authored choices pending owner visual review; all uncaptured `face` landmarks remain zeros.

Regenerate from `mobile/` with `node tools/generate-por-favor-motion-draft.cjs` and preview at <http://127.0.0.1:4175/hand-pose-reference?gloss=POR+FAVOR&draft=1> after starting `npm run pose:reference`. Firebase and `published_signs.json` are unchanged; `POR FAVOR` is not in the active JSON release yet.
