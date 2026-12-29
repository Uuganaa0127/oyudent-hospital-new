import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:oyudent_clinic/arch_model.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/assistant_logic.dart';
import 'package:oyudent_clinic/main.dart';

void main() {
  final monday = DateTime(2026, 12, 7, 10);
  const empty = Clinic([
    Patient(1, 'Patient One', '00000001'),
    Patient(2, 'Patient Two', '00000002'),
  ], []);
  Clinic book(Clinic c, int patient, String dentist, DateTime at) =>
      c.book(patient, dentist, c.catalog.first.name, at, 30);
  test(
    'blocks overlapping clinician or patient bookings and permits adjacent appointments',
    () {
      final c = book(empty, 1, dentists.first, monday);
      final overlap = monday.add(const Duration(minutes: 15));
      expect(() => book(c, 2, dentists.first, overlap), throwsFormatException);
      expect(() => book(c, 1, dentists.last, overlap), throwsFormatException);
      expect(book(c, 2, dentists.last, overlap).visits.length, 2);
      expect(
        book(
          c,
          1,
          dentists.first,
          monday.add(const Duration(minutes: 30)),
        ).visits.length,
        2,
      );
    },
  );
  test('cancelling releases a slot and completed appointments are final', () {
    final c = book(empty, 1, dentists.first, monday);
    expect(
      book(
        c.change(1, Stage.cancelled),
        2,
        dentists.first,
        monday,
      ).visits.length,
      2,
    );
    expect(() => c.change(1, Stage.finished), throwsFormatException);
    final done = c.change(1, Stage.arrived).change(1, Stage.finished);
    expect(() => done.change(1, Stage.booked), throwsFormatException);
  });
  test('saved state restores IDs, patient details and visit status', () async {
    String? saved;
    final store = ClinicStore(empty, (s) async {
      saved = s;
    });
    await store.update((c) => c.register(' Test Three ', '+976 0000 0003'));
    await store.update((c) => book(c, 3, dentists.last, monday));
    await store.update((c) => c.change(1, Stage.arrived));
    final recovered = Clinic.decode(saved!);
    expect(recovered.person(3).name, 'Test Three');
    expect(recovered.visits.single.stage, Stage.arrived);
    expect(recovered.visits.single.start, monday);
  });
  test('failed storage write leaves the previous state intact', () async {
    final store = ClinicStore(empty, (_) async => throw StateError('disk'));
    await expectLater(
      store.update((c) => c.register('Test', '00000000')),
      throwsStateError,
    );
    expect(store.clinic, empty);
  });
  testWidgets('mobile check-in hands the visit to the clinical workflow', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = ClinicStore(const Clinic([], []), (_) async {});
    await tester.pumpWidget(ClinicApp(store: store));
    await tester.pumpAndSettle();
    Future<void> tap(String text) async {
      await tester.ensureVisible(find.text(text).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    await tap('Patients');
    await tap('Register patient');
    final fields = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.byType(TextField),
    );
    await tester.enterText(fields.at(0), 'Test Patient');
    await tester.enterText(fields.at(1), '0000 0011');
    await tap('Save patient');
    expect(find.text('Open 3D tooth chart'), findsNothing);
    expect(find.text('Patient records'), findsNothing);
    expect(find.text('Treatment plans'), findsNothing);
    await tap('Book appointment');
    await tap('Save booking');
    await tap('Test Patient');
    expect(find.text('Open 3D tooth chart'), findsNothing);
    await tap('Check in');
    final visit = store.clinic.visits.single;
    expect(visit.stage, Stage.arrived);
    expect(visit.startedAt, isNull);
    expect(find.text('Clinic calendar'), findsOneWidget);
    expect(find.text('Clinical visit'), findsNothing);
    expect(find.text('Start treatment'), findsNothing);
    await tap('Test Patient');
    expect(find.text('Resume visit'), findsNothing);
    expect(find.text('Open 3D tooth chart'), findsNothing);
    await tap('Close');
    await tap('Apps');
    await tap('Clinical visits');
    await tap('Test Patient');
    await tap('Resume visit');
    expect(find.text('Clinical visit'), findsOneWidget);
    expect(find.text('Patient information'), findsOneWidget);
    await tap('Start treatment');
    await tap('Mark examined');
    expect(store.clinic.visits.single.examined, [11]);
    await tap('Complete visit');
    expect(store.clinic.visits.single.stage, Stage.finished);
    expect(tester.takeException(), isNull);
  });
  testWidgets('desktop schedule and search by phone', (tester) async {
    tester.view.physicalSize = const Size(1360, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
    await tester.pumpWidget(ClinicApp(store: store));
    await tester.pumpAndSettle();
    expect(find.text('Daily schedule'), findsOneWidget);
    await tester.tap(find.text('Patients'));
    await tester.pumpAndSettle();
    expect(find.text('CBCT'), findsNothing);
    expect(
      find.byTooltip('Open 3D tooth chart for Ariunaa Bold'),
      findsNothing,
    );
    expect(find.byTooltip('Patient records for Ariunaa Bold'), findsNothing);
    await tester.enterText(find.byType(TextField), '00000003');
    await tester.pumpAndSettle();
    expect(find.text('Nomin Ganbaatar'), findsOneWidget);
    expect(find.text('Ariunaa Bold'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  test(
    'all 32 crowns can be picked on both the default and rotated meshes',
    () {
      final teeth = <int>{};
      for (final upper in [true, false]) {
        for (final yaw in [0.0, .52, -.72]) {
          final view = ArchProjection(
            size: const Size(700, 320),
            upper: upper,
            yaw: yaw,
            tilt: .39,
            zoom: 1,
          );
          expect(view.toothCenters.length, 16);
          for (final e in view.toothCenters.entries) {
            expect(
              view.pick(e.value),
              e.key,
              reason: 'FDI ${e.key} at rotation $yaw',
            );
            teeth.add(e.key);
          }
          expect(view.pick(Offset.zero), isNull);
        }
      }
      expect(teeth.length, 32);
    },
  );
  test(
    'migrate existing records and preserve fees and materials after catalog edits',
    () {
      final old = Clinic.demo(monday);
      var c = Clinic.decode(
        jsonEncode({
          'version': 1,
          'patients': old.patients,
          'visits': old.visits,
        }),
      );
      expect(c.visits.length, old.visits.length);
      c = c.saveService(
        name: 'Onlay',
        price: 180000,
        minutes: 60,
        category: 'Restorative',
      );
      final id = c.catalog.last.id;
      c = c.recordTooth(
        patient: 1,
        tooth: 46,
        serviceId: id,
        material: 'Ceramic A2',
        lot: 'B-208',
        note: 'Seated',
        dentist: dentists.first,
        date: monday,
      );
      c = c.saveService(
        id: id,
        name: 'Ceramic onlay',
        price: 220000,
        minutes: 90,
        category: 'Restorative',
      );
      c = c
          .register('Example', '00001234')
          .book(1, dentists.first, 'Ceramic onlay', DateTime(2026, 12, 12), 90);
      final restored = Clinic.decode(c.encode());
      expect(restored.entries.single.price, 180000);
      expect(restored.entries.single.service, 'Onlay');
      expect(restored.entries.single.tooth, 46);
      expect(restored.entries.single.lot, 'B-208');
      expect(restored.catalog.last.price, 220000);
      expect(
        () => c.saveService(
          name: 'ceramic ONLAY',
          price: 0,
          minutes: 30,
          category: 'Different',
        ),
        throwsFormatException,
      );
      expect(
        () => c.recordTooth(
          patient: 1,
          tooth: 49,
          serviceId: id,
          material: '',
          lot: '',
          note: '',
          dentist: dentists.first,
          date: monday,
        ),
        throwsFormatException,
      );
    },
  );
  testWidgets(
    'add a priced service and record its materials on a clicked crown',
    (tester) async {
      tester.view.physicalSize = const Size(1360, 980);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final store = ClinicStore(Clinic.demo(monday), (_) async {});
      await tester.pumpWidget(ClinicApp(store: store));
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.ensureVisible(f.last);
        await tester.pumpAndSettle();
        await tester.tap(f.last);
        await tester.pumpAndSettle();
      }

      await tap(find.text('Apps'));
      await tap(find.text('Services'));
      await tap(find.text('Add service'));
      await tester.enterText(find.byType(TextFormField).first, 'Ceramic inlay');
      await tester.enterText(find.byType(TextFormField).at(1), '185000');
      await tap(find.text('Save service'));
      expect(store.clinic.catalog.last.price, 185000);
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap(find.text('Patient charts'));
      await tap(find.byTooltip('Open 3D tooth chart for Ariunaa Bold'));
      await tap(find.text('Lower'));
      final viewer = find.byKey(const ValueKey('arch-model'));
      final view = ArchProjection(
        size: tester.getSize(viewer),
        upper: false,
        yaw: 0,
        tilt: .39,
        zoom: 1,
      );
      await tester.tapAt(tester.getTopLeft(viewer) + view.toothCenters[46]!);
      await tester.pumpAndSettle();
      expect(find.text('First molar'), findsOneWidget);
      await tap(find.text('Record treatment'));
      await tap(find.text('Consultation'));
      await tap(find.text('Ceramic inlay'));
      final fields = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      );
      await tester.enterText(fields.at(0), 'Glass ceramic A2');
      await tester.enterText(fields.at(1), 'BL-403');
      await tap(find.text('Save treatment'));
      expect(store.clinic.entries.single.tooth, 46);
      expect(store.clinic.entries.single.service, 'Ceramic inlay');
      expect(find.text('Material · Glass ceramic A2'), findsOneWidget);
      await tap(find.byKey(const ValueKey('tooth-47')));
      expect(find.text('Material · Glass ceramic A2'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets('week and month navigation update the daily agenda', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(1200, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final store = ClinicStore(Clinic.demo(DateTime.now()), (_) async {});
    await tester.pumpWidget(ClinicApp(store: store));
    await tester.pumpAndSettle();
    expect(find.text('Ariunaa Bold'), findsOneWidget);
    await tester.tap(find.text('Month'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Next month'));
    await tester.pumpAndSettle();
    expect(find.text('No appointments for this selection.'), findsOneWidget);
    await tester.tap(find.text('Week'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Next week'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Today'));
    await tester.pumpAndSettle();
    expect(find.text('Ariunaa Bold'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
  test(
    'doctor assignment, intake, visit timing and examination survive restart',
    () {
      final check = DateTime.utc(2026, 12, 8, 6, 10);
      var c = empty.saveDoctor(
        name: 'Dr. Naraa',
        specialty: 'General dentistry',
        room: 'Chair 4',
        phone: '00000000',
        email: '',
      );
      final doc = c.doctors.last.id;
      c = c.register(
        'Patient One',
        '00000001',
        id: 1,
        birthDate: DateTime(1996, 12, 9),
        gender: 'Female',
        allergies: 'Example allergy',
      );
      expect(c.person(1).ageOn(DateTime(2026, 12, 8)), 29);
      expect(c.person(1).ageOn(DateTime(2026, 12, 9)), 30);
      c = c
          .book(1, doc, c.catalog.first.name, check, 60)
          .change(1, Stage.arrived, at: check);
      c = c
          .setExamined(1, 16, true)
          .setExamined(1, 26, true)
          .setExamined(1, 26, false);
      c = c.startTreatment(1, at: check.add(const Duration(minutes: 14)));
      c = c.recordTooth(
        patient: 1,
        tooth: 17,
        serviceId: 1,
        material: 'Example',
        lot: '',
        note: '',
        dentist: doc,
        date: check,
        visitId: 1,
      );
      expect(() => c.setExamined(1, 17, false), throwsFormatException);
      c = c
          .book(
            2,
            doc,
            c.catalog.first.name,
            check.add(const Duration(hours: 2)),
            30,
          )
          .change(2, Stage.arrived, at: check);
      expect(
        () => c.startTreatment(2, at: check.add(const Duration(minutes: 18))),
        throwsFormatException,
      );
      c = c.change(
        1,
        Stage.finished,
        at: check.add(const Duration(minutes: 51)),
      );
      c = c.saveDoctor(
        id: doc,
        name: 'Dr. Naran',
        specialty: 'Restorative',
        room: 'Chair 4',
        phone: '',
        email: '',
      );
      final restored = Clinic.decode(c.encode());
      expect(restored.doctor(restored.visit(1).dentist).name, 'Dr. Naran');
      expect(restored.visit(1).elapsed(DateTime.now())!.inMinutes, 37);
      expect(restored.visit(1).examined, [16, 17]);
      expect(restored.completedTime(doc, check.toLocal()).inMinutes, 37);
      expect(restored.visit(2).examined, isEmpty);
      expect(restored.entries.single.visitId, 1);
      expect(restored.person(1).allergies, 'Example allergy');
      expect(() => restored.setExamined(1, 18, true), throwsFormatException);
    },
  );
  test(
    'version two historical visits keep unknown timing and demographics',
    () {
      final original = Clinic.demo(monday);
      final old = jsonDecode(original.encode()) as Map<String, dynamic>;
      old['version'] = 2;
      old.remove('doctors');
      for (final v in old['visits']) {
        for (final k in ['startedAt', 'endedAt', 'checkedInAt', 'examined']) {
          v.remove(k);
        }
      }
      for (final p in old['patients']) {
        p.remove('birthDate');
        p.remove('gender');
      }
      final c = Clinic.decode(jsonEncode(old));
      expect(c.visit(1).elapsed(monday), isNull);
      expect(c.doctor(c.visit(1).dentist).name, dentists.first);
      expect(c.person(1).ageOn(monday), isNull);
    },
  );
  testWidgets(
    'a doctor added in the directory appears in booking and the chair schedule',
    (tester) async {
      tester.view.physicalSize = const Size(1360, 980);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final store = ClinicStore(empty, (_) async {});
      await tester.pumpWidget(ClinicApp(store: store));
      await tester.pumpAndSettle();
      Future<void> tap(String label) async {
        await tester.ensureVisible(find.text(label).last);
        await tester.pumpAndSettle();
        await tester.tap(find.text(label).last);
        await tester.pumpAndSettle();
      }

      await tap('Apps');
      await tap('Doctors');
      await tap('Add doctor');
      final fields = find.byType(TextFormField);
      await tester.enterText(fields.at(0), 'Dr. Demo');
      await tester.enterText(fields.at(1), 'General');
      await tester.enterText(fields.at(2), 'Chair 4');
      await tap('Save doctor');
      expect(store.clinic.doctors.last.room, 'Chair 4');
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tap('Schedule');
      await tap('Book appointment');
      await tap('Select patient');
      await tap('Patient One');
      await tap(dentists.first);
      await tap('Dr. Demo');
      await tap('Save booking');
      expect(store.clinic.visits.single.dentist, store.clinic.doctors.last.id);
      expect(find.text('Chair 4'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  test(
    'assistant scopes a waiting list, treatment time and tooth history to clinic records',
    () {
      final now = DateTime(2026, 12, 7, 9);
      var c = book(
        empty,
        1,
        dentists.first,
        now,
      ).change(1, Stage.arrived, at: now);
      c = c.setExamined(1, 16, true);
      String report(String q) =>
          DeskScope.resolve(interpretOffline(q, c), c, now).report(c);
      expect(report('Who is waiting today?'), contains('Patient One'));
      expect(report('Examined teeth for PT-0001 today'), contains('16'));
      c = c
          .startTreatment(1, at: now)
          .change(1, Stage.finished, at: now.add(const Duration(minutes: 23)));
      expect(report('Who is waiting today?'), contains('No patients waiting'));
      expect(report('Treatment minutes for Dr. Anu today'), contains('23 min'));
      expect(() => report('Schedule for PT-9999 today'), throwsFormatException);
      expect(() => requestDay('2026-02-31', now), throwsFormatException);
      expect(
        () => DeskRequest.fromModel({'task': 'delete'}),
        throwsFormatException,
      );
      final request = DeskRequest.fromModel({
        'task': 'schedule',
        'doctor': 'Dr. Anu',
        'date': '2026-12-07',
      });
      expect(
        DeskScope.resolve(request, c, now).report(c),
        contains('Patient One'),
      );
    },
  );
  test(
    'assistant openings respect duration, doctor and patient conflicts and existing bookings',
    () {
      final day = DateTime(2026, 12, 8), now = DateTime(2026, 12, 7);
      var c = book(empty, 1, dentists.last, DateTime(2026, 12, 8, 9));
      c = book(c, 2, dentists.first, DateTime(2026, 12, 8, 10));
      final slots = findOpenings(
        c,
        patient: 1,
        doctor: c.doctors.first,
        service: c.catalog.first,
        day: day,
        now: now,
      );
      expect(slots.first, DateTime(2026, 12, 8, 9, 30));
      expect(slots.contains(DateTime(2026, 12, 8, 9, 45)), false);
      expect(slots.last, DateTime(2026, 12, 8, 17, 30));
      expect(c.visits.length, 2);
      c = book(c, 2, dentists.first, slots.first);
      expect(
        () => book(c, 1, dentists.first, slots.first),
        throwsFormatException,
      );
    },
  );
  testWidgets(
    'assistant proposes a free slot and saves only after explicit confirmation',
    (tester) async {
      tester.view.physicalSize = const Size(1360, 980);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final store = ClinicStore(empty, (_) async {});
      await tester.pumpWidget(ClinicApp(store: store));
      await tester.pumpAndSettle();
      Future<void> tap(String label) async {
        final f = find.text(label).last;
        await tester.ensureVisible(f);
        await tester.pumpAndSettle();
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      await tap('Apps');
      await tap('Assistant');
      await tester.enterText(
        find.byType(TextField).first,
        'Book Cleaning for PT-0001 with Dr. Anu tomorrow',
      );
      await tester.tap(find.byTooltip('Send request'));
      await tester.pumpAndSettle();
      await tap('09:00');
      expect(find.text('Review booking'), findsOneWidget);
      expect(store.clinic.visits, isEmpty);
      await tap('Confirm booking');
      expect(store.clinic.visits.length, 1);
      expect(store.clinic.visits.single.minutes, 45);
      expect(store.clinic.visits.single.patient, 1);
      expect(find.text('Confirm booking'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
