# Эмнэлгийн тайлан · Clinic reports

**Туршилтын хувилбар. Зөвхөн зохиомол мэдээллээр шалгана уу.** Салбарын нэгтгэл, CSV файл нь дотоод хяналтын ноорог. Албан ёсны маягтыг бүрэн хөтлөх, баталгаажуулах, эрх бүхий байгууллагад илгээх ажлыг хариуцсан ажилтан гүйцэтгэнэ.

## Hospital дотор ажиллах дараалал

1. **Хүлээн авах** хэсэгт үйлчлүүлэгчийн одоогийн төлөвт тохирсон зөвлөмж, засаж болох зурвас харагдана. Цаг санал болгохын өмнө эмчийн ээлж, сандал, захиалгыг шалгана.
2. Эмч үзлэгийг дуусгахад тухайн үзлэг тайлангийн хяналтын жагсаалтад автоматаар орно. Эмч өөрийн үзлэгийн **ЭММ-18** нооргийг эх баримттай тулгаж хадгална. Хүлээн авах ажилтан онош, ангиллын мэдээлэл харахгүй.
3. Удирдлага **ЭМ тайлан** хэсгээс эх баримт, эмчийн ноорог, мэдээллийн дутууг нягталж ангиллыг баталгаажуулна. Үзлэгийн ноорог хэвлэхэд хувийн мэдээлэл ордог. Сар, жилийн CSV зөвхөн салбарын нэгтгэл агуулна.
4. ЭММ-18-ын бусад талбар, зөвшөөрөл, гарын үсгийг албан ёсны системд гүйцээнэ. Апп тайланг төрийн систем рүү илгээхгүй.

## Өмнөх Flutter хэсгийг ашиглах

1. Админ эрхээр **Эмнэлгийн тайлан** хэсгийг нээнэ. Салбар, сараа сонгоно. Туршилтын горимд нэг эмнэлэг харагдана.
2. **Шалгах үзлэг**-ийг шүүж, анхан шатны баримттай тулгана. ЭММ-18-ын төрөл, анхан эсвэл давтан үзлэг, үндсэн оношийн ӨОУА код, тохирох ажилбар, ЦЛА тэмдэглэгээ, эрүүлжсэн эсэхийг бүртгэнэ. Залруулга бүр өмнөх мэдээллээ хадгална.
3. **Жилээр** сонголтоор 12 сарын 31-ний нөөц, хүчин чадлын хэсгийг нээнэ. Ажилтныг үндсэн үүргээр нь нэг удаа тоолно. Тодорхойгүй тоог хоосон үлдээнэ.
4. **Экспортын нэгтгэл** хэсэгт дуусаагүй үзлэг, ээлж, холбоогүй шүдний бүртгэл, дутуу үзүүлэлтээ шалгана. **Ноорог CSV татах** товчоор зөвхөн нэгтгэсэн тоог хадгална. Цөөн тохиолдолтой мэдээллийг ч нууцална.

## Reporting scope checked on 2 January 2027

Order А/123 clause 5 sets 1 January 2027 as the effective date. Confirm transition rules for earlier periods with the receiving health department. The integrated Hospital reporting screen displays the reminders below for periods beginning in 2027. The legacy Flutter screen may still calculate earlier dates by the same formulas.

Each finished encounter appears once. A clinician's proposed specialty, initial or repeat visit, procedure categories, diagnosis code and recorded findings remain separate from the reviewed register. The administrator checks the source before including clinical classifications in the aggregate. The review checklist covers selected fields only. The authorized clinical record remains necessary for identity verification, detailed care, relevant consent, signatures and other required fields. Use the approved system for official reporting under Annex 1 §§2.6–2.7.

