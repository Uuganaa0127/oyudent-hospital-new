import 'package:file_selector/file_selector.dart' as picker;
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

const _background = Color(0xff080d19);
const _surface = Color(0xff10182a);
const _edge = Color(0xff27354e);
const _cyan = Color(0xff47ecff);
const _violet = Color(0xffac91ff);
const _text = Color(0xffe7f0ff);
const _muted = Color(0xffa7b7d0);

// The enum names are also the fixed action keys accepted by JawNav.open.
enum _Tool {
  viewer('CBCT viewer', 'CBCT харах', Icons.grid_view_rounded),
  anatomy('Anatomy layers', 'Анатоми', Icons.layers_outlined),
  scans('Oral scans', 'Амны скан', Icons.scanner_outlined),
  movement('Jaw movement', 'Эрүүний хөдөлгөөн', Icons.open_with_rounded),
  teeth('Tooth studio', 'Шүдний студи', Icons.view_in_ar_outlined),
  splint('Auto splint', 'Автомат сплинт', Icons.architecture_outlined),
  crown('AI Crown', 'AI бүрээс', Icons.auto_awesome_outlined),
  veneer('AI Veneer', 'AI нүүрэвч', Icons.filter_none_rounded),
  bridge('AI Bridge', 'AI гүүр', Icons.linear_scale_rounded),
  rpd('AI RPD', 'AI RPD · Хэсгийн шүдэлбэр', Icons.polyline_outlined),
  patient('Patient view', 'Үйлчлүүлэгч', Icons.person_outline_rounded);

  const _Tool(this.label, this.mn, this.icon);
  final String label, mn;
  final IconData icon;
}

const _groups = {
  'Design': [
    _Tool.veneer,
    _Tool.rpd,
    _Tool.crown,
    _Tool.bridge,
    _Tool.teeth,
    _Tool.splint,
  ],
  'Imaging': [_Tool.viewer, _Tool.anatomy, _Tool.scans, _Tool.movement],
  // The file-based mobile WebView cannot load the camera tracking worker.
  'Review': [_Tool.patient],
};

bool _mongolian(BuildContext context) =>
    Localizations.localeOf(context).languageCode == 'mn';

/// Standalone, local viewer route for Android and iOS hospital apps.
class CbctJawStudioPage extends StatefulWidget {
  const CbctJawStudioPage({super.key});

  @override
  State<CbctJawStudioPage> createState() => _CbctJawStudioPageState();
}

