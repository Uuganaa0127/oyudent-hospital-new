# Oyudent Hospital version history

## 1.1.0 · Build 10

- Reception opens a live patient queue with waiting times, next actions and dentist acknowledgements. Staff can book across branches, offer cancelled slots to the waiting list and review bilingual messages before sending them manually.
- Returning patients can check in with a private link. The waiting room display calls tickets by number. Consent responses and surveys stay with their visit.
- Checkout, reports and shift handover use the clinic ledger. Staff verify payments separately. Finance handles eBarimt.
- Dentists see their specialty shortcut. Equipment and shift tools stay with the relevant roles.
- Windows, macOS and Settings now show matching versions. Older desktop builds labelled 1.0.1 included several different feature sets.

### Updating desktop copies

Download the full package for your platform. Keep a backup of the clinic profile, close the old app and extract the new version into a fresh folder. Update the main PC and all workstations to the same build. Windows sample shortcuts use a separate preview-local folder in the parent directory. Keep its contents together if reusing a sample. Mac samples reset on exit.

**Settings → Check for updates** checks the source version on main and the latest matching stable desktop package among recent GitHub releases. A newer source version may have no downloadable release. This check never installs files. **Refresh clinic data** only synchronizes workspace records.

### Building

The version line in pubspec.yaml controls version and build. Increment the build number and choose a version for each distributed package. Run `node tool/version.cjs` to inspect it. Rebuild Flutter when changing Dart or Flutter assets. Use the integrated packagers in the Windows and macOS guides, then run the bundle checks. Published release tags should use `v1.1.0` or `v1.1.0+10` format with platform assets named `Oyudent-Hospital-1.1.0-Windows-x64.zip` and `Oyudent-Hospital-1.1.0-macOS-universal.zip`.

## 1.0.1 · Build 9

Patient 360 measurement review and earlier integrated desktop previews.
