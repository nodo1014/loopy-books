package expo.modules.speatervad

import android.app.Activity
import android.view.KeyEvent
import android.view.Window
import android.widget.EditText
import java.lang.ref.WeakReference

internal object HardwareKeyListener {
  private var activityRef: WeakReference<Activity>? = null
  private var originalCallback: Window.Callback? = null
  private var handler: ((String, Boolean) -> Unit)? = null

  private class KeyProxyCallback(
    private val activity: Activity,
    private val delegate: Window.Callback,
    private val onKey: (String, Boolean) -> Unit
  ) : Window.Callback by delegate {
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
      if (
        event.action == KeyEvent.ACTION_DOWN &&
        !event.isCtrlPressed &&
        !event.isAltPressed &&
        !event.isMetaPressed
      ) {
        val focused = activity.currentFocus
        if (focused !is EditText) {
          val mapped = mapKeyCode(event.keyCode)
          if (mapped != null) {
            onKey(mapped, event.repeatCount > 0)
            return true
          }
        }
      }
      return delegate.dispatchKeyEvent(event)
    }
  }

  private fun mapKeyCode(keyCode: Int): String? {
    return when (keyCode) {
      KeyEvent.KEYCODE_A -> "a"
      KeyEvent.KEYCODE_D -> "d"
      KeyEvent.KEYCODE_S -> "s"
      KeyEvent.KEYCODE_SPACE -> "space"
      KeyEvent.KEYCODE_DPAD_LEFT -> "left"
      KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
      KeyEvent.KEYCODE_ESCAPE -> "escape"
      else -> null
    }
  }

  fun start(activity: Activity?, onKey: (String, Boolean) -> Unit) {
    handler = onKey
    attach(activity)
  }

  fun attach(activity: Activity?) {
    val activeHandler = handler ?: return
    if (activity == null) return

    val prevActivity = activityRef?.get()
    if (prevActivity === activity && activity.window?.callback is KeyProxyCallback) {
      return
    }
    detach()

    val window = activity.window ?: return
    val currentCallback = window.callback ?: return
    if (currentCallback is KeyProxyCallback) return

    activityRef = WeakReference(activity)
    originalCallback = currentCallback
    window.callback = KeyProxyCallback(activity, currentCallback, activeHandler)
  }

  fun stop() {
    handler = null
    detach()
  }

  fun detach() {
    val activity = activityRef?.get()
    val orig = originalCallback
    if (activity != null && orig != null && activity.window?.callback is KeyProxyCallback) {
      activity.window?.callback = orig
    }
    activityRef = null
    originalCallback = null
  }
}
