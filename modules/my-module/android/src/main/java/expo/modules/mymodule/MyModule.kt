package expo.modules.mymodule

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.Promise
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallClient
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate
import com.google.android.gms.common.moduleinstall.InstallStatusListener
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import android.util.Log
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.ConnectionResult

import java.net.URL
// Removed unused Context, ViewGroup, WebView, WebViewClient, AppContext, EventDispatcher, ExpoView imports as MyModuleView is removed from this file


class MyModule : Module() {

  private val context
    get() = requireNotNull(appContext.reactContext)

  private val options = GmsBarcodeScannerOptions.Builder()
    .setBarcodeFormats(
      Barcode.FORMAT_ALL_FORMATS
    )
    .build()

  private var moduleInstallClient: ModuleInstallClient? = null
  private var scanner: GmsBarcodeScanner? = null

  // We need to hold onto the promise from scanBarcode to resolve/reject it later
  private var currentScanPromise: Promise? = null


  // This will be the actual listener instance we register/unregister
  private val moduleInstallStatusListener: InstallStatusListener = object : InstallStatusListener {
    override fun onInstallStatusUpdated(update: ModuleInstallStatusUpdate) {
      Log.i("progressis", "Module install status update via listener: ${update.installState}")
      val status: Int = update.installState
      when (status) {
        ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED -> {
          Log.i("progressis", "Modules are now installed. Starting scan.")
          moduleInstallClient?.unregisterListener(this@MyModule.moduleInstallStatusListener) // Unregister once installed
          currentScanPromise?.let {
            startScan(it) // Start the scan using the stored promise
            currentScanPromise = null // Clear the promise
          }
        }
        ModuleInstallStatusUpdate.InstallState.STATE_FAILED -> {
          val errorCode: Int = update.errorCode
          Log.e("failure5", "Module installation failed during update: $errorCode")
          moduleInstallClient?.unregisterListener(this@MyModule.moduleInstallStatusListener) // Unregister on failure
          currentScanPromise?.reject("INSTALLATION_FAILED_UPDATE", "Module installation failed during update (code: $errorCode)", null)
          currentScanPromise = null // Clear the promise
        }
        // You can add more states if you want to report progress to JS, e.g., STATE_DOWNLOADING
        ModuleInstallStatusUpdate.InstallState.STATE_DOWNLOADING -> {
          val progress: ModuleInstallStatusUpdate.ProgressInfo? = update.progressInfo
          if (progress != null) {
            Log.i("progressis", "Downloading: ${progress.bytesDownloaded} / ${progress.totalBytesToDownload}")
          }
          sendEvent("onInstallProgress", mapOf("status" to "downloading", "bytesDownloaded" to progress?.bytesDownloaded, "totalBytes" to progress?.totalBytesToDownload))
        }
        else -> {
          Log.i("progressis", "Module install status: $status")
          sendEvent("onInstallProgress", mapOf("status" to status))
        }
      }
    }
  }


  // Modified to take a Promise for error/success reporting
  private fun installModule(promise: Promise) {
    val moduleInstallRequest =
      scanner?.let {
        ModuleInstallRequest.newBuilder()
          .addApi(it)
          .setListener(this.moduleInstallStatusListener) // Set listener here for progress updates
          .build()
      }

    moduleInstallRequest?.let { request ->
      moduleInstallClient
        ?.installModules(request)
        ?.addOnSuccessListener { result ->
          // Listener for the *initial* request. Result tells us if installation is already done or started.
          if (result.areModulesAlreadyInstalled()) {
            Log.i("progressis", "Modules were already installed. Proceeding to scan.")
            startScan(promise)
          } else {
            Log.i("progressis", "Module installation initiated. Listener will handle updates.")
            // Set the currentScanPromise to be resolved/rejected by the status listener later
            currentScanPromise = promise
            // Do not resolve here; keep promise pending
            // Optionally send an event for JS to know installation started
            sendEvent("onInstallProgress", mapOf("status" to "initiated"))
          }
        }
        ?.addOnFailureListener { e ->
          Log.e("failure5", "Module installation request failed: ${e.message}", e)
          promise.reject("INSTALLATION_REQUEST_FAILED", e.message ?: "Unknown error during module installation request", null)
          currentScanPromise = null // Clear the promise on immediate failure
        }
        ?.addOnCanceledListener {
          promise.reject("INSTALLATION_CANCELED", "Module installation request was canceled", null)
          currentScanPromise = null // Clear the promise on cancellation
        }
    } ?: promise.reject("MODULE_INSTALL_REQUEST_FAILED", "Failed to build ModuleInstallRequest.", null)
  }


