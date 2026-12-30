# Oyudent Hospital 1.0.1 · Windows x64

Use version 1.0.1 on the main PC and all workstations. Close the old test app and back up its profile before switching. Extract to a fresh directory. Existing test workspaces use the same storage location.

## Patient 360

Open **Oyudent-Hospital.exe**. Choose the demo, local clinic, main server or workstation. Start with Overview, Patients and Dental studios. In the patient chart, choose Files & studios to open a selected case. All Flutter apps opens the existing hospital modules in the same window. Finish edits before switching. Shared accounts must sign in again.

Update the main computer first. For a patient-linked photo or STL, choose **Review for chart** inside the studio and confirm the source before saving.

Read the [1.0.1 guide](docs/HOSPITAL-1.md), [clinical measurement limits](docs/RIM-ALIGNMENT.md), [STL review](docs/PRECISION.md) and [operations instructions](docs/OPERATIONS.md). Use fictional data only. A resource refresh built from the 0.3.0 installer preserves that original executable and its title bar. The startup screen and Patient 360 show the workspace version.

## All Flutter apps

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
- **Auto Splint** includes the CAD 0.4.1 teaching arch. Inspect the scan, insertion direction, border, shell and contacts. In Shell or Occlusion choose **Preview adjustments**, compare **Before**, **After** and **Cuts**, then **Discard** or **Apply changes**. Use **Review → Find areas** to focus on thin walls and sampled gap shortfalls. Save before leaving the studio. Read docs/AUTO-SPLINT.md for the checks and their limits.
- **Oyudent Ortho** includes the 0.6.0 DenCT teaching case with precomputed candidate layers. Try CBCT, Align and Ortho. The external neural segmentation runtime is excluded. The CAD and Ortho reference guides also describe their standalone editions.
- In **Patient records**, attach practice scans to a case. Select Auto Splint for STL, PLY or OBJ and choose the working arch. Select Oyudent Ortho for CBCT or STL. Confirm the correct case. Export and review 3D results separately. They do not automatically change the clinical chart.

## Reports and project changes

**Clinic reports** prepares monthly and annual CSV drafts, selected ЭММ-18 fields and year-end resources. Review missing data and confirm the licensed provider’s assigned forms with the relevant health department. Read docs/TAILAN.md for links and exclusions. No government submission is made.

**Apps → Project chats** contains 13 device-local project threads with separate briefs. Describe a change, copy the scoped message and paste it in the matching project chat. The hospital has no ChatGPT login or automatic messaging. Leave patient and employee details out of change requests.
