import 'l10n/language.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'assistant_logic.dart';

bool get supportsLocalModel =>
    Platform.isMacOS || Platform.isWindows || Platform.isLinux;
Future<DeskRequest> routeLocal(
  String prompt,
  String model,
  DateTime today,
) async {
  if (model.trim().isEmpty) {
    throw const FormatException('Enter the name of an installed Ollama model.');
  }
  final client = HttpClient()
    ..connectionTimeout = const Duration(seconds: 4)
    ..findProxy = (_) => 'DIRECT';
  Future<DeskRequest> send() async {
    final req = await client.postUrl(
      Uri.parse('http://127.0.0.1:11434/api/chat'),
    );
    req.followRedirects = false;
    req.headers.contentType = ContentType.json;
    req.write(
      jsonEncode({
        'model': model.trim(),
        'stream': false,
        'format': 'json',
        'options': {'temperature': 0},
        'messages': [
          {
            'role': 'system',
            'content':
                'Classify a dental front-desk request. Return one JSON object with task, doctor, patient, service and date. Task must be schedule, queue (patients waiting), time (actual treatment minutes), teeth (examined teeth), openings (find or draft a booking), or unsupported. Reject medical advice, deletion, cancellation and unsupported actions. Extract only explicitly mentioned names or patient chart ID verbatim. Unknown fields are empty strings. Date is YYYY-MM-DD. Today is ${today.toLocal().toIso8601String().split("T").first}. Never answer the question yourself.',
          },
          {'role': 'user', 'content': prompt},
        ],
      }),
    );
    final response = await req.close();
    if (response.statusCode != 200) {
      throw FormatException(
        isMongolian
            ? 'Ollama HTTP ${response.statusCode} алдаа буцаалаа. Суулгасан загварын нэрийг шалгана уу.'
            : 'Ollama returned HTTP ${response.statusCode}. Check the installed model name.',
      );
    }
    final raw = await utf8.decoder.bind(response).join();
    final answer = jsonDecode(raw)['message']['content'];
    return DeskRequest.fromModel(jsonDecode(answer) as Map<String, dynamic>);
  }

  try {
    return await send().timeout(const Duration(seconds: 60));
  } on SocketException {
    throw const FormatException(
      'Ollama is unavailable on this computer. Start Ollama or switch to Built-in.',
    );
  } on TimeoutException {
    throw const FormatException(
      'The local model timed out. Retry or switch to Built-in.',
    );
  } finally {
    client.close(force: true);
  }
}
