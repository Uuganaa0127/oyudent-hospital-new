# Patient record exchange

From **Apps → Record exchange**, choose one fictional patient. Check the chart, clinic and chosen fields. Select **Preview JSON** to inspect the exact file, then **Save JSON** or **Cancel**. No patient data is sent to an outside service. The saved file is identifiable and unencrypted.

Access is limited to administrators and linked doctors with records access in the current clinic, plus the local demo. If the clinic snapshot changes during preview, review the new version before saving.

## Scope of the test export

The file is a [FHIR R4 collection Bundle](https://hl7.org/fhir/R4/bundle.html). It uses fresh UUID references for each export. A receiving system cannot rely on those identifiers for matching or updating records.

- The selected clinic and patient name are always included. The current clinic is represented as the managing organization for this test file.
- Phone number and date of birth are optional. Missing values are omitted.
- Appointments are optional and require schedule access. Only the selected patient's visible non-cancelled bookings in this branch are included. Linked doctors see their own schedule. The clinic treats booked visits as accepted by both participants. Arrived visits map to arrived and completed visits map to fulfilled. Verify that the workstation uses the clinic time zone. Scheduled start and end are converted to UTC.
- The clinician's name, service description and scheduled duration appear with included appointments. There are no clinical notes, diagnoses, referrals, payment details, HR records, images or attachments in the export.

Use only synthetic test data. This is a draft one-way mapping. No national profiles, import, identity matching, external validation, server interoperability or certification are provided.

## Design references

- [HL7 R4 Patient](https://hl7.org/fhir/R4/patient.html) and [Appointment](https://hl7.org/fhir/R4/appointment.html)
- [WHO communication during patient handovers](https://cdn.who.int/media/docs/default-source/patient-safety/patient-safety-solutions/ps-solution3-communication-during-patient-handovers.pdf)
- [WHO health workforce registry minimum data set](https://www.who.int/publications/i/item/9789241549226)
