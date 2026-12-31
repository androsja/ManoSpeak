# Firebase backup and JSON release recovery

## Full backup command

```bash
python3 scripts/backup-firebase.py                    # new backup
python3 scripts/backup-firebase.py --resume <STAMP>   # continue a failed run
python3 scripts/backup-firebase.py --verify <STAMP>   # recheck local checksums
```

Requirements: `gcloud` and `firebase` logged in with the owner's account, Node
24 LTS, and at least 10 GB free. The command replaces the one-off scripts used
on December 2, 2026, which only worked for that day's account and file counts.

Each backup is stored in `../Vozual-Firebase-Backups/vozual-lsc-prod/<STAMP>/`:

| Folder | Content |
| :--- | :--- |
| `Firestore/` | Native export of every collection: users, access, billing, notifications and all historical sign releases |
| `Authentication/` | Accounts, password-hash parameters and sign-in provider configuration |
| `FunctionsDeployed/` | Deployed source ZIP, configuration and invocation permissions of each Function |
| `Signs/active-release/` | Active sign release as readable JSON files, with catalog and phrases |
| `LocalSource/` | Sign motions, drafts, generators, catalogs, and `functions/` with its ignored environment files |
| `ProjectConfig/` | Remote Config, deployed rules, indexes and field overrides |
| `HostingDeployed/` | Live Hosting files |
| `ServiceInventory/` | Services, scheduler, Pub/Sub, Eventarc and IAM inventories |

The run is complete only when it prints `COMPLETE` and `SHA256SUMS` exists. It
stops with `INCOMPLETE` and the list of failed parts otherwise. Firestore is
exported to the private bucket `vozual-lsc-prod-firestore-backup-20261130`
first and then downloaded. The command never deletes the cloud export or older
backups, so both locations grow with each run; removing any of them requires
owner approval.

Not included: Secret Manager values (its API was disabled on December 2),
Analytics and Crashlytics history, service-account keys, and Google Play or App
Store data. The parts are captured minutes apart, not as one atomic snapshot.

### Recovery

1. Run `--verify <STAMP>` before using a backup.
2. Import `Firestore/` into a separate project first: upload the folder to a
   bucket of that project and run `gcloud firestore import`. Never rehearse
   against production.
3. Import `Authentication/users.json` with `firebase auth:import` and the hash
   parameters in `project-config.json`. Keep the UIDs, because purchases and
   access records depend on them.
4. Redeploy Functions from each source ZIP after recreating its environment
   parameters, permissions, triggers and scheduler jobs from the inventories.
5. Compare rules, indexes, Remote Config and Hosting before restoring them.
6. To recover signs in the existing project, follow "Recovery boundary" below.

## December 2 pre-production snapshot

At the owner's request, a new snapshot was captured under:

`../Vozual-Firebase-Backups/vozual-lsc-prod/2026-12-02T154908Z/`

It includes the completed native Firestore export (4,597 reported documents,
39 downloaded files), 87 Authentication accounts and their project/provider
configuration, active Remote Config version 21, deployed security rules and
Firestore indexes/field overrides, and the exact deployed source ZIPs and
configuration for all eight Functions. All 39 native export files were checked
against the cloud objects' sizes and MD5 hashes; all eight Function ZIPs passed
CRC validation. The 25 available managed source/upload objects, including their
listed generations, were also downloaded and verified against cloud MD5s.

The active `lsc-co-json-v65` release was separately archived with the standard
`publish:sign -- --backup-only` command: 33 signs and 32 phrases, with verified
payload hashes. The snapshot preserves the previous release-backup history
before the command's normal retention cleanup, the resulting active-release
archive, and publication-staging records before and after the backup checkpoint.
Editable local motions and drafts, linguistic data, generators, avatar assets,
mobile source, local Functions source and configuration, Hosting source,
repository documentation, and the uncommitted tracked diff are also included.

All eight live Hosting files were captured as raw and gzip payloads; their gzip
SHA-256 hashes match the deployed Hosting version. Service inventories include
Cloud Run, Eventarc, Scheduler, Pub/Sub, project IAM, service accounts, buckets,
and artifact repositories. Local files and directories are restricted to the
local user. The backup manifest, `SHA256SUMS`, and README inside the directory
record verification and recovery details. A compressed copy is stored in the
existing private backup bucket under the same timestamp; the adjacent cloud
receipt records transfer integrity.

