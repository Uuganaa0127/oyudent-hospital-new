import Cocoa
import FlutterMacOS
import XCTest
@testable import oyudent_clinic

class RunnerTests: XCTestCase {
  private let base = "http://127.0.0.1:48776/index.html"

  func testCameraLaunchNeverFallsBackToAnExample() throws {
    let params: [String: Any] = ["url": base, "files": [], "tracking": true]
    let camera = try XCTUnwrap(JawStudioRequest(params))
    XCTAssertEqual(camera.entry.fragment, "camera")
    XCTAssertTrue(camera.tracking)
    XCTAssertTrue(camera.files.isEmpty)
    XCTAssertNil(JawStudioRequest(["url": base, "files": []] as [String: Any]))
    XCTAssertNil(JawStudioRequest(["url": base, "tracking": true] as [String: Any]))
  }

  func testLinkedStudiesAlwaysUseTheImportGate() throws {
    let files: [[String: Any]] = [["kind": "cbct", "ext": "dcm"]]
    for tracking in [false, true] {
      let args: [String: Any] = ["url": base, "files": files, "tracking": tracking]
      let request = try XCTUnwrap(JawStudioRequest(args))
      XCTAssertEqual(request.entry.absoluteString, base + "#case")
      XCTAssertEqual(request.tracking, tracking)
      XCTAssertEqual(request.files.count, 1)
    }
  }

  func testOnlyTheLocalStudioCanLaunch() throws {
    let standalone = try XCTUnwrap(JawStudioRequest(base))
    XCTAssertNil(standalone.entry.fragment)
    XCTAssertFalse(standalone.tracking)
    for url in ["https://example.test/index.html", "http://127.0.0.1/index.html",
                "http://user@127.0.0.1:48776/index.html", base + "?id=1", base + "#camera"] {
      XCTAssertNil(JawStudioRequest(url))
    }
  }

}
