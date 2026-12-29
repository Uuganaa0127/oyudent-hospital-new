part of 'smile_page.dart';

/// Only the signed-in workstation talks to the authenticated API. The phone
/// receives a short code and the clinic's own LAN upload page, never a token.
class _PhoneCapture extends StatefulWidget {
  const _PhoneCapture({
    required this.session,
    required this.allowed,
    required this.onResult,
  });
  final HospitalSession session;
  final bool Function() allowed;
  final ValueChanged<SmileInput?> onResult;

  @override
  State<_PhoneCapture> createState() => _PhoneCaptureState();
}

class _PhoneCaptureState extends State<_PhoneCapture> {
  late final _session = widget.session;
  String? _code, _url, _issue;
  int _seconds = 0;
  bool _fetching = false, _verified = false, _closed = false;
  Timer? _clock;
  SmileInput? _input;
  ui.Image? _preview;

  bool get _active => mounted && !_closed && widget.allowed();

  @override
  void initState() {
    super.initState();
    _start();
  }

  static bool _localPhoneAddress(String url) {
    final uri = Uri.tryParse(url);
    if (uri == null ||
        uri.scheme != 'https' ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment ||
        uri.path != '/phone' ||
        uri.port < 1 ||
        uri.port > 65535 ||
        url != 'https://${uri.host}:${uri.port}/phone') {
      return false;
    }
    final octets = uri.host.split('.');
    if (octets.length != 4 ||
        octets.any((part) {
          final value = int.tryParse(part);
          return value == null ||
              value < 0 ||
              value > 255 ||
              value.toString() != part;
        })) {
      return false;
    }
    final first = int.parse(octets.first), second = int.parse(octets[1]);
    return first == 10 ||
        (first == 172 && second >= 16 && second <= 31) ||
        (first == 192 && second == 168);
  }

  Future<void> _cancelServer(String code) async {
    try {
      await _session.cancelPhonePhoto(code);
    } catch (_) {
      // An expired or already consumed code can no longer be deleted.
      // A disconnected server also expires unclaimed requests independently.
    }
  }

  void _stop({bool cancel = true}) {
    _clock?.cancel();
    _clock = null;
    final code = _code;
    _code = null;
    _url = null;
    if (cancel && code != null) unawaited(_cancelServer(code));
  }

  void _end(SmileInput? photo) {
    if (!_active) return;
    _closed = true;
    _stop();
    widget.onResult(photo);
  }

  @override
  void dispose() {
    _closed = true;
    _stop();
    _preview?.dispose();
    _input = null;
    super.dispose();
  }

  void _fail(String message) {
    if (!_active) return;
    _stop();
    setState(() => _issue = message);
  }

  Future<void> _start() async {
    try {
      final response = await _session.call('phone/start', {});
      final code = response['code'],
          url = response['url'],
          seconds = response['expires'];
      if (code is! String || !RegExp(r'^[0-9]{8}$').hasMatch(code)) {
        throw const FormatException();
      }
      if (!_active) {
        unawaited(_cancelServer(code));
        return;
      }
      _code = code;
      if (url is! String ||
          !_localPhoneAddress(url) ||
          seconds is! int ||
          seconds < 1 ||
          seconds > 180) {
        throw const FormatException();
      }
      setState(() {
        _url = url;
        _seconds = seconds;
      });
      _clock = Timer.periodic(const Duration(seconds: 1), (timer) {
        if (!_active) {
          _stop();
          return;
        }
        if (timer.tick >= seconds) {
          _fail(
            _s(
              'The phone code expired. Request a new code.',
              'Кодын хугацаа дууслаа. Шинэ код авна уу.',
            ),
          );
          return;
        }
        setState(() => _seconds = seconds - timer.tick);
        if (!_fetching && timer.tick.isEven) unawaited(_poll(code));
      });
    } catch (_) {
      _fail(
        _s(
          'Phone transfer unavailable. Check the main PC’s local IP and phone service.',
          'Утаснаас зураг авах боломжгүй. Үндсэн компьютерийн дотоод IP болон холболтыг шалгана уу.',
        ),
      );
    }
  }

