# ABUELO and ABUELA motion drafts

Reference: Instituto Nacional para Sordos (INSOR) and Instituto Caro y Cuervo,
*Diccionario básico de la Lengua de Señas Colombiana*, Ministerio de Educación
Nacional, 2006, **ABUELO**, printed page **205**, PDF page **257**,
*Sociedad — Familia y relaciones personales*.
[Source PDF](https://www.colombiaaprende.edu.co/sites/default/files/files_public/2022-04/Diccionario-lengua-de-senas.pdf#page=257).
The local copy is `docs/references/lsc-manuals/diccionario-basico-lsc-insor-mineducacion.pdf`.

The reference describes a Q handshape touching the cheek. Its family-section
introduction specifies a final A for masculine and O for feminine, respectively.
The owner-provided images show a different pairing for these two signs.
The ABUELO draft reuses the owner-approved ABUELA cheek contact, fixed elbow,
and two 36-degree sweeps. Its opening pose keeps the gathered fingertips on
the cheek and the lips rounded. During withdrawal, the wrist turns to show
the front-facing O in the owner's ABUELO final still. The thumb forms the
lower arc, and the gathered fingers curve over the upper arc. The lips
relax, and the avatar holds the O through the final frame. The owner
visually approved the revised pose on December 16, 2026.
The ABUELA draft follows the owner's video description and reference images.
The right forearm and palm rise together with the thumb tucked under the
curved fingers. The index, middle, and ring tips are staggered to show the
beak from the front. The elbow remains anchored during both 36-degree
right-to-left sweeps. The wrist follows an arc around that fixed elbow,
and forearm roll accompanies the turn. The fingertip pads stay on the
cheek while the last finger joints turn. Each sweep takes 1.3 seconds,
with a 0.4-second reset on the cheek. The elbow constraint eases out as
the hand withdraws into a closed A with the thumb upright and visible
alongside the index finger.
The owner visually approved the ABUELA motion on December 16, 2026.

Regenerate from `mobile/`:

```sh
node tools/generate-abuelo-motion-draft.cjs
node tools/generate-abuela-motion-draft.cjs
```

Start `npm run pose:reference` and review each motion:

- <http://127.0.0.1:4175/hand-pose-reference?gloss=ABUELO&draft=1>
- <http://127.0.0.1:4175/hand-pose-reference?gloss=ABUELA&draft=1>

The approved ABUELO motion was promoted to the release source directory.
