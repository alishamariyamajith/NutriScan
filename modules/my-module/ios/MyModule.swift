import ExpoModulesCore
import MLKitVision
import MLKitBarcodeScanning
public class MyModule: Module {
// Each module class must implement the definition function. The definition consists of components
// that describes the module's functionality and behavior.
// See https://docs.expo.dev/modules/module-api for more details about available components.
public func definition() -> ModuleDefinition {
// Sets the name of the module that JavaScript code will use to refer to the module. Takes a string as an argument.
// Can be inferred from module's class name, but it's recommended to set it explicitly for clarity.
// The module will be accessible from requireNativeModule('MyModule') in JavaScript.
Name("MyModule")
// Defines constant property on the module.
Constant("PI") {
Double.pi
}
// Defines event names that the module can send to JavaScript.
Events("onChange")
// Defines a JavaScript synchronous function that runs the native code on the JavaScript thread.
Function("hello") {
return "Hello world! 👋"
}
// Defines a JavaScript function that always returns a Promise and whose native code
// is by default dispatched on the different thread than the JavaScript runtime runs on.
AsyncFunction("setValueAsync") { (value: String) in
// Send an event to JavaScript.
self.sendEvent("onChange", [
"value": value
])
}
AsyncFunction("scanBarcode") { (imageUri: String, promise: Promise) in
guard let url = URL(string: imageUri), let imageData = try? Data(contentsOf: url), let uiImage = UIImage(data: imageData) else {
promise.reject("IMAGE_LOAD_FAILED", "Failed to load image from URI")
return
}
let options = BarcodeScannerOptions(formats: .all)
let barcodeScanner = BarcodeScanner.barcodeScanner(options: options)
let visionImage = VisionImage(image: uiImage)
visionImage.orientation = uiImage.imageOrientation
barcodeScanner.process(visionImage) { barcodes, error in
guard error == nil, let barcodes = barcodes, !barcodes.isEmpty else {
promise.reject("SCAN_FAILED", error?.localizedDescription ?? "No barcodes found")
return
}
// For simplicity, resolve with the first barcode's raw value
if let firstBarcode = barcodes.first {
let rawValue = firstBarcode.rawValue ?? "Unknown"
self.sendEvent("onChange", ["value": rawValue])
promise.resolve("SCAN_COMPLETED")
} else {
promise.reject("NO_BARCODE", "No barcode detected")
}
}
}
// Enables the module to be used as a native view. Definition components that are accepted as part of the
// view definition: Prop, Events.
View(MyModuleView.self) {
// Defines a setter for the url prop.
Prop("url") { (view: MyModuleView, url: URL) in
if view.webView.url != url {
view.webView.load(URLRequest(url: url))
}
}
Events("onLoad")
}
}
}