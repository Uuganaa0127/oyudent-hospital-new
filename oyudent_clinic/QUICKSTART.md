# Oyudent Hospital 1.1.1 · Windows x64

Use version 1.1.1 (build 11) on the main PC and all workstations. Close the old test app and back up its profile before switching. Extract to a fresh directory. Existing test workspaces use the same storage location.

Close 1.1.0 or earlier and install the full 1.1.1 ZIP once. Keep the versioned application folders beside one another to retain the sample profile. Later versions download and verify a published Windows ZIP when the integrated desktop workspace opens. Use **Settings** at the top right to turn off automatic downloads, check manually or see progress. **Restart and apply** starts the new copy, keeps the previous folder and redirects matching Hospital shortcuts after startup succeeds. Save work on all stations before restarting the main PC. **Refresh clinic data** only reloads records. The legacy passport-only preview needs a manual upgrade.

## Dentist and reception testing

Run **Start-Dentist-Test.cmd** on Windows or choose **Dentist sample** on Mac. Fresh samples open as an orthodontist. Select **Ortho Studio** directly on the bottom menu. **Dental studios** contains the other tools. For an attached scan, open the patient chart and choose **Files & studios**. Opening a studio from the bottom menu always starts without a linked patient.

An administrator can use **HR → Doctors → Edit specialty** in the current branch. Select a specialty or enter one, review the menu preview and save. Refresh the dentist window to see the change. Orthodontics adds Ortho Studio, prosthodontics and restorative dentistry add Oyudent CAD, TMJ or TMD adds Jaw Studio, and cosmetic dentistry adds Smile AI. Other specialties retain the default menu. Older samples keep their saved profiles.

Settings is in the top-right corner for every role. Equipment, Equipment Care, stock, Smart Supply and shift reports are outside the dentist workspace.

## Try a reception shift

Run **Start-Desk-Test.cmd** to open Reception directly. In another desktop sample, click the current role at the top, then choose **Reception** under **Choose a demo role**. Use **More** for tools that do not fit on the bottom bar. Use fictional records and payments only. Existing samples keep their saved visits.

1. **Today** shows the queue, attendance, outstanding balance and next action. Search for **Bilguun Enkh** and select the **10:30 Bridge try-in** in a fresh sample. For a first visit, use **Add patient** with a name and phone, then **New booking** and staff **Check in**.
2. For Bilguun, choose **Check-in QR → Create private link → Open form here**. Enter `00000002`, select **Continue → I have arrived**, then note the ticket number. Close the form. Under **Queue display**, create a TV link, choose **View TV** and **Call** the ticket. Only ticket numbers appear on the public display. **Notify doctor** sends a separate alert inside Hospital.
3. Before treatment, use **Consent QR** to enter and review the clinic’s approved wording. After a completed visit, try **Feedback QR** for a single 1–5 rating. Open **Responses** to check the decision or rating. The sample previews forms on this computer. A separate phone or TV needs the main clinic server and a trusted HTTPS connection on the clinic network. Share expiring links privately. Matching a registered phone number sends no SMS and does not establish identity. A recorded response alone does not complete the clinic’s consent process.
4. **Messages** covers reminders, confirmations, delays, callbacks and the waiting list. Check contact permission and recipient, then **Approve draft → Copy approved text**. Send through the clinic’s messaging app and choose **I sent it** only afterward. Select **Patient confirmed** after a reply. In the sample, stop before sending. Use **Find a slot** to compare openings over the next 31 days. Check unverified hours with the dentist and get the patient’s agreement before booking.
5. **Payments → Check out** lists completed visits. Check for an existing invoice before creating one. Use **Record payment** for verified partial or full amounts. Enter a transaction reference for QPay or a bank transfer. Review **Outstanding** and **Settled**. Recording payment moves no money and issues no eBarimt receipt. Use **Reports** to review collections, visit outcomes and survey totals.
6. **Shift handover** covers today and tomorrow in clinic time. Check waiting and active visits, completed cases by dentist, upcoming bookings, missed visits, cancellations, callbacks and day totals. Add optional instructions without clinical notes or private contact details. Verify the branch and select **Send to next shift**. This saves a branch snapshot for Reception and administrators. The incoming receptionist opens one of the 12 latest **Recent handovers**, selects **Confirm received**, then checks **View current schedule** for later changes.

