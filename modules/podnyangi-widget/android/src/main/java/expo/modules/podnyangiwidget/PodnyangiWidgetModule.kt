package expo.modules.podnyangiwidget

import android.content.Context
import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PodnyangiWidgetModule : Module() {
  private val PREFS_NAME = "podnyangi_widget_prefs"
  private val KEY_WIDGET_DATA = "latest_resume_data"
  private val ACTION_UPDATE_WIDGET = "com.htmsejong.podnyangi.WIDGET_UPDATE"

  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  override fun definition() = ModuleDefinition {
    Name("PodnyangiWidgetModule")

    Function("updateWidgetData") { dataJson: String ->
      val ctx = context
      if (ctx != null) {
        val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        prefs.edit().putString(KEY_WIDGET_DATA, dataJson).apply()

        // Notify any active AppWidgets
        val intent = Intent(ACTION_UPDATE_WIDGET).apply {
          `package` = ctx.packageName
        }
        ctx.sendBroadcast(intent)
      }
    }

    Function("getWidgetData") {
      val ctx = context ?: return@Function null
      val prefs = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      prefs.getString(KEY_WIDGET_DATA, null)
    }

    Function("reloadTimelines") {
      val ctx = context
      if (ctx != null) {
        val intent = Intent(ACTION_UPDATE_WIDGET).apply {
          `package` = ctx.packageName
        }
        ctx.sendBroadcast(intent)
      }
      null
    }
  }
}
