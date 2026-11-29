# Month sign drafts

`enero.authoring.json` records the editable ENERO recipe. It follows the INSOR / Instituto Caro y Cuervo *Diccionario básico de la Lengua de Señas Colombiana*, printed page 135 (PDF page 187): the hand uses configuration “E” (the initial letter of the word) and makes short lateral movements. The manual alphabet's E illustration in Annex 3, printed page 573 (PDF page 625), and the owner's photograph supplied on 2026-11-29 guide the compact handshape.

The right hand is raised beside the lower face with its palm toward the viewer and the curled fingertips near mouth height, following the owner's full portrait reference. A 200 ms initial hold precedes the accepted wrist yaw of ±25 degrees and synchronized forearm roll of ±18 degrees. Wrist and elbow targets stay fixed. The hand has no separate depth translation, so its wrist remains at the solved forearm endpoint throughout the sign. The left arm rests down at the side, with its wrist below the hip.

The generator poses the source avatar's bone hierarchy from `handPose.jointRotationsDegrees` and bakes its 21 hand landmarks into every JSON frame. It preserves the source segment lengths, curls the four adjacent fingertips toward the palm, and folds the thumb low across the index side with its nail facing the viewer. Palm scale is 1.0, restoring the avatar's native hand size (33% larger than the earlier 0.75 draft) and matching the forearm at the wrist. Wrist and elbow targets share their lateral coordinate and depth, keeping the initial forearm axis aligned with the palm. Increasing depth alone cannot enlarge a hand in this orthographic runtime. The runtime follows these landmarks without a second finger-curl override. The GLB is only an authoring input; the resulting JSON carries all playback data.

The project owner visually approved this final preview on 2026-11-29 and explicitly requested Firebase publication. The approved motion at `../../enero.motion.json` preserves the draft's frames and avatar profile exactly; only publication-review metadata differs. Its review records INSOR and owner reference provenance, without claiming professional linguistic certification. ENERO is included in the local publication catalog with the speech alias `enero`.

Regenerate from `mobile/` with:

```sh
node tools/generate-enero-motion-draft.cjs
```

Preview at <http://127.0.0.1:4175/hand-pose-reference?gloss=ENERO&draft=1> after starting `npm run pose:reference`.

## Firebase publication — 2026-11-29

ENERO was published to project `vozual-lsc-prod` in immutable JSON release
`signJsonReleases/lsc-co-json-v54`, selected by
`signJsonReleasePointers/lsc-co`. The release contains 26 signs and 25 phrases.
All 25 signs from v53 retain their exact motion hashes, profile hashes, speech
aliases, and lexical metadata; all existing phrases are retained unchanged.
ENERO's reviewed speech aliases are `ENERO` and `enero`.

The approved JSON is 195,591 bytes (2,534 bytes with gzip), with SHA-256
`e2efcf1ad2ba53451f657bc6d1f4637930e6cb61de38b9bae3c52e7ca32ac354`.
Public readback verified every sign's compressed JSON and profile hashes,
ENERO's uncompressed fallback chunks, the retained phrases, and the active
pointer. ENERO's downloaded frames and avatar profile exactly match the
owner-reviewed draft.

Local validation passed: published-sign build, avatar audit (zero structural
errors), release asset verification, all 106 Jest suites (937 tests passed,
one skipped), typecheck, and lint (zero errors; existing warnings remain).

The older `verify:published-signs` and `status:published-signs` scripts still
query the legacy `signs` collection. Their permission/not-published results
do not describe this JSON release. Publication was verified directly through
the active JSON pointer, manifest, and motion chunks. Refresh and install ENERO
in the device library before checking voice playback.
