import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/supplies.dart';
import 'package:oyudent_clinic/hospital/supplies_model.dart';
import 'package:oyudent_clinic/hospital/supplies_transfer.dart';

void main() {
  final today = dayOf(DateTime.now());
  final tomorrow = DateTime(today.year, today.month, today.day + 1);
  final later = DateTime(today.year, today.month, today.day + 40);
  final start = Clinic.demo(today);
  Clinic lot(Clinic c, {String code = 'AL-101', DateTime? expiry}) =>
      addStockLot(
        c,
        material: 'Resin',
        lot: code,
        unit: 'capsule',
        quantity: 8,
        minimum: 3,
        expiry: expiry ?? tomorrow,
        received: today,
      );
  Clinic treat(
    Clinic c, {
    String product = 'Resin',
    String code = 'AL-101',
    int units = 1,
    DateTime? on,
  }) => c.recordTooth(
    patient: 1,
    tooth: 34,
    serviceId: 3,
    material: product,
    lot: code,
    note: '',
    dentist: dentists.first,
    date: on ?? today,
    units: units,
  );
  Clinic lab(Clinic c, {Uint8List? bytes}) => prescribeLab(
    c,
    patient: 1,
    dentist: dentists.first,
    tooth: 34,
    lab: 'Fictional Lab',
    work: 'Ceramic crown',
    instructions: 'Synthetic scan',
    due: tomorrow,
    attachment: bytes == null
        ? null
        : (
            blob: 'test-key',
            filename: '../patient.stl',
            sha256: stlDigest(bytes),
          ),
  );

  test(
    'Treatment deducts the exact material and lot once and preserves the ledger',
    () {
      final initial = lot(lot(start), code: 'AL-102');
      final next = treat(initial, product: ' resin ', code: 'al-102', units: 5);
      final loaded = Clinic.decode(next.encode());
      final material = loaded.rows('stock');
      expect(material.map((s) => s['quantity']), [8, 3]);
      expect(initial.rows('stock').last['quantity'], 8);
      expect(lowLot(material.last), isTrue);
      expect(expiresSoon(material.last, today), isTrue);
      final line = loaded.rows('usage').last;
      expect(line['delta'], -5);
      expect(line['balance'], 3);
      expect(line['entry'], loaded.entries.single.id);
      expect(line['tooth'], 34);
      expect(line['patient'], 1);
      expect(
        () => deductTreatmentStock(loaded, loaded.entries.single),
        throwsFormatException,
      );
      expect(
        treat(loaded, product: 'Manual item').rows('usage'),
        loaded.rows('usage'),
      );
    },
  );

  test(
    'Duplicate, unknown, expired and insufficient lots fail without changing stock',
    () {
      final c = lot(start);
      expect(() => lot(c, code: 'al-101 '), throwsFormatException);
      expect(() => treat(c, code: 'Typo'), throwsFormatException);
      expect(() => treat(c, units: 0), throwsFormatException);
      expect(() => treat(c, units: 9), throwsFormatException);
      expect(() => treat(c, on: later), throwsFormatException);
      expect(
        () => treat(c, on: today.subtract(const Duration(days: 5))),
        throwsFormatException,
      );
      expect(c.entries, isEmpty);
      expect(c.rows('stock').single['quantity'], 8);
      expect(
        () => changeStock(c, 1, 2, kind: 'Use', note: 'Procedure', on: later),
        throwsFormatException,
      );
      final received = changeStock(c, 1, 2, kind: 'Receive', on: today);
      final discarded = changeStock(
        received,
        1,
        10,
        kind: 'Discard',
        note: 'Expired',
        on: later,
      );
      expect(discarded.rows('stock').single['quantity'], 0);
      expect(discarded.rows('usage').map((e) => e['delta']), [8, 2, -10]);
    },
  );

  test('Failed writes preserve both chart and lot state', () async {
    final c = lot(start);
    final store = ClinicStore(c, (_) async => throw StateError('disk'));
    await expectLater(store.update((s) => treat(s)), throwsStateError);
    expect(store.clinic, same(c));
    expect(store.clinic.entries, isEmpty);
    expect(store.clinic.rows('stock').single['quantity'], 8);
  });

  test(
    'A multi-tooth prescription retains selection, order and shade in its ZIP',
    () {
      final selected = {13, 12, 11};
      final clinic = prescribeLab(
        start,
        patient: 1,
        dentist: dentists.first,
        teeth: selected,
        lab: 'Fictional Lab',
        work: 'Bridge',
        shade: 'A2',
        due: tomorrow,
      );
      selected.clear();
      final order = Clinic.decode(
        updateLabStage(clinic, 1, 'In production').encode(),
      ).rows('lab').single;
      expect(order['tooth'], 13);
      expect(labTeeth(order), [13, 12, 11]);
      final bytes = makeLabPackage((
        order: order,
        chart: 'PT-0001',
        doctor: 'Test dentist',
        mesh: null,
      ));
      final zip = ZipDecoder().decodeBytes(bytes);
      expect(zip.files.map((f) => f.name), ['prescription.txt', 'teeth.svg']);
      final text = utf8.decode(zip.files.first.content);
      expect(text, contains('Teeth (FDI)   13, 12, 11'));
      expect(text, contains('Chart   teeth.svg'));
      expect(text, contains('Shade   A2'));
      expect(text, contains('Lab   Fictional Lab'));
      final svg = utf8.decode(zip.files.last.content);
      for (final label in [
        'Upper',
        'Lower',
        "Patient's right",
        "Patient's left",
        'Selected (3)',
      ]) {
        expect(svg, contains(label));
      }
      expect(
        RegExp(r'id="tooth-(\d+)"').allMatches(svg).map((m) => m[1]).join(' '),
        '18 17 16 15 14 13 12 11 21 22 23 24 25 26 27 28 '
        '48 47 46 45 44 43 42 41 31 32 33 34 35 36 37 38',
      );
      expect(
        RegExp(
          r'id="tooth-(\d+)" class="selected"',
        ).allMatches(svg).map((m) => m[1]),
        ['13', '12', '11'],
      );
    },
  );

  test(
    'Multi-arch chart excludes free text and keeps the original scan intact',
    () {
      final scan = Uint8List(134);
      ByteData.sublistView(scan).setUint32(80, 1, Endian.little);
      final item = lab(start, bytes: scan).rows('lab').single;
      final zip = ZipDecoder().decodeBytes(
        makeLabPackage((
          order: {
            ...item,
            'teeth': [34, 42, 18, 25],
            'instructions': '<script>private notes</script>',
          },
          chart: 'PT-0001',
          doctor: 'Test dentist',
          mesh: scan,
        )),
      );
      expect(zip.files.map((f) => f.name), [
        'prescription.txt',
        'teeth.svg',
        'scan.stl',
      ]);
      expect(zip.files.last.content, scan);
      final svg = utf8.decode(zip.files[1].content);
      for (final tooth in [34, 42, 18, 25]) {
        expect(svg, contains('id="tooth-$tooth" class="selected"'));
      }
      for (final value in [
        '<script',
        'PT-0001',
        'Test dentist',
        'Fictional Lab',
        'patient.stl',
      ]) {
        expect(svg, isNot(contains(value)));
      }
    },
  );

  test(
    'Lab orders require valid, unique, consistent permanent FDI numbers',
    () {
      Clinic create(List<int>? teeth, {int? first}) => prescribeLab(
        start,
        patient: 1,
        dentist: dentists.first,
        tooth: first,
        teeth: teeth,
        lab: 'Test Lab',
        work: 'Bridge',
        due: tomorrow,
      );
      expect(() => create(null), throwsFormatException);
      expect(() => create([]), throwsFormatException);
      expect(() => create([11, 11]), throwsFormatException);
      expect(() => create([11, 19]), throwsFormatException);
      expect(() => create([11, 12], first: 12), throwsFormatException);
      expect(labTeeth(create([21]).rows('lab').single), [21]);
    },
  );

  test('Lab orders move one step at a time and retain status history', () {
    var c = lab(start);
    expect(() => updateLabStage(c, 1, 'Received'), throwsFormatException);
    final cancelled = updateLabStage(c, 1, labVoid);
    expect(
      () => updateLabStage(cancelled, 1, 'In production'),
      throwsFormatException,
    );
    for (final s in labStages.skip(1)) {
      c = updateLabStage(c, 1, s);
    }
    final order = Clinic.decode(c.encode()).rows('lab').single;
    expect(order.containsKey('teeth'), isFalse);
    expect(labTeeth(order), [34]);
    expect(labOpen(order), isFalse);
    expect((order['history'] as List).map((row) => row['stage']), labStages);
    expect(() => updateLabStage(c, 1, labVoid), throwsFormatException);
  });

  test(
    'Lab ZIP preserves scan bytes, excludes local paths, and detects changed scans',
    () {
      final bytes = Uint8List(134);
      ByteData.sublistView(bytes).setUint32(80, 1, Endian.little);
      final item = lab(start, bytes: bytes).rows('lab').single;
      Uint8List package(Uint8List? input) => makeLabPackage((
        order: item,
        chart: 'PT-0001',
        doctor: 'Test dentist',
        mesh: input,
      ));
      final zip = ZipDecoder().decodeBytes(package(bytes));
      expect(zip.files.map((f) => f.name), ['prescription.txt', 'scan.stl']);
      expect(zip.files.last.content, bytes);
      final text = utf8.decode(zip.files.first.content);
      expect(text, contains('Tooth (FDI)   34'));
      expect(text, contains('PT-0001'));
      expect(text, contains('Ceramic crown'));
      expect(text, isNot(contains('../patient.stl')));
      expect(() => package(null), throwsFormatException);
      bytes[1] = 15;
      expect(() => package(bytes), throwsFormatException);
      expect(() => stlDigest(Uint8List(200)), throwsFormatException);
    },
  );

  testWidgets(
    'Small screen can use stock and confirm a lab status without overflow',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(365, 760);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      final store = ClinicStore(lab(lot(start)), (_) async {});
      Future<void> load(Widget child) async {
        await tester.pumpWidget(
          MaterialApp(
            theme: clinicTheme(),
            home: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: child,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }

      Future<void> tap(String text) async {
        await tester.ensureVisible(find.text(text).last);
        await tester.tap(find.text(text).last);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }

      await load(Inventory(store: store));
      await tap('Use');
      final fields = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextFormField),
      );
      await tester.enterText(fields.first, '2');
      await tester.enterText(fields.last, 'Sample');
      await tap('Confirm');
      expect(store.clinic.rows('stock').single['quantity'], 6);
      await load(Laboratory(store: store, patientId: 1));
      await tap('Mark in production');
      await tap('Confirm status');
      expect(store.clinic.rows('lab').single['stage'], 'In production');
      await tap('New prescription');
      await tap('Cancel');
    },
  );
}
