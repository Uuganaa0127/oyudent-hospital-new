import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/design.dart';
import 'package:oyudent_clinic/handcue/camera_document.dart';
import 'package:oyudent_clinic/handcue/camera_native.dart';
import 'package:oyudent_clinic/handcue/gesture.dart';
import 'package:oyudent_clinic/handcue/handcue.dart';
import 'package:oyudent_clinic/l10n/language.dart';

class _Direct extends HttpOverrides {}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('only percentages from exactly one occupied zone are usable', () {
    for (final malformed in [
      '',
      '1,2',
      '0,0,101',
      '0,0,-5',
      '23, 1, 1',
      'x,0,0',
      '5,0,3,0',
    ]) {
      expect(ZoneSample.parse(malformed), isNull);
    }
    expect(ZoneSample.parse('31,0,3')!.target, HandCue.previous);
    expect(ZoneSample.parse('6,42,9')!.target, HandCue.flag);
    expect(ZoneSample.parse('0,0,100')!.target, HandCue.next);
    expect(ZoneSample.parse('50,50,1')!.target, isNull);
    expect(ZoneSample.parse('0,6,8')!.clear, isTrue);
  });

  test(
    'rearm after clearing, require sustained hold, never repeat when held',
    () {
      final monitor = HoldDetector();
      const none = ZoneSample(0, 0, 0),
          next = ZoneSample(0, 0, 80),
          middle = ZoneSample(5, 67, 6),
          ambiguous = ZoneSample(1, 50, 40);
      int now = 0;
      final events = <HandCue>[];
      void sample(ZoneSample sample, int count) {
        for (var i = 0; i < count; i++) {
          final event = monitor.receive(sample, now);
          if (event != null) events.add(event);
          now += 100;
        }
      }

      sample(next, 20);
      sample(none, 5);
      sample(next, 6);
      sample(ambiguous, 5);
      sample(next, 6);
      sample(middle, 6);
      expect(events, isEmpty);
      now += 1100;
      sample(middle, 9);
      expect(events, isEmpty);
      sample(none, 6);
      sample(middle, 22);
      sample(next, 9);
      expect(events, [HandCue.flag]);
      sample(none, 6);
      sample(next, 9);
      expect(events, [HandCue.flag, HandCue.next]);
    },
  );

  test('full FDI sequence crosses arches and flags only once', () {
    final review = ToothReview()..selected = 28;
    review.apply(HandCue.next);
    expect(review.selected, 38);
    expect(review.upper, isFalse);
    review.apply(HandCue.flag);
    review.apply(HandCue.flag);
    review.apply(HandCue.previous);
    expect(review.selected, 28);
    expect(review.flags, {38});
    expect(ToothReview.order.toSet().length, 32);
    for (var i = 0; i < 32; i++) {
      review.apply(HandCue.next);
    }
    expect(review.selected, 28);
  });

  test(
    'desktop bridge accepts only the matching origin, path and compact zone messages',
    () async {
      final messages = <String>[];
      final delivered = Completer<void>();
      final server = await CueBridge.start((value) {
        messages.add(value);
        if (value == '0,25,0') delivered.complete();
      }, true);
      addTearDown(server.close);
      final client = _Direct().createHttpClient(null)
        ..findProxy = (_) => 'DIRECT';
      addTearDown(() => client.close(force: true));
      final url = server.url;
      expect(url.host, '127.0.0.1');
      final get = await (await client.getUrl(url)).close();
      expect(get.statusCode, 200);
      expect(get.headers.value('Cache-Control'), 'no-store');
      final html = await utf8.decodeStream(get);
      expect(html, contains('lang="mn"'));
      expect(html, contains('audio:false'));
      expect(html, contains('Зогсоох'));
      final wrong = await (await client.getUrl(
        url.resolve('/unknown'),
      )).close();
      expect(wrong.statusCode, 404);
      await wrong.drain<void>();
      Future<int> post(String value, {String? origin, String? host}) async {
        final request = await client.postUrl(url);
        request.headers.set('Origin', origin ?? url.origin);
        if (host != null) request.headers.set('Host', host);
        request.headers.contentType = ContentType.text;
        request.contentLength = utf8.encode(value).length;
        request.write(value);
        final response = await request.close();
        await response.drain<void>();
        return response.statusCode;
      }

      expect(await post('0,25,0', origin: 'https://example.org'), 403);
      expect(await post('0,25,0', host: 'example.org'), 404);
      expect(await post('0,999,0'), 400);
      expect(await post('100,100,100,100'), 413);
      expect(await post('wait'), 204);
      expect(await post('0,25,0'), 204);
      await delivered.future.timeout(const Duration(seconds: 3));
      expect(messages, ['wait', '0,25,0']);
      final embedded = cameraDocument(mn: false, embedded: true);
      expect(embedded, contains('postMessage('));
      expect(embedded, isNot(contains('fetch(')));
    },
  );

  testWidgets(
    'manual review requires explicit confirmation before clipboard access',
    (tester) async {
      await tester.binding.setSurfaceSize(const Size(1180, 850));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final clipboard = <String>[];
      final messenger = tester.binding.defaultBinaryMessenger;
      messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
        if (call.method == 'Clipboard.setData') {
          clipboard.add(call.arguments['text']);
        }
        return null;
      });
      addTearDown(
        () => messenger.setMockMethodCallHandler(SystemChannels.platform, null),
      );
      await tester.pumpWidget(
        MaterialApp(theme: clinicTheme(), home: const HandCuePage()),
      );
      expect(find.byType(CueCamera), findsNothing);
      Future<void> press(String name) async {
        await tester.tap(find.byKey(ValueKey('handcue-$name')));
        await tester.pumpAndSettle();
      }

      await press('flag');
      await press('next');
      await press('flag');
      expect(find.text('FDI  21'), findsOneWidget);
      expect(find.byType(InputChip), findsNWidgets(2));
      await tester.ensureVisible(find.text('Review & copy'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Review & copy'));
      await tester.pumpAndSettle();
      expect(clipboard, isEmpty);
      await tester.tap(find.widgetWithText(FilterChip, 'FDI 11'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Copy selected'));
      await tester.pumpAndSettle();
      expect(clipboard, ['FDI · 21']);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('Mongolian manual controls fit a narrow phone', (tester) async {
    await tester.binding.setSurfaceSize(const Size(340, 700));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final old = clinicLanguage.value;
    clinicLanguage.setLocale(const Locale('mn'));
    addTearDown(() => clinicLanguage.setLocale(old));
    await tester.pumpWidget(
      MaterialApp(theme: clinicTheme(), home: const HandCuePage()),
    );
    await tester.tap(find.text('Доод'));
    await tester.pumpAndSettle();
    expect(find.text('FDI  41'), findsOneWidget);
    expect(find.byType(CueCamera), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