The [Health Development Center announcement](https://hdc.gov.mn/post/2034) identifies 25 March 2026 Order А/123 as replacing А/611. Refer to the [Ministry of Health order and annexes](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf) and confirm the current assigned forms, reporting entity, service scope and submission route with the appropriate provincial or capital health department. A branch in this app may be only one part of a licensed reporting organization.

| Source provision | Clinic review | Coverage here |
| --- | --- | --- |
| [Annex 1 §§7.3–7.4 and 7.12](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Close at calendar month-end. Private providers report to the next level by the 2nd of the next month. | Month selector and calculated deadline. January 2027 closes on 31 January and the reminder is 2 February 2027. |
| [Annex 1 §§7.6 and 7.12](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Close the calendar year on 31 December. Provide the confirmed annual activity return to the provincial or capital health department by 10 January. | Annual aggregation. For 2027 the displayed date is 10 January 2028. |
| [Annex 1 §3.4](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=5) | Management checks workforce, premises, equipment and infrastructure at year-end. | Four review flags and a local dental census for staffing, chairs, X-ray units and sterilizers. Complete the full resource record separately. |
| [Annex 2 ЭММ-18, starting on page 166](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=166) | The oral treatment record covers general, paediatric, surgical, prosthodontic, orthodontic and preventive care. | Transcribe selected fields from a completed source record. Full chart details, identification, procedure subtypes, notes and signatures remain in the authorized clinical record. |
| [Annex 1 §§4.2, 4.9–4.14 and 5.4](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=5) | Follow the applicable real-time recording, coding, cause, morbidity and notification rules. | Primary ICD code format check and visit counts only. The app does not check code validity, determine incidence, identify prior disease or notify authorities. |
| [Annex 1 §§7.1–7.2](https://moh.gov.mn/uploads/files/20260325-%D0%90123.pdf#page=7) | Check daily event and holiday returns separately. The daily schedule covers births, deaths, emergency and ambulance services with an 11 am weekday cutoff and weekend information combined on Monday. | Reminder only. Confirm applicable event forms and zero-reporting instructions locally. |

[HDC annual collection notice](https://hdc.gov.mn/post/1851) describes collection from licensed providers across ownership types. [HDC’s description of 1313.mn](https://hdc.gov.mn/page/352) outlines national statistics functions. This build has no government API, digital signature, population register integration or submission receipt. No claim of official approval or completeness is made.

## Counting and access

- Keep demo data fictional. The shared test server stores append-only classifications and census revisions separately per branch. Only administrators can access these tables. Install the matching server version before testing changes. Selecting another clinic creates a separate snapshot without switching the front desk or patient chart. Reload that snapshot before final review.
- Completed visits count once using local treatment start, otherwise check-in, otherwise the scheduled day. The last fallback is flagged. Configure each workstation for its clinic’s local time. Open and cancelled visits are excluded from completed totals. Each unique patient is counted once per branch and period. Do not add these counts across branches without deduplication.
- The [older HDC ЭМТ-309.2 table](https://hdc.gov.mn/media/files/tusgai-tailan%20mayagt%20negtgel.pdf#page=170) informed the auxiliary age checks at 5–6, 12, 18 and other ages. Age is measured at the visit. Missing ages and other or unspecified gender values remain visible separately. Verify the currently assigned table before transferring values.
- One primary classification per visit is supported. For multi-specialty visits, reconcile each original record separately. Corrections supersede earlier entries by sequence number. A treatment flag counts once per visit. DMF flags describe recorded categories and cannot yield a clinical index. A patient with any positive rehabilitation flag counts once for the period. Teeth are distinct within each visit. Tooth service entries are counted separately.
- Attendance is based on shifts beginning in the selected period. Only closed shifts contribute minutes. Do not use attendance or account counts as year-end staffing totals. Missing census entries remain distinct from zero.
- The CSV uses UTF-8 with a byte-order mark. It excludes patient names, chart IDs, appointment descriptions, free-text notes and clinician names. It still contains branch labels and small-cell clinical totals. Share only through approved processes.
- Local tests run from the Flutter project using `flutter test --no-pub test/tailan_test.dart`. From the server folder use `python -m unittest test_tailan test_hospital`.
