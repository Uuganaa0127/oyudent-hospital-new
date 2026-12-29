import Cocoa
import FlutterMacOS

class MainFlutterWindow: NSWindow {
  override func awakeFromNib() {
    let flutterViewController = FlutterViewController()
    let windowFrame = self.frame
    self.contentViewController = flutterViewController
    self.setFrame(windowFrame, display: true)

    RegisterGeneratedPlugins(registry: flutterViewController)
    let studio = flutterViewController.registrar(forPlugin: "JawStudio")
    studio.register(JawStudioFactory(messenger: studio.messenger), withId: "oyudent/jaw-studio")

    super.awakeFromNib()
  }
}
