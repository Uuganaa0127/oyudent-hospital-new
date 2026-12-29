bool get supportsDraftRewrite => false;

Future<String> rewriteDraft(String model, String text) =>
    throw UnsupportedError('Local rewriting requires the desktop app.');
