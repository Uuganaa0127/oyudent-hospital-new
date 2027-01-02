# Oyudent Hospital

## Hospital 1.1.1 evaluation build

Reception now opens the live queue. It includes cross-branch booking, waiting lists, staff-reviewed reminders, QR check-in, checkout and shift handovers. Dentists see a shortcut for their specialty.

Download the [latest Windows or Mac package](https://github.com/Uuganaa0127/oyudent-hospital-new/releases/latest). Integrated desktops from 1.1.1 onward can prepare verified updates on startup. Save your work and choose **Settings → Restart and apply** when ready. See the [build and update notes](oyudent_clinic/CHANGELOG.md).

In **Patients → Files & studios**, select a case photo or STL. Choose **Review for chart** in Rim, Smile or the arch viewer to sign a measurement and compare it with an earlier reading on the same source.

Open **Patient 360** for the schedule, tooth chart, case files, care plans, billing and department views. **Dental studios** includes Rim alignment, Smile AI, Ortho, Auto Splint and arch measurements. **All Flutter apps** returns to the original Flutter workspace in the same window. Use fictional data only.

Read the [desktop guide](oyudent_clinic/HOSPITAL-1.md), [operations guide](oyudent_clinic/OPERATIONS.md) and [measurement research](oyudent_clinic/PRECISION.md). The integrated desktop release uses bundled web modules alongside Flutter. The native Flutter development build alone does not show Patient 360.

## Existing Flutter modules

Open **Apps → Oyudent Ortho → Rim alignment** for the [occlusal rim training tool](oyudent_clinic/RIM-ALIGNMENT.md). Compare a Fox plate with the pupil line and Camper’s line using the built-in examples. The same tool opens in Jaw Studio.

Run the bilingual Flutter workspace on [Windows](oyudent_clinic/QUICKSTART.md) or [Mac](oyudent_clinic/MAC-INTEGRATED.md). Use the main Windows computer for a shared clinic, then connect workstations with its public pairing file. The Mac desktop demo works offline. The shared client uses Python 3.11 or later on macOS.

The [clinic app](oyudent_clinic/README.md) contains [Workforce](oyudent_clinic/WORKFORCE.md), [referrals and handovers](oyudent_clinic/COORDINATION.md), [FHIR R4 export](oyudent_clinic/EXCHANGE.md), [Tailan](oyudent_clinic/TAILAN.md), and the in-app dental studios. Use **Apps** to find a module with Ctrl+K or ⌘K. Use synthetic test data only.

A Mongolian and English dental clinic preview with scheduling, patient records, tooth charts, treatment planning, billing, inventory, lab workflows and a local patient portal. Choose **Монгол** or **English** from the globe menu.

**Use fictional records and synthetic scans for testing.** The optional [DenCT teaching case](cbct-jaw-studio/PAIRED-EXAMPLE.md) uses a public, de-identified CBCT and two matching oral scans. Local data and exports are unencrypted. The imaging and design tools are research prototypes. Do not use them for clinical decisions or wearable devices.

## Chair-side 3D review

See the [camera and motion replay guide](cbct-jaw-studio/README.md#live-jaw-tracking-on-desktop), [Mac build instructions](oyudent_clinic/MACOS.md) and [multiple-chair test setup](oyudent_clinic/CHAIRS.md). The webcam drives a visual simulation. It cannot measure condylar travel or determine bite contacts. The optional Windows segmentation service uses locally installed weights. It is separate from the Mac browser and WebKit viewer.

## Start the Flutter app

Install Flutter with its desktop toolchain and stable Rust. The integrated application was tested with Flutter 3.50.3. Make sure `rustc` is on your path for native builds.

```sh
git clone https://github.com/Uuganaa0127/oyudent-hospital-new.git
cd oyudent-hospital-new/oyudent_clinic
flutter pub get
flutter run -d macos
```

Use `flutter run -d windows` on Windows. To run in Chrome on the same computer, use `flutter run -d chrome --web-hostname=127.0.0.1 --web-port=8791`. The demo works without a server. The integrated Jaw Studio opens from **CBCT** on Mac and web.

For the optional shared workspace, use Python 3.9 or newer in a second terminal from `oyudent_clinic`.

```sh
python3 -B server/hospital.py --database "$HOME/.oyudent/hospital.sqlite"
```

See the [clinic guide](oyudent_clinic/README.md) for setup, the local portal, limitations and build steps. Keep the database, uploads, backups and credentials outside this repository.

## Working with the source

### Jaw Studio menu

The Windows offline launcher uses the Flutter web menu when a build is present. Imaging, Design and Review share one viewer so changing tools preserves the current study. Use **Collapse menu** for extra viewport space. On compact screens, open the menu in the top bar. The clinic web route uses the same Flutter widgets. Windows and Linux native clinic builds use their existing Rust scan viewer with grouped controls.

Rebuild the menu from the repository root with Flutter 3.50.3 and Python 3.12 available. The build stages the menu in the clinic build folder and copies its output to the ignored `cbct-jaw-studio/flutter-ui` directory. Add `--offline` to the build command if the Flutter SDK and pub cache are already prepared.

```sh
python oyudent_clinic/tool/build_jaw_shell.py
```

Then launch **Start Offline AI.cmd** on a prepared Windows PC. Opening the direct viewer at `/index.html` uses the standalone menu. To include the Flutter interface on another PC, build the menu before running the transfer builder. The ZIP contains compiled local assets and does not require a Flutter installation on the destination.

### Components

- [oyudent_clinic](oyudent_clinic/) contains the Flutter app, Rust scan engine, embedded viewer in `web/jaw`, and local Python service.
- [cbct-jaw-studio](cbct-jaw-studio/README.md) is the standalone viewer with GPU rendering, local camera tracking and optional learning. Open `index.html` for the synthetic demo. Use localhost for camera features. Its source and the embedded copy are separate.
- [tooth-ai](tooth-ai/NOTICE.md) contains the optional offline Windows segmentation service. The two converted NPZ weights are excluded. See the model notice for attribution and checksums.

## Run checks

From the repository root, use Node 22 or newer for the viewer suite.

```sh
cd cbct-jaw-studio
node --test *.test.js
cd ../oyudent_clinic
flutter pub get
flutter analyze
flutter test
cd server
python3 -B -m unittest test_hospital
```
