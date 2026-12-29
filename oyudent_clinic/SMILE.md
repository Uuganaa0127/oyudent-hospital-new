# Smile AI

Open **Smile AI** with a staff account that can access patient records. The local demo supports practice without a server. Patient portal accounts cannot use this tool.

1. Select **Try the example** to explore the controls with an illustration. It cannot be attached to a patient chart.
2. For a consultation, confirm consent. Use **AI camera & photos** for a camera or photo with automatic lip positioning. Select **Start camera** and allow video, then take the photo and confirm **Use this photo**. **Open local photo** and **Use chart photo** work without camera access.
3. In **Align**, tap or drag to place the guide over the visible upper teeth. Check width, height and tilt. Choose a shape, number of visible teeth and brightness. Drag the divider in **Compare** to compare against the unchanged original.
4. Select **Save to chart** to review the actual before-and-simulation PNG. For an external photo, search by name, phone or chart ID and select the patient. A photo opened from the chart stays locked to that patient. Select or create a case. Check the patient name, chart, case and local/shared destination. Confirm permission to store both images, then click **Attach comparison**.
5. In shared mode, authorized staff using the same hospital and branch can refresh the patient record on another PC, open that case and view its photos. A local demo save remains on that installation. **Export PNG** separately saves a file outside the chart, subject to the device's download settings.
6. Use **Clear photo** before the next client. Closing the tool drops the current editor image. Saved chart attachments and exported files remain.

## Send a photo from a phone

Sign in to the shared hospital with patient records access. The phone option is unavailable in the local demo.

1. Confirm consent and select **Receive from phone**. The workstation displays the main PC’s HTTPS address, an eight-digit code and a countdown.
2. Connect the phone to the clinic Wi-Fi. Verify the displayed IP and local, self-signed certificate with the clinic before using the address. Never accept an unknown certificate.
3. Open the displayed address on the phone, enter the code exactly as shown, and submit one smile photo. The main PC temporarily receives the image. The workstation checks for it every two seconds and drops the pairing code once the image arrives. Cancel to end a pending transfer.
4. Review the photo on the workstation. Discard it if the client or photo is incorrect. Confirm the client's identity and permission, then select **Use this photo**. Attach the result to the chart only after the separate chart review.

## Scope and limitations

The bundled MediaPipe Face Landmarker locates the inner lips on the device. Camera video is opt-in, with no microphone. The browser needs a secure context such as HTTPS or localhost and permission to use a camera. Native Windows and macOS builds open a temporary loopback camera page in the system browser. The packaged Flutter web app opens the same camera view inline.

Direct imports and the fallback when facial landmarks are unavailable use a light-region estimate or manual positioning. Check every proposal. Reflections, lips, background objects, open bites and head rotation can affect the fit. Tooth shapes use a two-dimensional overlay. There is no clinical measurement, scan registration or prediction of treatment outcome. The PNG labels the simulation separately from the original.

The editor holds its image in memory until deliberately saved or exported. Phone uploads pass through the main PC. Saving to a shared chart sends the labeled comparison to the configured hospital server using the existing patient attachment workflow. Chart imports read a photo from its existing storage. The consent prompts apply to this workflow and do not create a signed consent form.

## Maintenance

The route is `SmilePage(store: store)` in `lib/smile/smile_page.dart`. The review dialog is in `smile_chart.dart` and phone pairing is in `smile_phone.dart`. Files go through `savePatientFiles` with `AttachmentKind.photo`. The camera bridge, image proposal, shape painter and PNG renderer are in `lib/smile/`. The model and license are in `web/jaw/vendor/mediapipe/`. Run `flutter test test/smile_test.dart test/smile_phone_test.dart` for alignment, phone pairing, access, consent, attachment, export, layout and loopback checks.
