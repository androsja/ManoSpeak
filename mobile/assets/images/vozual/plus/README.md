# VOZUAL Plus branding

This directory is the permanent source of the VOZUAL Plus subscription icon.
Reuse these saved files whenever configuring or republishing the subscription.
Do not regenerate or overwrite this artwork unless the owner explicitly requests
a design change. A requested revision must be saved as a new version, preserving
the previous master and upload file.

| File | Purpose |
| --- | --- |
| `vozual-plus-branding-v1-512.png` | 512 × 512, 32-bit RGBA PNG for the Play Console subscription icon. |
| `vozual-plus-branding-v1-1024.png` | Original shared VOZUAL Plus artwork previously used for both App Store subscription images. |
| `vozual-plus-branding-v1-master.png` | Original generated master, preserved without resizing or re-encoding. |
| `manifest.json` | Dimensions, file sizes, SHA-256 identities, and provenance. |
| `GENERATION_PROMPT.txt` | Exact prompt used for the initial generation; provenance only, not a build step. |
| `vozual-plus-promo-annual-v2-1024.png` | New 1024 × 1024 RGB PNG for the annual App Store subscription image; generated for owner review and not yet uploaded. |
| `vozual-plus-promo-annual-v2-manifest.json` | Dimensions, file size, SHA-256 identity, and provenance for the annual artwork. |
| `GENERATION_PROMPT_ANNUAL_V2.txt` | Prompt and palette reference used for the new annual artwork. |
| `vozual-plus-appstore-monthly-v1-1024.png` | Monthly App Store promotional image with one of twelve cycle segments highlighted. |
| `vozual-plus-appstore-annual-v1-1024.png` | Annual App Store promotional image with all twelve cycle segments highlighted. |
| `vozual-plus-appstore-monthly-v1-manifest.json` | Monthly artwork dimensions, hash, and provenance. |
| `vozual-plus-appstore-annual-v1-manifest.json` | Annual artwork dimensions, hash, and provenance. |
| `GENERATION_PROMPT_APPSTORE_MONTHLY_V1.txt` | Prompt and logo reference for the monthly artwork. |
| `GENERATION_PROMPT_APPSTORE_ANNUAL_V1.txt` | Prompt and logo reference for the annual artwork. |

The built-in image generation tool created this version from
`../vozual-app-icon.png`. It keeps the existing white signing hand, cyan sound
waves, and dark teal background, with a cyan plus badge. The upload copy is a
deterministic resize and RGBA export of the saved master; exporting does not
regenerate the artwork.

The asset was generated at the owner's request and is ready for visual review.
Saving it does not publish it to Play Console or replace the app launcher icon.

## Paired App Store promotional images

Use `vozual-plus-appstore-monthly-v1-1024.png` for VOZUAL Plus Mensual and
`vozual-plus-appstore-annual-v1-1024.png` for VOZUAL Plus Anual. Both retain
the recognizable VOZUAL Plus hand, sound waves, and plus mark while using
distinct cycle artwork: one highlighted segment for monthly and all twelve
segments illuminated for annual. Both are 1024 × 1024 RGB PNG files at 72 dpi.
They are local only and have not been uploaded to App Store Connect.

`vozual-plus-promo-annual-v2-1024.png` is an earlier standalone annual concept.
It is preserved for provenance but superseded by the logo-led paired artwork
above; do not upload that earlier concept.

Subscription icon configuration reference:
https://support.google.com/googleplay/android-developer/answer/140504?hl=es-419