Secret Manager is disabled, so no Secret Manager values were available to
export. The Realtime Database Management API is also disabled; the prior
snapshot found no instances, and this run did not enable that API to repeat
the inventory. No application Storage bucket is provisioned. Managed deployment
buckets are covered above; existing full backup snapshots are kept separately
rather than copied recursively. Telemetry history, private service-account
keys, and external store-console state are outside this snapshot. No restore
was run against production. Firestore and the other services have separate
capture times rather than one atomic cross-service snapshot.

## Existing full-project snapshot

A local Firebase project snapshot was captured on November 30, 2026 at:

`../Vozual-Firebase-Backups/vozual-lsc-prod/2026-11-30T151640Z/`

On December 31, 2026 this local folder was no longer present on the owner's
Mac. Its Firestore export remains in the private backup bucket under the same
timestamp; the Authentication export was not found there. The description below
records the original capture.

It contained a completed native export of the default Firestore database, an
Authentication account export, Firebase configuration and rules, the active
Remote Config template, and sanitized service inventory. Its `SHA256SUMS`
checksums were verified successfully. The backup README and manifest record
the exact scope, limitations, and restore precautions.
All 70 listed file checksums were rechecked during this change.

The Authentication export is highly sensitive and may include credential
hashes. Keep this archive private and outside Git. Never use the production
database to rehearse a restore; restore Firestore into a separate project or
database first. The native Firestore export is not an atomic cross-document
snapshot, and the archive does not include service secrets, store-console data,
or historical Analytics/Crashlytics telemetry.

## Active sign JSON release archives

Routine sign publication changes the immutable `signJsonReleases` collection
and its active pointer. On December 1, 2026, the owner requested an archive
after every 20 new or changed sign publications. The count starts with the
approved MÁS O MENOS motion. At each threshold, the standard command archives
the complete newly active release. The archive contains:

- The active pointer, including its Firestore update time.
- The complete active release manifest.
- The catalog and all phrase records.
- Every active sign motion as a standalone JSON file.
- `backup-manifest.json` with capture time, release ID/version, file sizes, and
  SHA-256 checksums.

Archives are stored under:

`../Vozual-Firebase-Backups/vozual-lsc-prod/json-release-backups/`

The initial on-demand archive was created on December 1, 2026 at 03:32 UTC. It
contains active release `lsc-co-json-v54` (26 motions and 25 phrases); all 29
payload-file checksums were verified after capture. The archive directory is
mode `0700` and its backup manifest is mode `0600`.

The publication journal stores the counter under
`publication-staging/run-*/publication.json` using `countedGlosses`. It counts
each new or changed sign after successful activation. Unchanged signs,
phrase-only releases, verification and dry runs add zero. Preserve these
records together with the completed `backup-cadence.json` checkpoints.
Earlier publication records predate this interval and add zero.

Directories are created with owner-only permissions. If a due archive fails,
the sign release may already be active. The journal retains the pending count
and the next publication invocation retries the backup, including an invocation
for an unchanged sign. Verification-only remains read-only. The publisher
retains the 10 newest completed directories in
`json-release-backups` and removes older ones after verifying the newly created
archive. This retention rule does not touch the full Firestore snapshots,
Authentication exports, or publication-staging evidence. If it encounters an
unrecognized directory in the release-backup folder, it stops and leaves the
existing files untouched rather than guessing what can be deleted.

To create a local copy of the current release without publishing:

```bash
npm --prefix mobile run publish:sign -- --backup-only
```

This operation reads the active Firebase release, saves its JSON locally and
resets the publication interval. It requires Node 24 LTS and the authorized
`gcloud` credentials used for publication. `VOZUAL_FIREBASE_ARCHIVE_DIR` can
select a different local archive root.

## Recovery boundary

The per-release archive is a recovery source for the sign JSON release, not a
backup of the entire Firebase project. In a recovery, publish the archived
motions and catalog as a new immutable release with a new, unused release ID
and a version above the current active version. Validate the archived
`backup-manifest.json` hashes and review the pointer/manifest before activating
it. Do not edit or delete historical immutable releases as a recovery method.

The full-project snapshot is a different, manually operated backup. Continue
to keep it separate from the smaller per-publication JSON release archives.
