# Oyudent Hospital for Windows, Mac and web

## Hospital 1.1.1 evaluation build

See [release notes and update checks](CHANGELOG.md) for the reception, dentist and packaging changes.

In **Patients → Files & studios**, select a case photo or STL. Choose **Review for chart** in Rim, Smile or the arch viewer to sign a measurement and compare it with an earlier reading on the same source.

Open **Patient 360** for the schedule, tooth chart, case files, care plans, billing and department views. **Dental studios** includes Rim alignment, Smile AI, Ortho, Auto Splint and arch measurements. **All Flutter apps** returns to the original Flutter workspace in the same window. Use fictional data only.

Read the [desktop guide](HOSPITAL-1.md), [operations guide](OPERATIONS.md) and [measurement research](PRECISION.md). The integrated desktop release uses bundled web modules alongside Flutter. The native Flutter development build alone does not show Patient 360.

## Existing Flutter modules

[Rim alignment](RIM-ALIGNMENT.md) appears in Oyudent Ortho and Jaw Studio. Try a frontal view and both profiles using fictional material. Closing the comparison returns to the open study.

The [universal Mac application](MAC-INTEGRATED.md) and the Windows package use the same bundled Flutter workspace. See [Workforce](WORKFORCE.md) for leave approval, expiry alerts and gross pay planning, [Care coordination](COORDINATION.md) for doctor-owned tasks, and [Record exchange](EXCHANGE.md) for the single-patient FHIR R4 JSON preview. The new branch-specific review panel in Management remains admin-only.

No local DenCT paired data is packaged. The integrated Ortho studio falls back to the teaching atlas. Use only authorized test material.

See [Auto Splint 0.4.1](AUTO-SPLINT.md) for the new comparison workflow, projected-area navigation, test results and references. [Project chats](PROJECT-CHATS.md) now retains separate device-local requests and follow-ups for 15 modules.

For the integrated Windows build, run `flutter build web --no-pub --no-web-resources-cdn --no-web-content-hash` and then `tool/package_integrated.ps1` with the WebView2 libraries and embedded Python 3.12 paths. Use a fresh `-Root` for repeat builds. The ZIP contains a Windows executable with a single embedded Flutter workspace for the demo, the main PC and four workstations. The workstation connection file contains the server address and public certificate. Sharing is opt-in and stops when the main window closes. Review the [network and phone setup](QUICKSTART.md).

Start with the [Windows and workflow guide](QUICKSTART.md). Choose **All Flutter apps** for the original app directory. A signed-in administrator can open **Apps** from Management and a linked doctor can open it from My day. Reception, billing, lab, stock and patient accounts keep their dedicated workspaces. See [clinic reports](TAILAN.md), [shift planning](STAFFING.md), [HandCue](HANDCUE.md), [Smile AI](SMILE.md) and [project chat starters](PROJECT-CHATS.md).

The two offline studio assets are prebuilt for Flutter. To regenerate them after a CAD change, run `node tool/prepare_studios.cjs <path-to-Oyudent-Ortho-0.6.0.html>` with the matching Ortho release and the existing CAD teaching inputs. The script checks the Ortho digest and both integration points. Rebuild Flutter after changing assets. The packaged launcher's `--check` flag checks a temporary database and does not open the UI. The older `tool/package_hospital.ps1` is for the separate native development build only.

Use **fictional records and synthetic scans only**. The database and exported files are unencrypted. This preview has no clinical validation.

## Start the Windows web preview

