import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:oyudent_clinic/clinic.dart';
import 'package:oyudent_clinic/coordination/coordination.dart';
import 'package:oyudent_clinic/coordination/tasks.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/hospital/session.dart';
import 'package:oyudent_clinic/l10n/language.dart';

ClinicStore demo() => ClinicStore(
  const Clinic([
    Patient(1, 'Example Patient', '11111111'),
    Patient(2, 'Example Two', '22222222'),
  ], []),
  (_) async {},
);

Future<void> add(
  ClinicStore store, {
  String kind = 'referral',
  int days = 0,
  int patient = 1,
}) => saveCoordination(
  store,
  store.clinic,
  patient: patient,
  kind: kind,
  subject: 'Example $kind',
  owner: 'Dr. Anu',
  due: DateTime.now().add(Duration(days: days)),
  status: 'open',
  note: 'Check reference',
);

Future<void> edit(
  ClinicStore store,
  CoordinationRow r,
  String status, {
  String? owner,
  Clinic? snapshot,
}) => saveCoordination(
  store,
  snapshot ?? store.clinic,
  patient: r['patient'],
  kind: r['kind'],
  subject: r['subject'],
  owner: owner ?? r['dentist'],
  due: DateTime.parse(r['due']),
  status: status,
  note: 'New update',
  previous: r,
);

Future<void> open(
  WidgetTester t,
  ClinicStore store, {
  Size size = const Size(1100, 930),
}) async {
  await t.binding.setSurfaceSize(size);
  addTearDown(() => t.binding.setSurfaceSize(null));
  await t.pumpWidget(
    MaterialApp(
      theme: clinicTheme(),
      home: Scaffold(
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(12),
          child: Coordination(store: store),
        ),
      ),
    ),
  );
  await t.pumpAndSettle();
}

Finder key(String id) => find.byKey(ValueKey('coord-$id'));
Future<void> tap(WidgetTester t, Finder what) async {
  await t.ensureVisible(what.first);
  await t.pumpAndSettle();
  await t.tap(what.first);
  await t.pumpAndSettle();
}

void main() {
  setUpAll(() => initializeDateFormatting('mn'));
  tearDown(() => clinicLanguage.setLocale(const Locale('en')));

  test(
    'Queue is date sorted and searchable, with closed tasks excluded from overdue',
    () async {
      final store = demo();
      await add(store, days: 2);
      await add(store, days: -1, kind: 'recall');
      await add(store, kind: 'handover', patient: 2);
      await add(store, days: -2, kind: 'lab');
      final list = taskQueue(store.clinic), today = taskDay(DateTime.now());
      expect(list.map((r) => r['kind']), [
        'lab',
        'recall',
        'handover',
        'referral',
      ]);
      expect(
        list.where((r) => inQueue(r, QueueView.overdue, today)),
        hasLength(2),
      );
      expect(
        taskQueue(store.clinic, search: 'PT-0002').single['kind'],
        'handover',
      );
      expect(
        taskQueue(
          store.clinic,
          kind: 'lab',
          owner: 'Dr. Anu',
        ).single['patient'],
        1,
      );
      expect(taskQueue(store.clinic, search: 'check reference'), hasLength(4));
      await edit(store, list.first, 'done');
      final completed = taskQueue(store.clinic).first;
      expect(inQueue(completed, QueueView.overdue, today), isFalse);
      expect(inQueue(completed, QueueView.closed, today), isTrue);
      await expectLater(
        edit(store, completed, 'waiting'),
        throwsFormatException,
      );
      await edit(store, completed, 'open');
      expect(taskQueue(store.clinic).first['history'], hasLength(3));
      expect(store.clinic.visits, isEmpty);
      expect(store.clinic.tables.keys, ['coordination']);
    },
  );

  test(
    'Approved doctor can hand off but cannot edit a successor’s assignment or a stale snapshot',
    () async {
      final session = HospitalSession()
        ..user = 'first'
        ..role = 'doctor'
        ..branch = 1
        ..doctorId = 'Dr. Anu'
        ..scopes = {'records'};
      final store = ClinicStore(
        demo().clinic.copy(actor: 'first', branchId: 1),
        (_) async {},
        session: session,
      );
      expect(canCoordinate(store), isTrue);
      await add(store, kind: 'handover');
      final old = store.clinic;
      await edit(store, taskQueue(old).first, 'active', owner: 'Dr. Enkhjin');
      expect(taskQueue(store.clinic).first['history'].last['actor'], 'first');
      await expectLater(
        edit(store, taskQueue(store.clinic).first, 'done'),
        throwsFormatException,
      );
      await expectLater(
        edit(store, taskQueue(old).first, 'done', snapshot: old),
        throwsFormatException,
      );
      session.doctorId = null;
      expect(canCoordinate(store), isFalse);
      session.role = 'reception';
      expect(canCoordinate(store), isFalse);
      session.role = 'admin';
      expect(canCoordinate(store), isTrue);
      session.branch = 2;
      expect(canCoordinate(store), isFalse);
      session.branch = 1;
      session.patient = 1;
      expect(canCoordinate(store), isFalse);
    },
  );

  testWidgets(
    'Create a request, update its status, inspect its history and search',
    (t) async {
      final store = demo();
      await open(t, store);
      await tap(t, find.text('New request'));
      await tap(t, key('patient-1'));
      await t.enterText(key('subject'), 'Fictional department');
      await tap(t, find.text('Choose doctor'));
      await tap(t, find.text('Dr. Anu').last);
      await t.enterText(key('note'), 'Review chart');
      await tap(t, key('save'));
      expect(find.text('Fictional department'), findsOneWidget);
      await tap(t, key('edit-1'));
      await tap(t, find.text('Open').last);
      await tap(t, find.text('Completed').last);
      await t.enterText(key('note'), 'Returned');
      await tap(t, key('save'));
      expect(taskQueue(store.clinic).single['status'], 'done');
      await tap(t, find.text('History · 2'));
      expect(find.text('Review chart'), findsOneWidget);
      await t.enterText(find.byType(TextField).first, 'Unknown');
      await t.pumpAndSettle();
      expect(find.text('No requests in this view.'), findsOneWidget);
    },
  );

  testWidgets(
    'A note preserves waiting status and an old dialog cannot overwrite a refresh',
    (t) async {
      final store = demo();
      await add(store);
      await edit(store, taskQueue(store.clinic).single, 'waiting');
      await open(t, store);
      await tap(t, key('edit-1'));
      await t.enterText(key('note'), 'Another note');
      await tap(t, key('save'));
      expect(taskQueue(store.clinic).single['status'], 'waiting');
      await tap(t, key('edit-1'));
      await add(store, kind: 'lab');
      await t.pumpAndSettle();
      expect(t.widget<FilledButton>(key('save')).onPressed, isNull);
      expect(find.textContaining('access changed'), findsOneWidget);
    },
  );

  testWidgets(
    'Narrow Mongolian layout displays only overdue requests when selected',
    (t) async {
      clinicLanguage.setLocale(const Locale('mn'));
      final store = demo();
      await add(store, days: -2);
      await add(store, kind: 'lab');
      await open(t, store, size: const Size(354, 700));
      await tap(t, key('overdue'));
      expect(find.text('Example referral'), findsOneWidget);
      expect(find.text('Example lab'), findsNothing);
      await tap(t, key('edit-1'));
      expect(find.text('Хүсэлт шинэчлэх'), findsOneWidget);
      expect(t.takeException(), isNull);
    },
  );
}
