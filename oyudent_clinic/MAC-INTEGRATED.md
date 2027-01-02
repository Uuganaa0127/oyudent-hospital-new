# Oyudent Hospital for Mac

The universal app targets Apple silicon and Intel Macs running macOS 14 or later. It opens Hospital in a Cocoa window using WebKit. Use fictional cases while testing.

Extract the complete ZIP, copy **Oyudent Hospital.app** to Applications, open it and choose **Dentist sample**. The first launch prepares fictional records and opens **Dental studios**. Use **Schedule** for assigned bookings and **All patients** for charts. **Rim alignment** contains photo alignment, arch measurements and splint clearance. Use the role button to switch to the Laboratory or Administrator sample account to check machines and maintenance. Return to Dentist to check that the machine options disappear.

Quit and reopen to change modes. Closing the dentist sample discards its temporary database. Export any practice files you need before quitting.

| Mode | What opens | Requirements |
| --- | --- | --- |
| Dentist sample | Temporary sample for the dentist and other staff roles on this Mac. | Python 3.11 or later from python.org or Homebrew. |
| Offline admin demo | Separate administrator practice view. Its browser storage belongs to this app on this Mac. | No Python, Flutter installation or clinic server needed. |
| This Mac | A separate test clinic stored under your Mac account. Set up an administrator on first use. | Python 3.11 or later, installed from [python.org](https://www.python.org/downloads/macos/) or Homebrew. |
| Join clinic | The shared clinic on your selected main PC. | Python 3.11 or later, a trusted connection file and access to the same clinic network. |

## Join the Windows clinic

1. On the main Windows PC, start the shared hospital in main-server mode and keep it running.
2. Transfer only the public **clinic.oyuhospital** file from the main PC using a trusted channel. Confirm its source with your administrator. Leave the private key on the main PC.
3. Choose **Join clinic** and select the file. If macOS prompts for local-network access, allow it for this connection. Sign in with your own account.
4. With a fictional chart, confirm another authorized workstation sees the update after refresh. If a concurrent edit is reported, reload the chart and review both changes before saving.

The connection file provides the private IPv4 address and the public certificate used to verify the host over TLS on port 8843. If either changes, obtain a new file from the trusted main PC. The Mac does not host the Windows LAN service. Opening **This Mac** creates a separate workspace with no automatic merge into the main PC.

## Local data and troubleshooting

- The dentist sample uses a dynamically allocated loopback port. Other modes use port 8791 for web resources. Local clinic and workstation modes also use 8795. Close other copies before opening it again.
- The standalone test database is at `~/Library/Application Support/Oyudent/HospitalPreview/test.sqlite`. Quit before copying or backing up the directory.
- The launcher checks the standard python.org framework path, Apple silicon Homebrew and Intel Homebrew paths. It starts the bundled scripts in isolated mode. No Python packages or automatic installers are needed.
- Camera features depend on WebKit and macOS permissions. Select a photo from disk if live capture is unavailable. When exporting, choose a new filename in the save panel.
- The build carries an ad hoc signature. It has no Apple Developer ID or notarization. Gatekeeper may block launch. Use your organization's trusted distribution process and keep Mac security protections enabled.
- The app and included reporting drafts are for evaluation. Test with fictional records until your team has verified operational, privacy and clinical requirements. Telegram credential storage requires the Windows host.

## Build and verification

From `oyudent_clinic` after preparing the same local Flutter web resources as the Windows release, use Node 22+ and the project's Rust toolchain with rust-lld. Choose a fresh output filename.

```sh
node --test tool/mac/package.test.cjs
node tool/mac/package.cjs --out Oyudent-Hospital-macOS.zip
node tool/mac/package.cjs --verify --out Oyudent-Hospital-macOS.zip
python3 tool/mac/check_bundle.py Oyudent-Hospital-macOS.zip --pairing
```

The package check validates both architecture slices, embedded resources and archive permissions. The Python check also runs the bundled temporary clinic self-test, signs into the dentist sample, verifies the staff permissions and checks the laboratory, HR and finance endpoints. The optional `--pairing` flag needs the OpenSSL command line tool to create two temporary test certificates. It checks that a signed-in workstation can open a synthetic chart through the packaged proxy and rejects a different certificate for the same IP address.

These checks do not exercise macOS Cocoa, WebKit or a physical clinic network. On the target Mac verify the app using `codesign --verify --deep --strict --verbose=2 "/Applications/Oyudent Hospital.app"`, then test all four modes, file import, photo access, CSV export and the 3D studios.

## Older desktop refresh without the new sample chooser

The shortcut below takes the verified 0.3.0 universal app archive. It preserves the older native Cocoa code and compiled Flutter assets, installs the new web modules, API and guides, and regenerates the resource seal and ad hoc signatures. Use a new output path. Build with package.cjs above to get the new native Dentist sample button.

```sh
node tool/mac/desktop_release.cjs --base /path/to/Oyudent-Hospital-0.3.0-macOS-universal.zip --out Hospital-1.0.1.zip
node tool/mac/desktop_release.cjs --base /path/to/Oyudent-Hospital-0.3.0-macOS-universal.zip --out Hospital-1.0.1.zip --verify
python3 tool/mac/check_bundle.py Hospital-1.0.1.zip --pairing
```
