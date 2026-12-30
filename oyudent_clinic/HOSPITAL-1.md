# Hospital 1.0.1 evaluation guide

Use only fictional records, generated scans and authorized test images. Local storage, database files, backups and exports are unencrypted. This build has no clinical validation or compliance certification. Do not use it for diagnosis, prescriptions, appliance production, real payroll or patient care.

## What opens

Patient 360 is the first screen of the integrated desktop package and the Flutter web build. It uses local JavaScript modules inside the app alongside the existing Flutter workspace. The standalone native Flutter development build does not mount these web modules.

- **Overview** shows the clinic queue. **Schedule** checks for a conflicting appointment for the same patient or dentist in this branch. The central server rechecks all bookings, including schedules hidden from the user. Keep all clinic machines on the same time zone.
- **Patients** supports name, phone and chart number search with Ctrl+K or ⌘K. Register the patient once. Select a booked appointment, check in, start the visit, select an FDI tooth, record a service and finish. Signing a note locks its text. Append a correction if needed.
- **Care & billing** lets a clinician review a draft and an administrator or billing user issue an invoice and post a payment against the remaining balance. Use the full Flutter workspace for multi-stage plans and installment schedules.
- **Operations** includes the front desk, workforce, shift planning, collections, stock and lab. [Department guide](OPERATIONS.md) covers authorized actions and estimate limits. Admin-only management and reporting remain in **All Flutter apps**.
- **All Flutter apps** opens the original Flutter interface in the same window. It includes team and branch management, doctor invitations, Тайлан, handovers, FHIR preview, HandCue, Smile design and project chat starters. Finish edits before switching. Shared users sign in again. Use the Patient 360 button to return.
- **Settings** displays the latest branch audit events for the administrator. Demo records use the existing device-local Clinic v4 demo. The authenticated workspace uses the server. A new authenticated clinic starts with no patients. Edit the starter catalog and doctors before testing your own schedule.

## Case workflow

1. In **Patients → Files & studios**, attach a fictional image or scan. Name the case consistently for related files. Choose a different case for a new registration. An upper or lower scan is unique per case.
2. For a phone on the same trusted network, start the main server on Windows. Choose **Phone** in the chart. Verify the certificate and displayed clinic address. The QR encodes only the endpoint. Enter the separate code, send one JPEG, check the chart and photo, then confirm before attaching. The transfer expires automatically. The Mac standalone mode has no phone service.
3. Choose a specific photo and open **Rim alignment** or **Smile AI**. Review suggested landmarks manually. See [Rim and Smile methods](RIM-ALIGNMENT.md). Opening a tool from Dental studios launches a separate practice workspace. It does not automatically load a chart.
4. For an aligned STL pair, open **Arch measurements** or **Splint clearance**. Confirm the units, coordinates and projection axis. Compare repeated landmarks and vary grid spacing. See [measurement methods and papers](PRECISION.md). The map describes projected distances for that alignment. It cannot establish actual physical contact.
5. Open Ortho for supported CT and STL files, or Auto Splint for surface design. Use the studio's export control before closing. The embedded tools do not automatically add results to the patient record. Attach a reviewed report or write a signed note separately.

## Review a measurement in the chart

1. Sign in as an administrator or approved doctor. Open **Patients → Files & studios** and confirm the case. Use **Check photo** to verify the selected source. Choose **Front**, **Left profile** or **Right profile** for Rim. Smile always expects a frontal image.
2. Complete the landmarks on the linked photo, or open a linked STL in **Arch measurements** or **Splint clearance**. Review pending suggestions, finish a repeat tracing or caliper pair, and confirm the coordinate frame for two arches. Practice images and files opened separately inside a studio cannot send readings to the chart.
3. Choose **Review for chart**. Confirm the name, chart number, case, file IDs, units, measurements and reviewer. Add an optional plain-text note of up to 600 characters. Check the confirmation box and select **Sign and save**. The reviewer is the authenticated account. This is an append-only sign-off in the application, not a digital certificate.
4. For a missing response, select **Retry same submission** in that review. The server uses the same request ID and returns the first receipt if it already saved the record. If you closed the studio, refresh and check **Signed measurements** first. A newly opened study starts a separate review.
5. Reopen **Signed measurements** in the same case or **Details** in **Chart & notes**. The reading is stored in shared history with source identifiers, reviewer, branch, time and comment. Images, raw landmark coordinates, mesh bytes and Smile preview shapes are excluded. Append a correction as a separate signed note.
6. Repeat comparisons require identical source files. Angular comparisons also match the view, tragus selection and pixel radius. Projected surface comparisons match the projection axis, tilts, grid pitch and band. Separate manual caliper pairs are never assumed to mark the same points. A small difference describes repeatability on that input. It cannot establish clinical accuracy.

The studio can stay open while another user edits the clinic. Its dedicated save appends one reading to the current server state. Other chart edits still use the ordinary revision check. Demo mode uses device storage and identifies its reviewer as Local demo.

## One main PC and four workstations

Set up the main computer and add individual staff accounts in **All Flutter apps**. Follow [the LAN guide](QUICKSTART.md) and [Mac setup](MAC-INTEGRATED.md). Use matching 1.0.1 server and client versions. The measurement endpoint requires an updated main computer. Install 1.0.1 on the server before signing on any workstation. Select Join clinic with its trusted public pairing file. Keep the main PC running. The shared database holds one patient list, chart history and files across branches. Schedules and operational records belong to the branch.

The workspace checks revisions every ten seconds when visible and idle. A form or open studio defers automatic replacement. A conflict requires reviewing the latest data. Shared writes are never silently redirected into the local demo. The Patient 360 view signs out after fifteen minutes without interaction. Close the workspace when you leave a workstation.

## Assistant and backups

Department checklists use current counts and explicit rules. Optional handover drafts require an existing local Ollama installation on the main host. Configure Ollama for local use with OLLAMA_NO_CLOUD=1 and set OYUDENT_OLLAMA_MODEL in the server environment to a verified installed local model tag. Restart the services. No model is installed by this build. A user requests the draft explicitly. Only four authorized appointment counts and fixed instructions are sent to the model on the loopback interface. Review the numbers against the schedule. Drafts do not trigger writes, external messages or clinical actions.

To create a verified snapshot, run the following from the clinic source folder with the actual test database and a fresh destination filename on a filesystem supporting hard links.

```sh
python3 server/hospital.py --database /path/to/test.sqlite --backup /path/to/new-backup.sqlite
```

The snapshot omits sessions and unclaimed uploads. It still includes account information and all saved records. Restrict access. Test recovery using a separate copy with the application closed. Never overwrite your working database.

## Verification

```sh
python3 -B -m unittest discover -s server
node --test tool/*.test.cjs
MAC_BASE=/path/to/Oyudent-Hospital-0.3.0-macOS-universal.zip node --test tool/mac/update_rim.test.cjs
```

The optional operations browser check needs Playwright and Chromium. The release tests use synthetic records, mathematical references and simulated model responses. They cannot establish clinical performance. Native rendering, a physical phone, model behavior, a real network and independent patient measurements require separate evaluation.
