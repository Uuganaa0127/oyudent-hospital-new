import 'dart:io';
import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:oyudent_clinic/scan/case_file.dart';
import 'package:oyudent_clinic/studios/studio_native.dart';

void main() {
  test(
    'Private studio bridge rejects copied links, repeat reads and wrong origins',
    () async {
      final bridge = StudioServer('assets/studios/splint.html', [
        CaseFile('upper', 'stl', Uint8List.fromList([1, 2, 3])),
      ]);
      final uri = await bridge.start();
      addTearDown(bridge.close);
      final client = HttpClient();
      addTearDown(() => client.close(force: true));
      Future<(int, List<int>)> read(
        Uri url, {
        String site = 'same-origin',
      }) async {
        final request = await client.getUrl(url);
        request.headers.set('Sec-Fetch-Site', site);
        final response = await request.close();
        final body = await response.fold<List<int>>([], (a, b) => a..addAll(b));
        return (response.statusCode, body);
      }

      expect((await read(uri.resolve('/manifest'))).$1, 403);
      expect((await read(uri.resolve('file/0'), site: 'cross-site')).$1, 403);
      expect((await read(uri.resolve('manifest'))).$1, 200);
      final bytes = await read(uri.resolve('file/0'));
      expect(bytes.$2, [1, 2, 3]);
      expect((await read(uri.resolve('file/0'))).$1, 410);
    },
  );
}