Double-click **Start Hospital.cmd** in the clinic folder. Keep its window open while testing. The launcher opens [Oyudent Hospital](http://127.0.0.1:8791/) and starts the test API on port 8795. Both listen only on this computer. Press Ctrl+C in the launcher window to stop both services.

The app launcher opens in demo mode. Use **Schedule** and **Patients** for reception. Open **Apps** for the other workflows. Only a signed-in administrator sees **Удирдлага** (**Management**). Open **Эмнэлэг** (**Hospital**) for shared sign-in, staff and branches, doctor invitations and API sync. The first shared sign-in lets you create a test administrator. The [patient portal](http://127.0.0.1:8791/?portal=1) requires a linked test patient account. The shared test database is separate from the browser demo and is saved under `%LOCALAPPDATA%\Oyudent\HospitalPreview\test.sqlite`.

The launcher uses the project's portable Python runtime when installed, otherwise Python 3.10+ on PATH. A fresh checkout needs a Flutter web build first. From this folder run the following commands after installing Flutter with web support.

    dart pub get
    flutter build web --no-pub --no-web-resources-cdn --no-web-content-hash

This web build includes the advanced Jaw Studio. Windows desktop compilation uses a separate native toolchain.

## Dental chair

For a single PC, open [chair sign-in](http://127.0.0.1:8791/?chair=1) after setting up the shared clinic. For multiple PCs, follow [the private HTTPS setup](CHAIRS.md). Keep one shared workspace on the clinic PC. Attach the scan and photographs to the correct patient and named case in **Patient records**. Local scanner folders are never shared automatically.

Open a visit in **My day** and confirm the chart number. The chart checks for newly attached files when you select a tool.

- **CBCT** opens one saved study directly or asks you to choose from multiple cases.
- **Photos** opens the selected case. Scroll or pinch to zoom, drag to pan and double-click to magnify. Use **0** to fit and the arrow keys to change photos. Preview resolution is limited to 4096 pixels on the longer edge. The original files are unchanged.
- In the browser, **Camera** opens a live view on its own or with a selected CBCT. Choose **Enable camera** to start. Face the camera with your mouth closed during calibration. Use the zoom controls to show the mouth. Motion of the lower jaw is an illustration for explanation, without measured joint positions. Close the view and sign out between users.

## Хэл сонгох · Language

Анх нээхэд интерфэйс монгол хэлээр харагдана. Зүүн талын цэсний доод хэсэгт эсвэл жижиг дэлгэцийн дээд мөрөнд байрлах бөмбөрцгийн дүрсийг дарж **Монгол** эсвэл **English** хэлийг сонгоно уу. Сонголт энэ төхөөрөмж дээр хадгалагдана. Үйлчлүүлэгчийн нэр, тэмдэглэл, баримт бичгийн агуулга өөрчлөгдөхгүй.

Mongolian is the default. Use the globe near the bottom of the sidebar or in the top bar on a small screen. The Hospital workspace and patient sign-in page also have a globe. Choose **English** or **Монгол** to switch immediately. Each browser profile and the Mac app remember their own choice when local storage is available. Patient records keep their original text. Some technical viewer messages and macOS menus remain in English.

## Open the workspace

Open **Oyudent Hospital.app** or [Oyudent Clinic in the browser](http://127.0.0.1:8791/). On desktop, use the left sidebar. On a small screen, use the bottom navigation.

Sign in through **Hospital → Shared hospital sign in**. The server selects the workspace using the account role.

| Role | Home screen |
| --- | --- |
| Reception | Schedule, patient registration and contact details, bookings, check-in and the scheduling assistant |
| Doctor | **My day** shows personal appointments, waiting patients and active treatment. **Clinical tools** opens patient charts, plans, imaging, documentation, supplies and personal activity reports. |
| Administrator | **Management** shows the selected clinic’s figures. **Apps** opens the workflows. **Hospital** manages settings, staff, branches, invitations and sync. |
| Billing | Patient balances, invoicing, payments and portal reminders |
| Laboratory | Open cases ordered by due date, with overdue cases marked |
| Inventory | Stock levels and items that are low, expired or nearing expiry |
| Patient | Read-only portal for the linked chart |

Doctor schedules and activity reports use the approved dentist ID for the signed-in account and branch. Clinical staff retain access to shared patient charts and treatment history. Select **Account** for sync settings and sign-out, or **Hospital** as an administrator.

The Hospital preview uses a separate Mac application identifier. Your previous Clinic app and its demo records stay separate. In local mode use one instance per demo store. Earlier local records in formats 1 through 3 can be read by the updated app using the same store. The new format is version 4. Demo attachments live in the app's Application Support folder on Mac and IndexedDB on web. Clearing browser storage can remove the demo.

## Find a patient or visit

- On the original Mac, the updated build is in **outputs → Mongolian → Oyudent Hospital.app**. Save any open work and quit the earlier Hospital build before opening this one. Both versions use the same Hospital demo profile.
- Use **Search patients** on the calendar or press **⌘ K** on Mac or **Ctrl K** on Windows while viewing the front desk. Search by name, phone or chart number. On a small screen, use the magnifying glass at the top.
- Select **Waiting**, **In treatment** or **Completed** to filter the selected day. Select **Appointments** to see the full list again, including cancelled bookings. **All dentists** limits the view to a particular clinician when you choose their name.
- The day list is ordered by time. Select a row for visit details. In wide windows use **Chair view** at the right of **Daily schedule** to see appointments by provider and **List view** to switch back.
- Use **Day**, **Week** and **Month** to change the calendar. Select a date to update the schedule. Colored dots in Week and Month identify dentists with bookings, excluding cancellations. Use **Today** to return.
- On wide windows, the arrows next to the Oyudent logo collapse the sidebar.

## Try one case

1. In **Apps → Patient records**, choose a fictional patient. Review allergies and medical notes, add dated medical or dental history and attach a PDF.
2. In **Digital dental twin**, choose **New case**. Add a photo, one complete DICOM series or ZIP and upper or lower STL, PLY or OBJ scans. **Open case scans** sends the selected case to Jaw Studio on Mac and web. Verify patient, orientation, scale and alignment manually. The chart, photos and scan files are grouped by case. The viewer does not save a fused anatomical model. Files are limited to 128 MiB each and 256 MiB per case. Start with small studies on low-memory machines.
3. In **Treatment plans**, choose teeth, services, phases and fees in ₮. Review the total and record the approval decision. A staff entry documents a decision. It does not capture a signed consent.
4. In **Billing**, create an invoice, set installments and record a partial payment. Check the remaining balance. This is a ledger without a payment processor.
5. In **Inventory**, receive a material lot with its expiry date. Select that lot and quantity when recording treatment from the tooth chart. Saving the treatment also records the stock deduction. Check the lot history.
6. In **Dental laboratory**, create a prescription, optionally attach an STL up to 100 MiB, export the ZIP for manual transfer and track the work through production, receipt and fitting. The app does not send files externally.
7. Select the dentist and period in **Doctor dashboard**. Compare visits, chair time, tooth treatments, invoiced amounts and cash collected. Collections use the payment date.
8. In **Documentation**, find a visit, draft a note, check it against the record and confirm review before saving. **Clinic assistant** supports search and proposed booking times. Built-in features work offline. Optional rewriting requires a separately installed local Ollama model on desktop. It sends the draft to the local model only when requested.

## Scan folders and lab handoff

1. Open **Apps → Scan folders** (**Аппууд → Зургийн хавтас**) or the folder icon in the standalone CBCT viewer. Choose separate, non-overlapping folders for CBCT and oral scans. Use the desktop app or a supported desktop browser such as Chrome or Edge. Browser access may require permission again after reopening the app. The preferences belong to this computer or browser profile, so use dedicated folders containing only test files. **Forget folder** removes the saved connection.
2. Browse a folder to list recent files and search by name. **Refresh folder** picks up new exports. Store each loose DICOM series in its own subdirectory, or select one ZIP. Choose upper and lower surfaces individually. Confirm the patient and arch before attaching a file from **Patient records → From scan folders**. Folder preview alone makes no patient record.
3. Open **Apps → Dental lab → New prescription**. Find the patient and dentist, choose a previous lab or enter a new name, select FDI teeth and search for a shade code. Swatches are approximate. Add the work, due date and optional STL, then save. Saved order names populate the lab picker for that branch.
4. For an order with an STL, choose **Segment teeth**. Pick a tooth, mark its visible surface, rotate and repeat. Use **Erase**, **Undo** or **Redo** to correct the selection. This tool supports up to 2 million STL triangles. **Export marked ZIP** includes the unchanged original, prescription and one open surface per marked tooth in the original coordinates. The prescription lists any unmarked teeth. Closing the tool clears the markings. The regular **Export ZIP** omits surface markings. Neither action sends a file to a lab.

## Doctor approvals, attendance and automatic sync

Use **Hospital → Shared hospital sign in** in the Flutter workspace. The local demo keeps its own sample doctors and attendance. It never sends those records to the shared server. Restart the preview service after updating the Python API. On Windows, run **Start Hospital.cmd** again after stopping the previous preview.

- **Auto sync** is off by default. Enable it under **Account → API sync** or **Hospital → API sync** for administrators to check for changes every 20 seconds while a staff screen is active. The setting is remembered on this device. Checks pause in dialogs, while entering text and when the app is in the background. The client checks the revision first, downloads state only on a change, and keeps scan bytes out of these requests. A conflicting save still requires the user to refresh and review the change.
- **Hospital → Doctor invitations → Invite doctor** lets a branch administrator choose an existing doctor account or enter a new username. Existing accounts receive a request in their shared hospital inbox. For a new login, privately pass the one-time code to the intended doctor. The doctor chooses **Use invitation code** on the sign-in screen, reviews the branch and details, and approves with a new password or declines. Codes expire after 72 hours. The server stores only a digest. Cancel and reissue a lost code. No email or SMS is sent.
- A doctor login created under **Staff & branches** opens the invitation inbox until approval. The administrator selects that username under **Doctor invitations** and the doctor chooses **Review invitation → Approve and join**. Refresh reception and book against the newly linked doctor. Earlier demo or starter profiles with similar names keep their original appointments.
- **Apps → HR attendance** lists all doctors in the branch. Administrators can clock them in and out, add missed shifts, and correct either time with a reason. Corrections retain prior values and the editor. Daily and monthly totals combine completed shifts per doctor and count overnight shifts on the start date. The daily overtime threshold defaults to 8 hours and is adjustable for the report. It is a reporting convention. It does not calculate pay.

### Shared API integration

The test API listens on this computer at `http://127.0.0.1:8795/api/`. A compatible deployment can override the server origin at build time with `--dart-define=OYUDENT_API_BASE=https://your-server.example`. The client appends `/api/`. The bundled Python server remains loopback-only. Other PCs require a separately deployed compatible service and allowed web origin.

| Endpoint | Purpose |
| --- | --- |
| GET revision | Read the current revision without retrieving records |
| GET state | Read authorized branch records, doctorRequests and the approved doctorId for this branch, if linked |
| POST save | Save reviewed changes with the current revision, including attendance |
| POST doctor-requests | Invite with user, name and optional specialty, room, phone and email |
| POST doctor-requests/respond | Respond as the invited doctor using id and a decision of approved or declined |
| POST doctor-requests/cancel | Cancel a pending request by id as the branch administrator |
| POST doctor-invitation/preview | Review a new login invitation using its code |
| POST doctor-invitation/respond | Redeem code with a decision and a password for approval |

Use the existing sign-in token and branch header for staff calls. Code redemption is separate from staff login. Never put invitation codes in a query string or log.

## Test multiple roles on this computer

1. Select **Hospital → Shared hospital sign in**. On first use choose your administrator username and a unique password of at least 12 characters. There is no default password. The shared database starts with a fresh fictional clinic. Local demo changes are kept separate.
2. Open **Hospital → Staff & branches** to create branches, add accounts, disable accounts or review the activity log. Roles cover administration, doctor, reception, billing, laboratory, stock and patient. The server restricts each account's data and actions. An administrator can use **Change branch**. Patient identities, history and case files are shared across branches for authorized roles. Schedules, dentists, services, tooth treatments, plans, billing, stock and lab orders belong to their branch.
3. Enable **Auto sync** in the account or hospital settings, or use **Refresh records** after another session saves changes. A conflicting save requires a refresh and a fresh review. Sign out when finished. Shared sessions expire after eight hours.
4. Link a patient account to a branch and chart. Open the [patient portal](http://127.0.0.1:8791/?portal=1) on this Mac and use that account. It has read-only access to that patient's appointments, approved plans, installment details, recorded payments and reminders. Reminders appear inside the portal. There are no SMS or email deliveries.

## Restart services and back up test data

On the original Mac, double-click **Start Oyudent services.command** in the outputs folder if the local services have stopped. Leave its window open while testing. It uses the existing source folder and the shared database in `work/hospital-data/hospital.sqlite` beside the outputs folder. Local demo mode in the Mac app works independently.

For a separate developer installation, run the following from the project folder with Python 3.9 or later and a built web app. Use a separate terminal for each server. Substitute the extracted web archive directory for `build/web` when using the packaged web build.

    python3 -B server/hospital.py --database "$HOME/.oyudent/hospital.sqlite"
    python3 -m http.server 8791 --bind 127.0.0.1 --directory build/web

The shared service listens on 127.0.0.1 port 8795. Keep both services private to this machine. The other computers in a hospital cannot connect to this preview. Use the actual database path when backing up. Choose a new output name each time.

    python3 -B server/hospital.py --database "$HOME/.oyudent/hospital.sqlite" --backup "$HOME/.oyudent/test-copy.sqlite"

The backup includes shared accounts, records and files. Store it privately. Demo data is separate. Run the server tests from the project root with `(cd server && python3 -B -m unittest -v test_hospital)`. The Flutter integration tests use Python and a temporary local database.

Before any real deployment, plan secure multi-device hosting, encryption, access and audit review, recovery testing and clinical validation. The tooth chart is a schematic adult dentition and jaw tracking is an experimental visualization.

## Try one patient visit
1. Select Patients, then Register patient. Enter a fictional name and phone number.
2. Select Book appointment on the new patient's profile. Choose a dentist, service, date, start time and duration. Save the booking.
3. Open the appointment and select **Check in**. Reception stays on the schedule. The assigned doctor opens **My day → Waiting patients → Open visit**. If using another staff session, refresh or enable auto sync. In the demo or as an administrator, use **Apps → Clinical visits → Resume visit**. Select **Start treatment**, choose a tooth, then **Mark examined** or **Record treatment**. The active visit stays visible when browsing other dates. **Complete visit** stops the clock and keeps the examined teeth in the visit summary.
4. Search the patient directory by name, chart number or phone to revisit their appointment history.

The optional chair view groups appointments by doctor and chair. Use **Apps → Doctors** to add or edit a provider’s specialty, room and contact information. Select a date in the month or week calendar to see its daily agenda. Filter by dentist or open a visit for check-in or cancellation. Cancelling releases the time slot while retaining the appointment in the patient history.

## Record a tooth treatment
Open **Apps → Services** to add or edit a service name, category, fee in ₮ and default duration. The starter fees are examples. Open **Apps → Patient charts** and select the 3D chart icon beside a patient. Switch between the upper and lower permanent arches, click a tooth or its FDI number, and choose Record treatment. Each entry saves the service and fee at the time of the entry, products, lot, notes, dentist and treatment date. Existing appointments and patients from the original prototype are retained.

## Clinic assistant
Open **Apps → Assistant** and try “Who is waiting today?”, “Show Dr. Anu’s schedule tomorrow” or “Examined teeth for PT-0001 today”. Built-in mode works offline. Use a full patient name or chart number and the date in YYYY-MM-DD format for a historical lookup. Reports use the current device’s clinic records.

For bookings, try “Book Cleaning for PT-0001 with Dr. Anu tomorrow”. Select the patient, doctor and service if needed and review the proposed date. The search uses 15-minute start intervals between 09:00 and 18:00, with the selected service’s duration. Choose a time and select Confirm booking to save it. The clinic checks for conflicts again when saving.

On the desktop app, Input mode also supports Ollama on the same computer. Start the local Ollama service, check the installed model name with `ollama list`, enable Ollama and enter its name. The app sends the typed request and date to the loopback endpoint. The clinic looks up records and performs the booking locally. Built-in mode is available when the model is offline.

## CBCT viewer

Choose **Apps → Jaw Studio**. This opens the viewer without selecting a patient. To see a chart number in the title, choose **CBCT** on a patient row in **Apps → Patient charts**, in a clinical profile, on a chart or in a clinical visit. The chart number stays in Flutter for reference. Use the back arrow to return to the previous screen. Files opened directly in the viewer last for that session. To keep a study with a patient, attach it through **Apps → Digital dental twin** and use Open case scans. Verify the correct chart and series yourself. Use the synthetic demo or approved test data only. This research prototype has no patient matching or clinical validation.

### Mac and web · Jaw Studio

**CBCT** opens the same local Jaw Studio in the Mac Flutter window and the web app. It starts with a synthetic study. In **Four views**, the three linked slices appear alongside the rotatable 3D surface. Use **Panoramic**, **Compare 3D**, **Patient view** and **Movement** for the other workspaces. In **Oral scans**, choose **Open upper** or **Open lower** for an STL, PLY or OBJ in millimeters. The synthetic study includes oral scan examples. **Tooth studio** contains crown separation, root review, movement simulation and guard drafting. Drafts are for research only.

The Mac **CBCT** menu is available while Jaw Studio is open. Press Command–1 for four views, Command–4 for oral scans, Command–T for Tooth Studio or Command–J for jaw tracking. Command–[ closes the active Studio dialog.

Choose **Start jaw tracking** to load the local face model on demand. Choose **Enable camera** and approve access if prompted. Face forward with your mouth gently closed during calibration. Use **Front**, **Side**, **Follow head**, **Recalibrate** or **Stop tracking**. **Start camera** alone is a preview. Camera frames are processed on the device without audio. Tracking is an illustrative animation, not a measurement. The model and runtime are bundled. Optional learning from reviewed settings is controlled separately and starts off.

The Mac runner registers a WebKit platform view. Flutter serves the bundled `web/jaw` assets while the route is open on 127.0.0.1, preferring port 48776. This listener accepts read-only static asset requests. It has no upload or patient endpoints. A fallback port isolates learning preferences if another instance already uses that port. The Mac window uses native Open and Save dialogs. The web app embeds the same files in a same-origin frame and needs a secure context for camera tracking. Both versions use Rust WebAssembly, WebGL 2 when available and a software rendering fallback. The external Windows ToothSeg service is separate.

### Quick viewer · macOS, Windows and Linux

On Mac, **Quick viewer** opens an independent native Rust study over Jaw Studio. Return with Back. Studies and learning preferences are separate. The Windows and Linux desktop builds currently have the native viewer only. The CBCT route is hidden on native phone builds.

Use **Try synthetic scan** for an offline test. Choose **Open DICOM or ZIP** for one full series of uncompressed little-endian DICOM Part 10 files. Select multiple slices together, one spatial multi-frame file, or a stored or deflated ZIP. Compressed DICOM pixel formats, multiple series and inconsistent geometry are rejected. Caps are 512 MB of input, 512 MB unpacked, 32,768 frames and 160 million voxels. Actual memory use depends on the study. Slices follow acquisition axes and may be oblique. Check orientation against the source. The displayed mesh is sampled and the interactive preview is simplified.

The native screen uses Dart FFI and a dedicated worker. Rust reconstructs and rasterizes on the CPU. Drag to rotate, scroll to zoom, switch planes and scroll to change slice. The controller allows one outstanding frame and retains the latest request. The native window has no dependency on a dedicated GPU or an AI service. Quick viewer covers viewing, thresholds and local learning.

**Local ML suggestions** starts off each time a study opens. Enabling it on a local import requests descriptors from the worker. **Learn reviewed threshold** keeps up to 128 distinct reviewed examples in device preferences. Numeric features, normalized settings and a sampled fingerprint are sensitive derived data. No raw scan, name or chart ID is saved by the learner. Examples are shared by users of that app profile and are not encrypted by the learner. Disable to stop, or **Clear local examples** to erase the group. Demo mode never trains. Suggestions are estimates of user preferences. After four comparable examples the model suppresses predictions that fail to beat defaults in leave-one-out checks.

### Build and verify

Flutter 3.47.2 and Dart 3.13.2 were used here. Install stable Rust with the matching target on the build machine. The native build hook compiles `rust/lib.rs` into a bundled library using `rustc` on PATH. End users receive the library in the app. For Windows x64 use the MSVC Rust host, the Flutter Windows build tools and `tool/build_windows.ps1`. For universal macOS builds install both Apple Rust targets. On a Mac with Apple Silicon, use `rustup target add aarch64-apple-darwin x86_64-apple-darwin`. The web runtime is prebuilt and requires no Rust installation.

    flutter pub get
    flutter analyze
    flutter test
    flutter build windows --release
    flutter build macos --release
    flutter build web --release --no-web-resources-cdn

Run only the platform build matching the build host. Run `rustc --edition=2021 --test rust/lib.rs -O -o engine_tests` and the resulting executable for the Rust checks. The desktop tests also reconstruct the bundled 208-slice synthetic scan. Use a target PC to check startup, drag responsiveness, repeated import, moving between planes, closing a study and the ML-off path before deploying. The Mac preview uses a separate application identifier for test data.

## Develop with Flutter
The Flutter source is in oyudent_clinic. It was built using Flutter 3.47.2 and Dart 3.13.2.

    flutter pub get
    flutter run -d macos
    flutter run -d chrome --web-hostname=127.0.0.1 --web-port=8791
    flutter analyze
    flutter test

The compiled web demo is packaged separately. The source archive includes Flutter platform projects for Android, iOS, macOS and Windows. Native releases require the corresponding platform toolchains. The Android Gradle configuration expects JDK 17–25.


## CBCT restoration tools

Open **Design** in the scan workspace. On the installed DenCT teaching case, **AI Crown** creates a copy based on visible anatomy, **AI Veneer** starts on an upper incisor, and **AI Bridge** and **AI RPD** open on the lower arch. These teaching tools use models trained on generated examples. The example is separate from linked patient charts.

For personal studies, **AI Veneer**, **AI Bridge** and **AI RPD** use the current registered oral scan or one local STL. Unlock a matching encrypted lab model from Oyudent Crown Trainer. Jaw Studio generates the 3D design locally and updates it as the site and controls change. The separate trainer handles 3Shape folders, training and optional questionnaires. The **Practice** example uses synthetic data and separate weights.

**AI Crown** accepts an optional crown model and supports five tooth forms. Each of the four tools has an **Export STL** action. The file contains the generated mesh in the original oral scan coordinates (mm). The exporter checks mesh integrity. Fit and occlusion remain unverified.

See the [Jaw Studio workflow and limitations](../cbct-jaw-studio/README.md#ai-restoration-design). The designs are for research only.
