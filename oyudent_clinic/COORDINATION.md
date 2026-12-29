# Care coordination

**New request** adds a task to the current clinic branch. Select a patient by name, chart ID or phone number. Choose the task type and responsible doctor. Enter the subject, due date and next action. Check that the selected patient's chart is correct before saving.

| Type | Suggested subject |
| --- | --- |
| Referral | Destination or requested service |
| Recall / follow-up | Reason for contacting the patient again |
| Lab follow-up | Existing lab case reference and the action needed |
| Clinical handover | Information for the receiving doctor |

The queue is internal. It does not contact patients, send referrals, create appointments, place lab orders or recommend treatment. Use the relevant clinic workflow separately.

## Review and update

- Use **Open requests**, **Overdue**, **Due today** and **Closed** to filter the queue. Overdue means an unfinished request with a due date before the current workstation's local date. Search chart IDs, patients, doctors, subjects and notes. The queue counts reflect the selected doctor, type and search.
- Select **Update** to enter progress, a new due date or a new owner. A note is required for every update. The original patient, request type and subject are fixed. If one is wrong, cancel the task with an explanation and create a corrected request.
- **Completed** and **Cancelled** leave the active queue. Use **Reopen** with a reason to return one to the open queue. Expand **History** to see the author, timestamp, status, owner, due date and note for each change.
- Shared hospital administrators and approved doctors with records access can read the branch queue and create requests. Administrators and the currently assigned doctor can update or transfer a task. The previous owner loses editing access after transfer. The local demo uses this device's demo data. In a shared clinic, refresh to see changes made on other PCs. A conflicting update requires a refresh and review before retrying.

## Integration and tests

The Flutter widget is `Coordination(store: store)` in `lib/coordination/coordination.dart`. The branch-local `coordination` table uses the existing records permission, branch revision and save transaction. The server validates each new event and sets its actor from the authenticated user. Event times are workstation-supplied UTC timestamps. Due dates have no time component.

Run `flutter test test/coordination_test.dart` in the Flutter project, and `python -m unittest test_coordination` in its server directory. The tests use fictional data and temporary storage.