## Lab, Finance and HR shift review

Run **Start-Operations-Test.cmd** for a fictional administrator shift. Open **More → Branch summary** to return. Select a row to review its records. Each role sees its permitted work in the current branch. The CSV contains counts, check status, date and branch number. Do not add the rows together, as an overdue case can also be on hold. Refresh before handing over. If a service fails to load or the date or revision differs, the app suppresses export until the records agree.

1. **Laboratory → Lab cases** opens the case queue. Check the prescription, tooth numbers, requested shade and deadline. Choose **Put on hold** to record an issue. **Resolve hold** requires a correction note, the lot and two manual checks. **Sign QC** records a technician or administrator review before new receipt transitions, including work already in production. Update any older workstation before it attempts to sign a job. Existing received jobs keep their history. A technician cannot record a clinical fitting. Use **Passport** on a received case and check that its material lot matches the signed lot. QC does not inspect a physical restoration automatically.
2. **Finance → Reports** opens the collection and supplier queues. Use **Day close** to enter opening cash and independent totals. Cash includes the opening float. Other methods use receipts less settled expenses. Enter zero for unused methods. Explain differences before saving. A second count requires a reason and preserves the first. Later changes to the recorded totals or number of movements flag a recheck. This is a reconciliation log. It does not post adjustments, lock the books, move money or issue a tax receipt.
3. **HR → Staff** lists actions for contracts, attendance, leave and pay. Open **Leave** to inspect requests, annual balances and affected appointments. Schedule changes remain separate. **Doctor shifts** and **Time log** handle doctors and other employees respectively. **Payroll** separates drafts, approved amounts awaiting payment and completed records. Review changes to rates, hours and leave before approval and payment. A blocked draft requires correction and a fresh review. Never record a real payment before verifying the transfer. Payroll deductions are manual and the register does not post to Finance.

All figures in a fresh sample are fictional. Keep patient and staff data out of the sample. Do not share private codes or payslip files.

## Front desk and health reports

The fresh desktop sample includes a completed consultation and a dentist's draft for **Ariunaa Bold** on the previous day. Use the top role button to switch accounts.

1. When the clinician finishes a visit, its chart and date appear in the reporting queue. A linked dentist can prepare an **ЭММ-18** draft from their own completed visit. Missing information can be added later. Closing the draft keeps the visit in the queue.
2. In the administrator's **Front desk**, select the previous day, Ariunaa’s completed consultation and **Visit report → Review**. Verify the clinician's source and missing details before **Save classification**. The sample intentionally leaves one answer unknown. Use **Print visit** for a confidential working copy. Use **Health reports** for the monthly or annual totals, year-end resource review, print preview and aggregate CSV. Corrections retain prior versions.
3. Follow the assigned official forms, signature requirements and approved reporting system. No health reports are transmitted automatically. See **TAILAN.md** for the scope of the working drafts.

## Clinic and lab floor plans

Run **Start-3D-Test.cmd** from the extracted Windows folder to open the sample chair map. It keeps fictional data in a separate local profile beside the app. Use the regular Hospital launcher for a shared clinic. Only administrators can change a branch layout.

1. Open **Schedule → 3D chairs → Edit layout**. Set the room size in metres, draw walls and add chairs. Drag or rotate an item, change its type and assign a dentist. Select a wall or chair to edit or remove it. Use **Save layout** to apply the plan. Move a dentist with upcoming bookings to a replacement chair before removing the old one.
2. Select a chair to see the current visit status separately from the booking time you are exploring. A scheduled or checked-in patient may still be outside the room. **Mark occupied** and **Mark empty** record a staff check for 30 minutes. **Use schedule** clears the check. A staff check never changes a booking or finishes treatment. The map does not use room cameras.
3. Register machines under **Equipment → Add equipment**. In **Equipment → 3D lab → Edit layout**, choose a machine, click **Place machine** and save. Removing a machine from the plan keeps its equipment record. The sample uses simulated readings. On the host, configure equipment status files for real readings. Missing data is shown separately from an idle machine.