class _CbctJawStudioPageState extends State<CbctJawStudioPage> {
  static const _entry = 'packages/cbct_jaw_studio/index.html';
  final _scaffold = GlobalKey<ScaffoldState>();
  late final WebViewController _controller;
  late final WebViewWidget _viewer;
  _Tool _currentTool = _Tool.viewer;
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController();
    _viewer = WebViewWidget(controller: _controller);
    _load();
  }

  Future<List<String>> _pickFiles(FileSelectorParams params) async {
    if (params.mode == FileSelectorMode.save || !mounted) return [];
    try {
      final files = <picker.XFile>[];
      if (params.mode == FileSelectorMode.openMultiple) {
        files.addAll(await picker.openFiles());
      } else {
        final file = await picker.openFile();
        if (file != null) files.add(file);
      }
      if (!mounted) return [];
      return files.map((file) {
        final uri = Uri.parse(file.path);
        return uri.hasScheme ? uri.toString() : Uri.file(file.path).toString();
      }).toList();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Unable to open the selected files.')),
        );
      }
      return [];
    }
  }

  void _showError() {
    if (!mounted) return;
    setState(() {
      _loading = false;
      _failed = true;
    });
  }

  void _syncNavigation(JavaScriptMessage message) {
    if (!mounted) return;
    if (message.message == 'unavailable') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('This tool is currently unavailable.')),
      );
      return;
    }
    for (final tool in _Tool.values) {
      if (message.message == tool.name && tool != _currentTool) {
        setState(() => _currentTool = tool);
        return;
      }
    }
  }

  Future<void> _load() async {
    try {
      await _controller.setJavaScriptMode(JavaScriptMode.unrestricted);
      await _controller.addJavaScriptChannel(
        'OyudentJawNav',
        onMessageReceived: _syncNavigation,
      );
      final platform = _controller.platform;
      if (platform is AndroidWebViewController) {
        await platform.setOnShowFileSelector(_pickFiles);
      }
      await _controller.setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) {
            final uri = Uri.tryParse(request.url);
            final localViewer =
                uri != null &&
                uri.scheme == 'file' &&
                uri.path.endsWith('/$_entry');
            return localViewer
                ? NavigationDecision.navigate
                : NavigationDecision.prevent;
          },
          onWebResourceError: (error) {
            if (error.isForMainFrame == true) _showError();
          },
          onPageFinished: (_) async {
            if (!mounted || _failed) return;
            try {
              // The local sample may still be decoding after page load.
              // JawNav queues selections while that dialog is open.
              final ready = await _controller.runJavaScriptReturningResult("""
                document.getElementById('videoToggle').hidden = true;
                document.querySelector('.import.folder').hidden = true;
                document.getElementById('full').hidden = true;
                document.getElementById('patientFull').hidden = true;
                document.getElementById('exportShell').hidden = true;
                document.querySelector('#examples .actions').hidden = true;
                (!!document.getElementById('study').textContent ||
                 document.getElementById('exampleLoading').open) &&
                window.JawNav.open('attach');
              """);
              if (ready != true) {
                _showError();
                return;
              }
              if (mounted) setState(() => _loading = false);
            } catch (_) {
              _showError();
            }
          },
        ),
      );
      if (mounted) await _controller.loadFlutterAsset(_entry);
    } catch (_) {
      _showError();
    }
  }

  Future<void> _openTool(_Tool tool) async {
    _scaffold.currentState?.closeEndDrawer();
    if (_loading || _failed) return;
    try {
      // Only pass enum keys to the local viewer. It reports actual selection
      // through OyudentJawNav, including changes made inside a dialog.
      await _controller.runJavaScript(
        "if (!window.JawNav.open('${tool.name}')) {"
        "  window.OyudentJawNav.postMessage('unavailable');"
        "} void 0;",
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Could not open ${tool.label}.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final pinned = size.width >= 1120 && size.height >= 520;
    final menu = _ToolMenu(
      currentTool: _currentTool,
      onOpen: _loading || _failed ? null : _openTool,
      onClose: pinned ? null : () => _scaffold.currentState?.closeEndDrawer(),
    );
    return Scaffold(
      key: _scaffold,
      backgroundColor: _background,
      drawerScrimColor: const Color(0xa300040d),
      // Keep horizontal drags on the scan available for rotation and panning.
      endDrawerEnableOpenDragGesture: false,
      endDrawer: pinned
          ? null
          : Drawer(
              backgroundColor: _background,
              surfaceTintColor: Colors.transparent,
              child: SafeArea(child: menu),
            ),
      appBar: AppBar(
        backgroundColor: _background,
        surfaceTintColor: Colors.transparent,
        foregroundColor: _text,
        centerTitle: false,
        titleSpacing: 12,
        title: const Text(
          'CBCT Jaw Studio',
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
        ),
        actions: [
          if (size.width >= 500)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 16),
              child: Text(
                'RESEARCH ONLY',
                style: TextStyle(
                  color: _violet,
                  fontSize: 11,
                  letterSpacing: 1.5,
                ),
              ),
            ),
          if (!pinned)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: TextButton.icon(
                onPressed: () => _scaffold.currentState?.openEndDrawer(),
                style: TextButton.styleFrom(foregroundColor: _cyan),
                icon: const Icon(Icons.menu_rounded),
                label: Text(
                  _mongolian(context) ? 'Загвар ба цэс' : 'Design & tools',
                ),
              ),
            ),
        ],
        bottom: const PreferredSize(
          preferredSize: Size.fromHeight(2),
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(colors: [_cyan, _edge, _violet]),
            ),
            child: SizedBox(height: 2, width: double.infinity),
          ),
        ),
      ),
      body: SafeArea(
        child: Row(
          children: [
            SizedBox(width: pinned ? 248 : 0, child: pinned ? menu : null),
            // Keep the platform view in the same slot when switching tools
            // or rotating a tablet. Reloading would discard the active scan.
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  _viewer,
                  if (_loading || _failed)
                    ColoredBox(
                      color: _background,
                      child: Center(
                        child: _failed
                            ? const Text(
                                'Unable to load the local CBCT viewer.',
                                style: TextStyle(color: _text),
                              )
                            : const CircularProgressIndicator(color: _cyan),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ToolMenu extends StatelessWidget {
  const _ToolMenu({required this.currentTool, this.onOpen, this.onClose});

  static const _mn = {
    'Imaging': 'Дүрслэл',
    'Design': 'Загвар',
    'Review': 'Хяналт',
  };

  final _Tool currentTool;
  final ValueChanged<_Tool>? onOpen;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    final mongolian = _mongolian(context);
    return Material(
      color: _background,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 24),
        children: [
          Row(
            children: [
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: 8),
                child: Icon(Icons.hub_outlined, color: _cyan),
              ),
              Expanded(
                child: Text(
                  mongolian ? 'Студийн цэс' : 'Studio tools',
                  style: const TextStyle(
                    color: _text,
                    fontWeight: FontWeight.bold,
                    fontSize: 18,
                  ),
                ),
              ),
              if (onClose != null)
                IconButton(
                  tooltip: mongolian ? 'Цэс хаах' : 'Close tools',
                  onPressed: onClose,
                  color: _muted,
                  icon: const Icon(Icons.close_rounded),
                ),
            ],
          ),
          for (final group in _groups.entries) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 20, 12, 6),
              child: Semantics(
                header: true,
                child: Text(
                  (mongolian ? _mn[group.key]! : group.key).toUpperCase(),
                  style: const TextStyle(
                    color: _violet,
                    fontSize: 12,
                    letterSpacing: 1.6,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
            for (final tool in group.value)
              ListTile(
                contentPadding: const EdgeInsets.symmetric(horizontal: 12),
                minTileHeight: 50,
                minLeadingWidth: 22,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10),
                ),
                selected: currentTool == tool,
                enabled: onOpen != null,
                selectedTileColor: _surface,
                selectedColor: _cyan,
                textColor: _text,
                iconColor: _muted,
                leading: Icon(tool.icon, size: 22),
                title: Text(mongolian ? tool.mn : tool.label),
                trailing: currentTool == tool
                    ? const Icon(Icons.chevron_right_rounded, color: _cyan)
                    : null,
                onTap: onOpen == null ? null : () => onOpen!(tool),
              ),
          ],
          const Divider(height: 32, color: _edge),
          Text(
            mongolian
                ? 'Судалгааны зориулалттай. Загварыг эмчилгээ, үйлдвэрлэлд ашиглахгүй.'
                : 'Research only. Do not use generated designs for treatment or manufacturing.',
            style: const TextStyle(color: _muted, fontSize: 13, height: 1.45),
          ),
        ],
      ),
    );
  }
}
