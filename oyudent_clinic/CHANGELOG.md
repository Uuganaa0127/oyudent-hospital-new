# Oyudent Hospital version history

## 1.1.1 · Build 11

- Supported desktop sessions look for stable GitHub releases at startup. Settings shows progress, a manual check and an option to disable automatic downloads. Save work before choosing **Restart and apply**. No timer forces a restart.
- Windows stages in a separate version folder. macOS checks the universal bundle, swaps it after the previous app closes and retains a backup. Rollback preserves the previous installation if startup verification fails.
- On a push to main, the desktop release workflow checks for an unpublished version, builds both archives, runs the platform tests, verifies the uploaded SHA-256 digests, then publishes both packages and SHA256SUMS together. The same workflow can be run manually on main.
- Upgrade from 1.1.0 or earlier by installing a full package once. The earlier version checker cannot activate a new build.

## 1.1.0 · Build 10

- Reception opens a live patient queue with waiting times, next actions and dentist acknowledgements. Staff can book across branches, offer cancelled slots to the waiting list and review bilingual messages before sending them manually.
- Returning patients can check in with a private link. The waiting room display calls tickets by number. Consent responses and surveys stay with their visit.
- Checkout, reports and shift handover use the clinic ledger. Staff verify payments separately. Finance handles eBarimt.
- Dentists see their specialty shortcut. Equipment and shift tools stay with the relevant roles.
- Windows, macOS and Settings now show matching versions. Older desktop builds labelled 1.0.1 included several different feature sets.

### Updating desktop copies

Download the full package for your platform. Keep a backup of the clinic profile, close the old app and extract the new version into a fresh folder. Update the main PC and all workstations to the same build. Windows sample shortcuts use a separate preview-local folder in the parent directory. Keep its contents together if reusing a sample. Mac samples reset on exit.

**Settings → Check for updates** looks for a stable desktop package. The installer checks the GitHub asset digest and the checksum file before extracting any archive. Browser-only sessions can compare versions and copy a download link. **Refresh clinic data** only synchronizes workspace records.

### Building

Increment both version and build in pubspec.yaml before distributing an update. Run `node tool/version.cjs` to inspect them. The workflow creates tags such as `v1.1.1+11` with platform assets named `Oyudent-Hospital-1.1.1-Windows-x64.zip` and `Oyudent-Hospital-1.1.1-macOS-universal.zip`. A published tag is never overwritten.

## 1.0.1 · Build 9

Patient 360 measurement review and earlier integrated desktop previews.