## Patient registration and attendance

1. Open **All patients → Add patient** and enter phone number and name. Follow a matching phone number to an existing chart or confirm the number is shared.
2. Clinicians can use **Edit profile** for medical history and **Chart & notes → Clinical note → Check-up** to add a signed note after registration.
3. Reception and administrators can select **Mark missed** after an unchecked booking ends. Use **Undo missed** to restore it if the slot is still available. A missed visit requires staff confirmation. Rescheduling and cancellation do not count against attendance.
4. Open **Attendance history** on the patient chart to review the dates. The percentage is completed visits divided by completed plus confirmed missed visits. Doctors see only their own appointments. In a fresh sample, **Ariunaa Bold** has one completed and one missed visit.

## Finance and phone alerts

Open **Try sample clinic** to test without touching a clinic profile. The new sample includes four invoices, three payments, a supplier bill and a paid expense. Existing samples keep their own data. **Start-Phone-Test.cmd** opens a separate test profile beside the extracted package. Close any other Hospital window before switching.

1. Open **Equipment → Phone alerts → Wi-Fi display → Pair a phone**. Scan within five minutes on the same trusted network. Keep the page open for live updates. The sample starts with one maintenance reminder and two low-stock alerts. The displayed address without the QR fragment checks connectivity only. A page request can come from a scanner preview. Look for **Phone paired**.
2. Open **Finance** as Administrator or Finance staff. Use **Collections** to review installments and open a chart. **Expenses** records paid purchases or supplier bills with partial settlements. **Reports** exports the cashbook. **Journal** shows gross debits and credits before tax adjustments.
3. Use **Taxes** for monthly VAT reconciliation and 2027 estimates. Enter verified taxable income, deductible input VAT, insurance bases and health rates. These estimates exclude special regimes, credits and annual return adjustments. Confirm the applicable treatment with your accountant.
4. On the real local Hospital host, an administrator can use **Finance → Setup** to retrieve a company TIN from eBarimt with its registration number, load the district and tax product lists, and check the registered local PosAPI installation. Verify the seven-digit service classification separately. A legal article number does not identify an eBarimt tax product. Enter only the codes that apply to the sale.
5. **eBarimt** supports fully paid, domestic consumer service invoices with one classification and one tax treatment, inclusive of any VAT. Use reconciled cash, card or bank payments. Separate mixed sales before entry. Product sales, city-tax sales, B2B receipts, partial-payment issuance, refunds and tax return filing require a separate approved workflow.
6. Review the paid invoice, prepare a draft, then queue it. Only an administrator on the real host can confirm sending to the local POS. The sample cannot issue receipts. A POS receipt ID confirms local issuance. Verify government delivery separately in your POS system. If a reply is lost, reconcile the record there before taking any further action. The receipt QR and lottery number appear only on the issue screen.

## HR and doctor invitations

Open **Start-Finance-Test.cmd** in the extracted folder to land on Finance. Switch to **HR** in the bottom menu as Administrator. The sample is fictional. A fresh sample includes three employees, a leave request, shifts and a draft payslip.

1. Open **HR → Doctors → Invite doctor**. Select an unlinked booking profile only after checking the doctor's identity. Its existing bookings will follow that login. Otherwise choose **Create a new profile**. Existing accounts receive an invitation in Hospital. For a new username, copy the private code once and share it directly with that person. It expires after 72 hours. Cancel and reissue lost codes.
2. To try both sides in the same sample, click **Administrator** at the top and choose **Join with code**. On a shared installation use the same clinic's sign-in screen. Confirm contact details and specialty, accept, create a password and sign in. Existing users sign in to review their inbox. Doctors see their own appointments. The clinic's existing shared clinical chart permissions still apply.
3. **HR → Staff** links approved doctors to employment records. **Employment** sets dates, rate, annual leave and license expiry. **Profile** stores department and onboarding details. Use **Leave**, **Doctor shifts** and **Time log** for attendance and requests. Ending employment does not automatically revoke login access. Disable the account separately.
4. Review hours, rates and manually entered deductions in **Payroll** before approval. Record payment only after the actual bank transaction. CSV and printed payslips contain sensitive employment data. The payroll register does not transfer funds, calculate statutory withholding, post to the Finance journal or submit returns.