  Future<void> _poll(String code) async {
    _fetching = true;
    try {
      final response = await _session.call('phone/$code');
      if (!_active || _code != code) return;
      if (response['status'] == 'waiting') return;
      final encoded = response['image'];
      if (response['status'] != 'ready' ||
          encoded is! String ||
          encoded.isEmpty ||
          encoded.length > 4 * ((smilePhotoLimit + 2) ~/ 3)) {
        throw const FormatException();
      }
      // GET consumes the single-use upload. Drop the code before decoding.
      setState(() => _stop(cancel: false));
      final input = SmileInput.capture(base64Decode(encoded), '');
      final buffer = await ui.ImmutableBuffer.fromUint8List(input.bytes);
      final codec = await ui.instantiateImageCodecWithSize(
        buffer,
        getTargetSize: (w, h) {
          if (w <= 900 && h <= 900) return const ui.TargetImageSize();
          return w >= h
              ? const ui.TargetImageSize(width: 900)
              : const ui.TargetImageSize(height: 900);
        },
      );
      try {
        final image = (await codec.getNextFrame()).image;
        if (!_active) {
          image.dispose();
          return;
        }
        setState(() {
          _input = input;
          _preview = image;
        });
      } finally {
        codec.dispose();
      }
    } catch (_) {
      if (_active && _issue == null) {
        _fail(
          _s(
            'The phone transfer ended or the photo was unreadable. Start a new transfer.',
            'Холболт дууссан эсвэл зургийг уншиж чадсангүй. Дахин оролдоно уу.',
          ),
        );
      }
    } finally {
      _fetching = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final remaining =
        '${_seconds ~/ 60}:${(_seconds % 60).toString().padLeft(2, "0")}';
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(18),
        child: Container(
          constraints: const BoxConstraints(maxWidth: 540),
          padding: const EdgeInsets.all(22),
          decoration: BoxDecoration(
            color: Colors.white,
            border: Border.all(color: line),
            borderRadius: BorderRadius.circular(18),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                children: [
                  const Icon(Icons.phonelink_ring_outlined, color: actionColor),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      _preview == null
                          ? _s('Phone photo', 'Утасны зураг')
                          : _s(
                              'Review phone photo',
                              'Утаснаас ирсэн зургийг шалгах',
                            ),
                      style: title(21),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              if (_issue != null) ...[
                Text(_issue!),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () {
                    setState(() => _issue = null);
                    _start();
                  },
                  child: Text(_s('Request new code', 'Шинэ код авах')),
                ),
              ] else if (_preview != null) ...[
                ClipRRect(
                  borderRadius: corner,
                  child: ColoredBox(
                    color: const Color(0xff101c30),
                    child: RawImage(
                      image: _preview,
                      height: 280,
                      fit: BoxFit.contain,
                    ),
                  ),
                ),
                Material(
                  color: Colors.white,
                  child: CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    title: Text(
                      _s(
                        'I verified the client and their consent to use this photo.',
                        'Үйлчлүүлэгч мөн эсэх болон энэ зургийг ашиглах зөвшөөрлийг шалгасан.',
                      ),
                    ),
                    value: _verified,
                    onChanged: (v) => setState(() => _verified = v ?? false),
                  ),
                ),
                FilledButton(
                  onPressed: _verified ? () => _end(_input) : null,
                  child: Text(_s('Use this photo', 'Энэ зургийг ашиглах')),
                ),
              ] else if (_code == null) ...[
                const LinearProgressIndicator(),
                const SizedBox(height: 12),
                Text(
                  _s(
                    'Connecting to the clinic…',
                    'Эмнэлэгтэй холбогдож байна…',
                  ),
                ),
              ] else ...[
                Text(
                  _s(
                    'Connect the phone to the clinic Wi-Fi. Open this address in the phone browser.',
                    'Утсаа эмнэлгийн Wi-Fi сүлжээнд холбож, доорх хаягийг утасны хөтөч дээр нээнэ үү.',
                  ),
                ),
                const SizedBox(height: 12),
                SelectableText(
                  _url!,
                  style: title(17).copyWith(color: actionColor),
                ),
                const SizedBox(height: 12),
                Text(
                  _s(
                    'The clinic uses a local, self-signed HTTPS certificate. Verify the IP address and certificate with your clinic. Never accept an unknown certificate.',
                    'Эмнэлгийн дотоод HTTPS гэрчилгээ нь өөрийн гарын үсэгтэй. IP хаяг болон гэрчилгээг эмнэлэгтэйгээ тулгаж шалгана уу. Үл таних гэрчилгээг бүү зөвшөөр.',
                  ),
                  style: caption,
                ),
                const SizedBox(height: 18),
                Container(
                  decoration: BoxDecoration(
                    color: subtle,
                    borderRadius: corner,
                    border: Border.all(color: line),
                  ),
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 14,
                  ),
                  child: Column(
                    children: [
                      Text(
                        _s('One-time code', 'Нэг удаагийн код'),
                        style: caption,
                      ),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          _code!,
                          style: title(
                            36,
                          ).copyWith(fontFeatures: tabular, letterSpacing: 5),
                        ),
                      ),
                      Text(
                        '${_s("Time remaining", "Үлдсэн хугацаа")}  $remaining',
                        style: caption.copyWith(fontFeatures: tabular),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  _s(
                    'Enter the code on the phone and send one smile photo. The main PC holds it temporarily for review. The chart is unchanged until you choose to save.',
                    'Кодыг утсандаа оруулж инээмсэглэлийн нэг зураг илгээнэ үү. Үндсэн компьютерт түр хүлээн авна. Зөвхөн таны сонголтоор картанд хадгална.',
                  ),
                ),
              ],
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () => _end(null),
                child: Text(
                  _preview == null
                      ? tr('Cancel')
                      : _s('Discard photo', 'Зураг устгах'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
