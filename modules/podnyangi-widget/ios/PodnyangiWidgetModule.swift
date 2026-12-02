import ExpoModulesCore
import Foundation
import WidgetKit

public class PodnyangiWidgetModule: Module {
  private let appGroupId = "group.com.htmsejong.podnyangi"
  private let widgetDataKey = "latest_resume_data"

  public func definition() -> ModuleDefinition {
    Name("PodnyangiWidgetModule")

    Function("updateWidgetData") { (dataJson: String) in
      guard let sharedDefaults = UserDefaults(suiteName: self.appGroupId) else {
        // Fallback to standard UserDefaults if App Group is not configured
        UserDefaults.standard.set(dataJson, forKey: self.widgetDataKey)
        if #available(iOS 14.0, *) {
          WidgetCenter.shared.reloadAllTimelines()
        }
        return
      }

      sharedDefaults.set(dataJson, forKey: self.widgetDataKey)
      sharedDefaults.synchronize()

      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
    }

    Function("getWidgetData") { () -> String? in
      if let sharedDefaults = UserDefaults(suiteName: self.appGroupId),
         let val = sharedDefaults.string(forKey: self.widgetDataKey) {
        return val
      }
      return UserDefaults.standard.string(forKey: self.widgetDataKey)
    }

    Function("reloadTimelines") {
      if #available(iOS 14.0, *) {
        WidgetCenter.shared.reloadAllTimelines()
      }
    }
  }
}
