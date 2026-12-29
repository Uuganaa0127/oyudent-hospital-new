@TestOn('vm')
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/scan_folder_model.dart';
import 'package:oyudent_clinic/scan/scan_folders_io.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

void main() {
  final previous = SharedPreferencesAsyncPlatform.instance;
  late Directory temp, cbct, oral;
  late DeviceFolders folders;
  String? selected;

  setUp(() async {
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
    temp = await Directory.systemTemp.createTemp('oyudent-scans-');
    cbct = await Directory.fromUri(temp.uri.resolve('scans/')).create();
    oral = await Directory.fromUri(temp.uri.resolve('scans-oral/')).create();
    selected = null;
    folders = DeviceFolders(pick: () async => selected);
  });

  tearDown(() async {
    SharedPreferencesAsyncPlatform.instance = previous;
    expect(
      await temp.parent.resolveSymbolicLinks(),
      await Directory.systemTemp.resolveSymbolicLinks(),
    );
    await temp.delete(recursive: true);
  });

  test(
    'saves each folder separately, retains it on cancel, and forgets one',
    () async {
      selected = cbct.path;
      await folders.choose(ScanKind.cbct);
      selected = oral.path;
      await folders.choose(ScanKind.oral);
      selected = null;
      expect(await folders.choose(ScanKind.oral), isNull);
      final restored = DeviceFolders();
      expect(
        (await restored.saved(ScanKind.oral))?.label,
        await oral.resolveSymbolicLinks(),
      );
      await restored.forget(ScanKind.oral);
      expect(await folders.saved(ScanKind.oral), isNull);
      expect(
        (await folders.saved(ScanKind.cbct))?.label,
        await cbct.resolveSymbolicLinks(),
      );
    },
  );

  test(
    'refuses identical, nested and parent folders without replacing the selection',
    () async {
      selected = cbct.path;
      await folders.choose(ScanKind.cbct);
      selected = oral.path;
      await folders.choose(ScanKind.oral);
      final nested = await Directory.fromUri(
        cbct.uri.resolve('study/'),
      ).create();
      for (final dir in [cbct, nested, temp]) {
        selected = dir.path;
        await expectLater(folders.choose(ScanKind.oral), throwsFormatException);
      }
      expect(
        (await folders.saved(ScanKind.oral))?.label,
        await oral.resolveSymbolicLinks(),
      );
    },
  );

  test(
    'enumerates only supported studies and meshes with relative paths',
    () async {
      selected = cbct.path;
      await folders.choose(ScanKind.cbct);
      selected = oral.path;
      await folders.choose(ScanKind.oral);
      for (final dir in [cbct, oral]) {
        for (final name in [
          'study/a.DCM',
          'b.dicom',
          'c.ZiP',
          'notes.txt',
          'upper.STL',
          'lower.ply',
          'bite.obj',
          'other.obj.bak',
        ]) {
          final file = await File.fromUri(
            dir.uri.resolve(name),
          ).create(recursive: true);
          await file.writeAsBytes([1, 2]);
        }
      }
      final studies = await folders.files(ScanKind.cbct);
      expect(
        studies.map((e) => e.path),
        unorderedEquals(['study/a.DCM', 'b.dicom', 'c.ZiP']),
      );
      final meshes = await folders.files(ScanKind.oral);
      expect(
        meshes.map((e) => e.path),
        unorderedEquals(['upper.STL', 'lower.ply', 'bite.obj']),
      );
      final slice = studies.singleWhere((e) => e.filename == 'a.DCM');
      expect(slice.size, 2);
      expect(await (await slice.open()).readAsBytes(), [1, 2]);
    },
  );

  test('rejects a scan modified after discovery or after selection', () async {
    selected = oral.path;
    await folders.choose(ScanKind.oral);
    final file = await File.fromUri(
      oral.uri.resolve('upper.stl'),
    ).writeAsBytes([1]);
    final entry = (await folders.files(ScanKind.oral)).single;
    final chosen = await entry.open();
    expect(await chosen.length(), 1);
    await file.setLastModified(
      entry.modified.subtract(const Duration(minutes: 5)),
    );
    await expectLater(chosen.length(), throwsFormatException);
    await file.writeAsBytes([2, 3]);
    await expectLater(entry.open(), throwsFormatException);
    await expectLater(chosen.readAsBytes(), throwsFormatException);
    final refreshed = (await folders.files(ScanKind.oral)).single;
    expect(await (await refreshed.open()).readAsBytes(), [2, 3]);
    await folders.forget(ScanKind.oral);
    await expectLater(refreshed.open(), throwsFormatException);
  });

  test(
    'refuses excessive nesting instead of returning an incomplete study',
    () async {
      selected = cbct.path;
      await folders.choose(ScanKind.cbct);
      final path = 'd/' * maxFolderDepth;
      final nested = await Directory.fromUri(
        cbct.uri.resolve(path),
      ).create(recursive: true);
      await File.fromUri(nested.uri.resolve('a.dcm')).create();
      expect(await folders.files(ScanKind.cbct), hasLength(1));
      await Directory.fromUri(nested.uri.resolve('deeper/')).create();
      await expectLater(folders.files(ScanKind.cbct), throwsFormatException);
    },
  );

  test('reports an unavailable root without leaking its path', () async {
    selected = cbct.path;
    await folders.choose(ScanKind.cbct);
    await cbct.delete();
    await expectLater(
      folders.files(ScanKind.cbct),
      throwsA(
        isA<FormatException>().having(
          (e) => e.message,
          'message',
          'Choose the scan folder again.',
        ),
      ),
    );
    await expectLater(folders.choose(ScanKind.cbct), throwsFormatException);
  });

  test('does not follow links into other directories', () async {
    selected = cbct.path;
    await folders.choose(ScanKind.cbct);
    await File.fromUri(oral.uri.resolve('external.dcm')).create();
    final link = Link.fromUri(cbct.uri.resolve('link'));
    try {
      await link.create(oral.path);
    } on FileSystemException catch (e) {
      if (!Platform.isWindows || e.osError?.errorCode != 1314) rethrow;
      markTestSkipped('This Windows account cannot create symbolic links.');
      return;
    }
    expect(await folders.files(ScanKind.cbct), isEmpty);
    selected = link.path;
    await expectLater(folders.choose(ScanKind.oral), throwsFormatException);
  });
}
