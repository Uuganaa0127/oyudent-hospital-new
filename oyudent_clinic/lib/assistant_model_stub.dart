import 'assistant_logic.dart';

bool get supportsLocalModel => false;
Future<DeskRequest> routeLocal(String prompt, String model, DateTime today) =>
    throw UnsupportedError('Local models require the desktop app.');
