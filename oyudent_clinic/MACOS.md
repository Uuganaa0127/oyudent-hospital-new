# Oyudent Hospital on Mac

For the single-window 0.3.0 desktop package, see the [universal Mac app guide](MAC-INTEGRATED.md). It includes the four dental studios and supports joining the Windows host. The browser and native Flutter instructions below are development alternatives.

Use fictional test cases only. The webcam controls an illustrative jaw animation. It cannot determine real joint positions or bite forces. In this preview files and the shared database are stored unencrypted.

## Use a Mac as a chair

For an existing clinic test server, open its trusted HTTPS chair link in the Mac browser and sign in with an approved account. Follow [CHAIRS.md](CHAIRS.md) for the shared server setup. No Flutter or Rust installation is needed on a browser-only chair. Each browser uses the camera on its own computer.

To run the browser preview locally on a Mac, use the Flutter SDK and Python 3.10 or newer. In Terminal, start in the repository root.

```sh
cd oyudent_clinic
flutter pub get
flutter build web --no-web-resources-cdn --no-web-content-hash
python3 server/preview.py
```

The launcher serves [the local demo](http://127.0.0.1:8791/) and a separate test API at 127.0.0.1 port 8795. Use **Hospital** in the demo to initialize the shared test workspace on this Mac before using [chair sign-in](http://127.0.0.1:8791/?chair=1). Stop the launcher with Control–C. Never expose the loopback preview directly to the network.

## Build the native macOS app

Use a Mac with a current Xcode and command-line tools, Flutter stable, and Rust installed through rustup. The source targets macOS 12 or later. For a current WebKit runtime and local face tracking, use an up-to-date macOS release. The Mac workflow pins Flutter 3.50.3 and installs Rust targets for Apple silicon and Intel. Check the local toolchain with `flutter doctor -v`.

From the repository root, run the following in Terminal.

```sh
cd oyudent_clinic
flutter config --enable-macos-desktop
flutter pub get --enforce-lockfile
rustup target add aarch64-apple-darwin x86_64-apple-darwin
flutter build macos --release
open build/macos/Build/Products/Release/oyudent_clinic.app
```

Use `flutter run -d macos` during development. The release is for local testing. Distribution signing and notarization are separate steps. The native app has a local demo and can use the test API on this Mac when the preview launcher is running. For shared access from another computer, use the HTTPS browser route above.

The native runner opens the bundled Jaw Studio through a temporary loopback WebKit view. The viewer, local face model and WebAssembly runtime are packaged with the app. The Rust renderer remains available as **Quick viewer**. The macOS package does not include Windows-only AI services or downloaded patient examples from the developer's PC. Build from a clean checkout to avoid bundling any local study in the Flutter asset directories.

## Test the camera and 3D view

1. Open **Management → Patient charts**, choose a fictional chart and open the 3D tooth chart. Choose **Camera**. An empty chart opens the camera dialog without loading a sample scan. Close the dialog to return to that chart.
2. In **Patient records**, attach a synthetic DICOM ZIP and optional oral scans to the same named case. Open **Camera** and choose that case. Confirm its number and review the lower jaw segmentation before starting. With a loaded study, closing the dialog keeps the study open.
3. Select **Enable camera** and approve macOS camera access only if you want to test a webcam. If access was denied, check the Camera permission under System Settings → Privacy & Security and any browser site permissions. Keep one face in view during calibration. No microphone is requested.
4. With a visible lower jaw, record a short movement and replay it at reduced speed. The clip holds up to 30 seconds of movement values in memory. No facial video is recorded. Clear the clip or close the tracking view before switching cases.

The GitHub workflow in `.github/workflows/mac-smoke.yml` builds and checks the Mac app on changes to the clinic. It tests the native entry routes and bundled assets without activating hardware. A physical Mac and camera are needed to check live tracking performance.
