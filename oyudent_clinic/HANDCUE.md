# HandCue · Chairside tooth review

Open HandCue from the hospital app and select an upper or lower tooth on the reference arch. The model represents 32 adult teeth in FDI notation. It has no patient identity or chart connection. Tap the previous, flag and next controls to try a session without a camera.

## Camera use

1. Place a still camera in front of a plain background, away from patients and bystanders. Use an opaque glove or hand that contrasts with the background.
2. Start the camera and grant permission. In the Windows 0.3.0 package and the Flutter web client the camera stays inside the hospital. Only the separate native development build uses a temporary loopback browser window.
3. Leave all three regions empty while the page captures a reference frame. Hold your hand in a single region for 0.75 seconds. The left region moves back, the center adds a flag and the right region moves forward. Clear the regions for at least 0.4 seconds between gestures.
4. Use **Reset background** if the lighting, camera angle or backdrop changes. Use **Stop camera** when finished. The camera also closes when its page is hidden or the session times out after 15 minutes.
5. Inspect each flag and remove mistakes. **Review & copy** stops the camera and opens a confirmation screen. Only selected tooth numbers go to the system clipboard. The operating system may retain clipboard history. Closing HandCue clears its temporary flags.

The detector compares color changes in three zones against a local reference frame. Other moving objects can trigger it. The detector ignores ambiguous multi-zone coverage, incomplete holds and long gaps between frames. No images, microphone audio or patient data are sent to the hospital. The integration does not train models, classify treatments or operate external apps. It is independent of the standalone HandCue training suite. Native Android and iOS builds offer manual controls.

## Maintenance

The Flutter entry point is `lib/handcue/handcue.dart`. The desktop and web adapters share `camera_document.dart` and the hold detector in `gesture.dart`. Camera startup requires an explicit action. The host uses a random loopback address path, checks the host and origin, and accepts only compact zone percentages and lifecycle messages.

Run `flutter test test/handcue_test.dart` and `node --test test/handcue_camera.test.cjs`. The suite covers zone changes, debouncing, bridge restrictions, manual navigation, localization and copying reviewed teeth. Check the local camera separately in each intended environment with a blank background before chairside use.