  // Modified to take a Promise for error/success reporting
  private fun startScan(promise: Promise) {
    scanner?.startScan()
      ?.addOnSuccessListener { barcode ->
        val rawValue: String? = barcode.rawValue
        Log.i("MyModule", "Barcode scanned: ${rawValue ?: "null"} ")
        sendEvent("onChange", mapOf(
          "value" to rawValue.toString()
        ))
        promise.resolve("SCAN_COMPLETED") // Resolve the promise once the scan is successfully processed
      }
      ?.addOnCanceledListener {
        Log.w("failure6", "Barcode scan canceled")
        promise.reject("SCAN_CANCELED", "Barcode scan was canceled by the user.", null)
      }
      ?.addOnFailureListener { e ->
        Log.e("failure", "Barcode scan failed: ${e.message}", e)
        promise.reject("SCAN_FAILED", e.message ?: "Unknown error during barcode scan.", null)
      } ?: promise.reject("SCANNER_NOT_INITIALIZED", "Barcode scanner was not initialized.", null)
  }

  override fun definition() = ModuleDefinition {
    Name("MyModule")
    Constant("PI") {
      Math.PI
    }
    Events("onChange", "onInstallProgress") // Add onInstallProgress for installation updates

    Function("hello") {
      "Hello world! 👋"
    }

    AsyncFunction("setValueAsync") { value: String ->
      sendEvent("onChange", mapOf(
        "value" to value
      ))
    }

    // This block assumes MyModuleView is defined in its own MyModuleView.kt file
    View(MyModuleView::class) {
      Prop("url") { view: MyModuleView, url: URL ->
        view.webView.loadUrl(url.toString())
      }
      Events("onLoad")
    }

    AsyncFunction("scanBarcode") { promise: Promise ->
      try {
        Log.i("MyModule", "scanBarcode function entered in JS.")

        // Check if Google Play Services are available
        val playServicesStatus = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        if (playServicesStatus != ConnectionResult.SUCCESS) {
          val errorMessage = GoogleApiAvailability.getInstance().getErrorString(playServicesStatus)
          Log.e("MyModule", "Google Play Services not available: $errorMessage (code: $playServicesStatus)")
          promise.reject("PLAY_SERVICES_UNAVAILABLE", "Google Play Services not available: $errorMessage (code: $playServicesStatus)", null)
          return@AsyncFunction
        }

        if (moduleInstallClient == null) {
          moduleInstallClient = ModuleInstall.getClient(context)
        }
        if (scanner == null) {
          scanner = GmsBarcodeScanning.getClient(context, options)
        }

        moduleInstallClient!!
          .areModulesAvailable(scanner!!)
          .addOnSuccessListener { availability ->
            if (availability.areModulesAvailable()) {
              Log.i("MyModule", "Modules are available. Starting scan.")
              startScan(promise)
            } else {
              Log.i("MyModule", "Modules not available. Attempting to install.")
              installModule(promise) // This will now correctly set a listener and wait, keeping promise pending
            }
          }
          .addOnFailureListener { e ->
            Log.e("MyModule", "Module availability check failed: ${e.message}", e)
            promise.reject("AVAILABILITY_CHECK_FAILED", e.message ?: "Unknown error during module availability check", null)
          }
          .addOnCanceledListener {
            Log.w("MyModule", "Module availability check canceled.")
            promise.reject("AVAILABILITY_CHECK_CANCELED", "Module availability check was canceled.", null)
          }
      } catch (e: Throwable) {
        Log.e("MyModule", "Unexpected error in scanBarcode: ${e.message}", e)
        promise.reject("UNEXPECTED_ERROR", e.message ?: "An unexpected error occurred in scanBarcode function.", null)
      }
    }

  } // Closing brace for ModuleDefinition block

} // Closing brace for MyModule class


// IMPORTANT: MyModuleView class definition should be in its own MyModuleView.kt file
// and NOT in this MyModule.kt file to avoid redeclaration errors.
// If you are missing MyModuleView.kt, you might need to create it with this content:
//
// package expo.modules.mymodule
//
// import android.content.Context
// import android.view.ViewGroup
// import android.webkit.WebView
// import android.webkit.WebViewClient
// import expo.modules.kotlin.AppContext
// import expo.modules.kotlin.viewevent.EventDispatcher
// import expo.modules.kotlin.views.ExpoView
// import android.view.ViewGroup.LayoutParams
//
// open class MyModuleView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
//   internal val webView = WebView(context).also {
//     addView(
//       it,
//       LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT)
//     )
//     it.webViewClient = object : WebViewClient() {
//       override fun onPageFinished(view: WebView?, url: String?) {
//         onLoad.emit()
//       }
//     }
//   }
//
//   internal val onLoad by EventDispatcher()
// }