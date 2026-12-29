import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;

typedef RowData = Map<String, dynamic>;

/// Sessions stay in memory. A shared workspace never reads or merges the demo
/// preferences. A stale revision requires a refresh and a new user action.
class HospitalSession {
  HospitalSession({String? base}) : base = base ?? apiBase(Uri.base);

  /// HTTPS chair installations serve the clinic API on the same origin.
  /// Local desktop and preview installs keep the original loopback service.
  static String apiBase(Uri page) {
    const configured = String.fromEnvironment('OYUDENT_API_BASE');
    if (configured.isNotEmpty) return configured;
    return page.scheme == 'https' ? page.origin : 'http://127.0.0.1:8795';
  }

  final String base;
  String _token = '';
  String user = '', role = '', branchName = '';
  int branch = 1, _revision = -1;
  int? _loadedBranch;
  int? patient;
  // Set by the server from an approved invitation for this user and branch.
  // A username or a display name is never a dentist identifier.
  String? doctorId;
  Set<String> scopes = {};
  List<RowData> branches = [], accounts = [], events = [];
  List<RowData> doctorRequests = [];
  int get revision => _revision;
  HospitalSession atBranch(int id) {
    if (!admin || !branches.any((b) => b['id'] == id)) {
      throw const FormatException('Branch unavailable.');
    }
    return HospitalSession(base: base)
      .._token = _token
      ..role = role
      ..user = user
      ..branch = id
      ..scopes = Set<String>.of(scopes);
  }

  bool get admin => role == 'admin';
  Future<Uint8List> _request(
    String method,
    String path, {
    Object? data,
    Uint8List? bytes,
  }) async {
    final request = http.Request(method, Uri.parse('$base/api/$path'))
      ..followRedirects = false;
    if (_token.isNotEmpty) request.headers['Authorization'] = 'Bearer $_token';
    request.headers['X-Oyudent-Branch'] = '$branch';
    if (bytes != null) {
      request.headers['Content-Type'] = 'application/octet-stream';
      request.bodyBytes = bytes;
    } else if (data != null) {
      request.headers['Content-Type'] = 'application/json';
      request.bodyBytes = utf8.encode(jsonEncode(data));
    }
    try {
      final response = await http.Response.fromStream(
        await request.send().timeout(const Duration(seconds: 60)),
      ).timeout(const Duration(seconds: 60));
      if (response.statusCode != 200) {
        throw FormatException(
          (jsonDecode(utf8.decode(response.bodyBytes)) as Map)['error']
                  as String? ??
              'The request was declined.',
        );
      }
      return response.bodyBytes;
    } on TimeoutException {
      throw const FormatException(
        'Request timed out. Refresh before retrying.',
      );
    } on http.ClientException {
      if (base.startsWith('https://')) {
        throw const FormatException(
          'Cannot reach the clinic server. Check the chair connection.',
        );
      }
      throw const FormatException(
        'Cannot reach the shared server. Start the Oyudent hospital service on this computer.',
      );
    }
  }

  Future<RowData> call(String path, [RowData? data]) async =>
      jsonDecode(
            utf8.decode(
              await _request(data == null ? 'GET' : 'POST', path, data: data),
            ),
          )
          as RowData;
  Future<void> signIn(String name, String password, {String? seed}) async {
    final response = await call(seed == null ? 'login' : 'setup', {
      'user': name.trim(),
      'password': password,
      if (seed != null) 'clinic': jsonDecode(seed),
    });
    _token = response['token'];
    user = response['user'];
    role = response['role'];
    patient = response['patient'];
    doctorId = null;
    scopes = Set<String>.from(response['scopes']);
    branch = response['branch'];
  }

  Future<String> read() async {
    final info = await call('state');
    final value = jsonEncode(info['clinic']);
    acceptSnapshot(info);
    return value;
  }

  // Install metadata only after the complete response has been validated.
  // A discarded background read must never advance the next write revision.
  void acceptSnapshot(RowData info) {
    final nextBranches = List<RowData>.from(info['branches']);
    final nextAccounts = List<RowData>.from(info['accounts']);
    final nextEvents = List<RowData>.from(info['events']);
    final nextRequests = List<RowData>.from(info['doctorRequests'] ?? const []);
    final nextName =
        nextBranches.firstWhere((b) => b['id'] == branch)['name'] as String;
    final nextRevision = info['revision'] as int;
    doctorId = role == 'doctor' ? info['doctorId'] as String? : null;
    branches = nextBranches;
    accounts = nextAccounts;
    events = nextEvents;
    doctorRequests = nextRequests;
    branchName = nextName;
    _revision = nextRevision;
    _loadedBranch = branch;
  }

  Future<void> write(String value) async {
    if (_loadedBranch != branch) {
      throw const FormatException('Refresh this branch before saving.');
    }

    final result = await call('save', {
      'revision': _revision,
      'clinic': jsonDecode(value),
    });
    _revision = result['revision'];
  }

  Future<String> upload(Uint8List bytes) async {
    final result = await _request('POST', 'blob', bytes: bytes);
    return (jsonDecode(utf8.decode(result)) as Map)['key'] as String;
  }

  Future<Uint8List> download(String key) =>
      _request('GET', 'blob/${Uri.encodeComponent(key)}');
  Future<void> discard(String key) async {
    await _request('DELETE', 'blob/${Uri.encodeComponent(key)}');
  }

  Future<void> cancelPhonePhoto(String code) async {
    if (!RegExp(r'^[0-9]{8}$').hasMatch(code)) {
      throw const FormatException('Invalid phone photo code.');
    }
    await _request('DELETE', 'phone/$code');
  }

  Future<void> logout() async {
    try {
      await call('logout', {});
    } finally {
      _token = '';
      doctorId = null;
    }
  }
}