For live configuration consult the [ITC PosAPI guide](https://developer.itc.gov.mn/docs/ebarimt-api/9ebc8iaq69ipw-posapi-3-0-sistemijn-zaavar). Ask your operator to link the assigned POS and company TIN. Approve the incoming PosAPI request in your business eBarimt account. Use **Finance → Setup → Load official codes** for district and tax product suggestions. Confirm the separate seven-digit classification and VAT treatment with your accountant. If government lookups fail, wait for a verified list before issuing a receipt.

## Start Oyudent Hospital

Extract the entire folder and open **Oyudent-Hospital.exe**. This is the only staff application. The files under runtime and server are support files. Keep them together.

- Choose **Try sample clinic** for an isolated practice workspace with four chairs, example patients, lab cases and passports. Click the role name in the top bar to switch between Administrator, Reception, Dentist, Laboratory, Billing and Inventory. Sample records persist locally. Use fictional data only.
- Choose **Open Hospital** for the existing local Hospital profile. For a shared clinic, open **Clinic network setup** and select the main server or connect a workstation. Update the host and workstations together. Sign in with a clinic account.
- **Previous offline demo** retains access to the older browser-stored sample. The separate chair prototype's fictional visits and external monitor configuration are not imported. Do not copy prototype data into a clinic database.

### Book a visit

Open **3D chairs** or **Schedule**. The map uses your current branch’s dentists and assigned rooms. An unassigned dentist has their own schedule. Drag to rotate or use the plan view. Choose a time and service or open **AI Secretary** with Ctrl J. Try “Earliest cleaning tomorrow morning” or “Маргааш 10:00 цагт Ану эмчид зөвлөгөө авах”. The assistant works locally. Review the patient, dentist, time and duration. The visit is saved only after confirmation.

Switch to **Agenda** to check in, reschedule or cancel a visit. Rescheduling keeps the cancelled original and the new booking in the same save. Reception has **All patients** and a waiting list. A linked dentist sees their own appointments. Select **Passports** to work with the signed-in lab and warranty tools.

### Monitor equipment

Use the bottom bar to switch between departments. On narrower windows, **More** holds the remaining destinations. Home shows today's work and live status. Select a machine reading to open that machine.

As Administrator, go to **Equipment → Add equipment**. Enter a unique name and select a mill, printer, furnace or other equipment. Choose **Simulation** to test a cycle, or **Read-only file** for a machine that exports compatible status data. Give each machine its own local file on the host. Then open **Equipment Care**, choose the new machine and add a maintenance plan. Add a new record for a replacement machine so that earlier cycles and service logs stay with the original.

Minimize Hospital to keep monitoring. Closing the main host stops monitoring and alerts. Lab staff can run simulations. Administrators configure sources and alerts.

Each device starts in simulation. For actual readings, an administrator can select a local JSON export on the host computer. See docs/machine-example.json for the format. The exporter must provide a unique run ID and a current timestamp with a time zone. Readings older than 90 seconds are unavailable. Never put patient details in equipment names, files or job IDs. A vendor adapter is required if the machine does not export this format.

### Set up phone notifications

In **Equipment → Phone alerts**, turn on **Maintenance due** and **Low stock**. Both are selected for new profiles. If a Telegram bot was already connected before this update, enable these switches explicitly. An enabled switch requires a paired phone channel. Select the correct branch before pairing.

- For the **Wi-Fi display**, choose the computer's private network address and **Pair a phone**. Scan its one-use QR within five minutes on the same trusted private network. Keep the page open and the phone awake. The display is read-only and uses local HTTP. Pair again after restarting the host.
- For **Telegram** background messages, enter a dedicated bot token inside Equipment. Scan its QR and press Start in a private bot chat. This contacts Telegram. Keep the code private. Use Disconnect to revoke pairing. Alerts can share the device type and number, event, mode, time, a short stock reference, quantity and minimum. Keep names and patient details out of equipment exports.

A service reminder appears when either maintenance interval is reached. Record completed work to clear it. Stock alerts count available units across unexpired lots of the same material and unit. An alert appears at or below the highest minimum for that group. Search for its six-character reference in **Smart Supply**. A pending order does not clear a shortage. Receiving enough stock to rise above the minimum clears it. Continued shortages keep the same ID. A later shortage starts a new alert.

The main Hospital database and the per-branch equipment folder are separate on disk. Back up the adjacent .equipment directory as well as the clinic database with the host stopped. The standard database backup alone omits equipment data. Stored Telegram credentials are protected by the current Windows account.

### Equipment Care

Open **Equipment Care** from the bottom bar or the selected machine. Administrators and lab staff can set maintenance intervals in days, completed cycles or both. Use the equipment manufacturer's schedule. Recording completed service restarts the interval. Keep patient details out of all equipment records.

Care records follow the branch, machine slot and source mode. File monitoring uses the completed jobs observed by the monitor. It cannot infer cycles that happened before monitoring began. Simulated cycles and plans stay separate from file readings. If you replace a physical machine in the same slot, review the existing history and create new plans for the replacement. Back up the equipment folder together with the Hospital database to retain cycle counts.

### Smart Supply

Reception, administrators and inventory staff open **Smart Supply** from the menu. Check **More** if it is hidden. Review usable lots, expiration dates and suggested quantities. The forecast uses the previous 28 days of recorded consumption, the selected planning period and minimum stock. Open requests and unreceived quantities are shown separately from stock on hand. Staff with stock ledger access can record consumption or corrections in the stock lots view.

Reception, linked dentists, inventory staff and administrators can request supplies. An administrator approves the request. Inventory staff or administrators then record the supplier and expected arrival. This records a purchase arranged outside Hospital. Hospital never sends a purchase order or payment. For each delivery, enter the received quantity, lot and expiry. A partial receipt keeps the balance open. Each receipt updates the same inventory and movement history used by Operations.

In a fresh **Try sample clinic** workspace, review the overdue mill plan, a printer issue and the pending glove request. Older samples keep their existing records.

**Settings → Advanced workspace** retains the older specialist views. Finish edits before switching. All integrated modules share one Hospital session.

Read the [Hospital guide](docs/HOSPITAL-1.md), [clinical measurement limits](docs/RIM-ALIGNMENT.md), [STL review](docs/PRECISION.md) and [operations instructions](docs/OPERATIONS.md). Use fictional data only.

## Advanced workspace

- **Apps** shows work due, appointments and staff alerts for your access level. Press Ctrl+K or ⌘K on Mac to search from Apps. Enter opens a single result. Escape clears the search.
- **Workforce** lets administrators manage employees, contract and license alerts, leave and gross pay estimates. The leave shortcut opens pending decisions. Approved leave affects shift coverage without cancelling bookings.
- **Care coordination** tracks assigned referrals, recalls, laboratory follow-ups and handovers. **Record exchange** creates an optional, local FHIR R4 JSON file for one test patient.
- **Mac** workstations use the universal app. Select **Join clinic** with the same public connection file from Windows. See the Mac guide in the docs folder.

**Аппууд** хэсэгт ажилтан, гэрээ, лиценз, чөлөө, цалингийн тооцоог **Ажилтны удирдлага** цэсээс нээнэ. Баталсан чөлөө ээлжийн хуваарьт харагдана. Давхардсан цагийг гараар өөрчилнө. **Тусламжийн зохицуулалт** хэсэгт ажлаа эмчид хариуцуулж, хугацаа, явцыг хянана. **Мэдээлэл солилцоо** хэсгээс нэг туршилтын өвчтөний JSON файлыг шалгаж хадгална.

**Testing only. Use fictional records, sample photos and teaching scans.** Local data, backups, downloads and exports are unencrypted. The clinical tools have no clinical validation. Do not diagnose, fabricate appliances or predict outcomes with this build. The Windows package is unsigned.

## Эхлэх

ZIP файлыг бүрэн задлаад **Oyudent-Hospital.exe** програмыг нээнэ. Нүүр хуудасны **Туршиж үзэх** товчоор жишээ мэдээлэлтэй танилцана. Хэл солих товчийг ашиглан монгол эсвэл англи хэл сонгоно.

1. Үндсэн компьютерт **Энэ компьютер** хэсгийг сонгож анхны админыг бүртгэнэ. **Эмнэлэг** хэсэгт салбар, ажилтны эрхийг тохируулна. Хэрэглэгч бүр тусдаа нэвтрэх нэр, нууц үгтэй байна.
2. Програмыг хааж дахин нээгээд **Үндсэн сервер** хэсэгт эмнэлгийн дотоод IP хаягийг сонгоно. **Сервер асаах** товчоор холболтын файлыг хадгална. Зөвхөн .oyuhospital файлыг бусад дөрвөн компьютерт дамжуулна. Үндсэн компьютер асаалттай, програм нээлттэй байх ёстой.
3. Бусад компьютер тус бүр дээр програмыг нээгээд **Ажлын компьютер** хэсэгт холболтын файлаа сонгон өөрийн эрхээр нэвтэрнэ. Нэг үйлчлүүлэгчийг давхар бүртгэхээс өмнө хайна уу.
4. **Smile AI → Утаснаас зураг авах** хэсэгт гарч ирэх хаягаар эмнэлгийн Wi-Fi-д холбогдсон утаснаас орно. IP хаяг, гэрчилгээг шалгаад нэг удаагийн код оруулж туршилтын зураг илгээнэ. Компьютер дээр зургаа хянаж зөвшөөрсний дараа үйлчлүүлэгчийн карт руу хадгална.
5. **Удирдлага** зөвхөн админд харагдана. **Эмнэлэг** хэсгээс сонгосон салбарын тоон мэдээг харуулна. **Эмнэлгийн тайлан** хэсгийн CSV нь хяналтын ноорог. Албан ёсны тайланг автоматаар илгээхгүй.

## Start and connect

Extract the entire ZIP on each Windows PC. Keep all files together. Start **Oyudent-Hospital.exe**. It needs Microsoft Edge WebView2 Runtime and .NET Framework 4.8. One Windows window contains the Flutter workspace, camera and both 3D studios. Use the language switch on the startup screen or inside the workspace. **Open demo** requires no network. Use the connection options on the startup screen for shared data.

1. **This computer** is for the main PC only. Use the initial setup screen to create the administrator with a unique password of at least 12 characters. New workspaces include sample doctors and services and no patients. An existing shared test profile on this PC will reopen. Use **Hospital → Staff & branches** to create the other clinic accounts. Link each doctor to an approved profile. Assign the correct roles and branches. Never reuse the administrator credentials at reception.
2. Close and reopen the application. Under **Main server** select the private IPv4 address on the clinic LAN and choose **Start server**. Pick a stable address on the correct network. Save the public .oyuhospital file when prompted. Copy just this file and the application ZIP to the four workstations through a trusted channel. Keep the key, database and all other profile files on this PC. Keep the main app open. Signing out of the clinic leaves the server available until you close the window.
3. On each other PC select **Workstation**, open that connection file and sign in. This mode verifies the main computer’s certificate and has no independent patient database. Keep the file for reconnecting. If the IP changes, restart the main app with the new IP and distribute the new file. The local certificate is valid for one year. Plan renewal with your administrator before expiry.
4. Register one fictional patient at reception. Check the same chart ID from a second authorized account. Add an example photo and review it on a third PC. The patient list, history and attachments follow access rules. Appointments, staffing, stock and management figures belong to the selected clinic. Active screens check for updates every five seconds by default. Editors and secondary screens can pause updates. Return to the main screen or use **Refresh records** before editing. If another PC saved first, reload and review before retrying.
5. Under **Hospital** the administrator can switch branches. **Management / Удирдлага** shows branch-specific visit counts, staffing, exceptions, balances, inventory and reporting dates. Use **Apps** for booking, charts, attendance, shifts, reports and studios.

The local UI uses loopback ports 8791 and 8795. Close other previews before starting. Only the **Main server** option listens on the selected clinic IP using HTTPS on TCP 8843. Restrict access to the intended workstations and test phone on the private clinic network. The program does not modify the firewall or operating system trust store. Do not expose it to the internet. The main profile is under %LOCALAPPDATA%\Oyudent\HospitalPreview. The database is test.sqlite. Sharing stops if the PC sleeps, the network disconnects or the program closes. There is no offline write queue.

## Camera and studios

- **Smile AI** offers a built-in example. Try Natural, Oval and Square, position the overlay, adjust the shade and slide between views. **AI camera & photos** uses local facial landmarks where possible. Review the patient, chart and case before attaching a comparison. Camera permissions and photo consent are separate.
- **Receive from phone** requires a signed-in clinician or administrator and a running main server. Connect to the same clinic Wi-Fi. Open the exact HTTPS address shown on the workstation in the phone browser. Verify the local certificate and IP with the administrator. Stop if the certificate cannot be verified. Enter the eight-digit code within three minutes. Take or select one sample image. Check and accept it on the workstation. Use **Save to chart** separately after review. Direct phone imports use image-based positioning with manual adjustment. See docs/SMILE.md.
- **HandCue** supports previous tooth, flag and next tooth in a reference chart. Withdraw the hand between gestures. Review the list before copying. Motion zones do not identify instruments or generate clinical notes.
- In **Dentist → Dental studios**, choose **Oyudent CAD** for a manual restoration. Pick a restoration, select the tooth or teeth, then choose the working scan or a study example. Continue through insertion, margin, anatomy, sculpting and contact review.
- **Rim alignment** groups three tools. **Photo alignment** compares a rim with facial reference lines. **Arch measurements** lets you pick two points on one STL and inspect a section. **Splint clearance** maps gaps along an axis between two STLs in the same recorded bite. It cannot confirm the fit or thickness of an appliance.
- **Auto Splint** starts with an editable flat-plane shell. **Night Guard** starts with a contoured shell. Each has an upper and lower synthetic example. These are practice profiles and are unvalidated for fabrication or wear. Inspect the scan, insertion direction, border, shell and contacts. In Shell or Occlusion choose **Preview adjustments**, compare **Before**, **After** and **Cuts**, then **Discard** or **Apply changes**. Use **Review → Find areas** to focus on thin walls and sampled gap shortfalls. Save before leaving the studio. Read docs/AUTO-SPLINT.md for the checks and their limits.
- **Oyudent Ortho** includes the 0.6.0 DenCT teaching case with precomputed candidate layers. Try CBCT, Align and Ortho. The external neural segmentation runtime is excluded. The CAD and Ortho reference guides also describe their standalone editions.
- In **Patient records**, attach practice scans to a case. Choose Oyudent CAD, Auto Splint or Night Guard for STL, PLY or OBJ. A linked case uses the attached scans. Verify the working arch and millimetre scale. With two scans, switching arches swaps the actual meshes. Select Oyudent Ortho for CBCT or STL. Confirm the correct case. Export and review 3D results separately. They do not automatically change the clinical chart.

## Reports and project changes

**Clinic reports** prepares monthly and annual CSV drafts, selected ЭММ-18 fields and year-end resources. Review missing data and confirm the licensed provider’s assigned forms with the relevant health department. Read docs/TAILAN.md for links and exclusions. No government submission is made.

**Apps → Project chats** contains 13 device-local project threads with separate briefs. Describe a change, copy the scoped message and paste it in the matching project chat. The hospital has no ChatGPT login or automatic messaging. Leave patient and employee details out of change requests.
