import 'dart:io';
import 'package:hooks/hooks.dart';
import 'package:code_assets/code_assets.dart';

// The engine is built on the developer machine and bundled with the desktop app.
// No Rust toolchain, Python service or neural network is required on the PC.
Future<void> main(List<String> args) => build(args, (input, output) async {
  if (!input.config.buildCodeAssets) return;
  final config = input.config.code;
  final target = switch (config.targetOS) {
    OS.macOS => 'apple-darwin',
    OS.windows => 'pc-windows-msvc',
    OS.linux => 'unknown-linux-gnu',
    _ => null,
  };
  if (target == null) return;
  final cpu = switch (config.targetArchitecture) {
    Architecture.arm64 => 'aarch64',
    Architecture.x64 => 'x86_64',
    _ => throw UnsupportedError(
      'The desktop scan engine requires x64 or ARM64.',
    ),
  };
  final src = Directory.fromUri(input.packageRoot.resolve('rust/'));
  output.dependencies.addAll(
    src.listSync().where((f) => f.path.endsWith('.rs')).map((f) => f.uri),
  );
  final file = input.outputDirectory.resolve(
    config.targetOS.dylibFileName('oyudent_scan'),
  );
  final result = await Process.run('rustc', [
    '--crate-name',
    'oyudent_scan',
    '--edition=2021',
    '--crate-type=cdylib',
    '--target',
    '$cpu-$target',
    '-C',
    'opt-level=3',
    '-C',
    'panic=abort',
    'lib.rs',
    '-o',
    file.toFilePath(),
  ], workingDirectory: src.path);
  if (result.exitCode != 0) {
    throw StateError(
      'Building the Rust viewer for $cpu-$target failed. \n${result.stderr}',
    );
  }
  output.assets.code.add(
    CodeAsset(
      package: input.packageName,
      name: 'scan/native.dart',
      linkMode: DynamicLoadingBundled(),
      file: file,
    ),
  );
});
