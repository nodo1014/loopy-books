import UIKit
import ObjectiveC.runtime

@MainActor
final class HardwareKeyListener {
  static let shared = HardwareKeyListener()

  fileprivate static weak var trackedFirstResponder: AnyObject?
  private var handler: ((String, Bool) -> Void)?
  private static var isSwizzled = false

  private init() {}

  func start(handler: @escaping (String, Bool) -> Void) {
    self.handler = handler
    Self.installSwizzleIfNeeded()
  }

  func stop() {
    self.handler = nil
  }

  private static func installSwizzleIfNeeded() {
    guard !isSwizzled else { return }
    isSwizzled = true

    let originalSelector = #selector(UIApplication.sendEvent(_:))
    let swizzledSelector = #selector(UIApplication.speater_sendEvent(_:))

    guard
      let originalMethod = class_getInstanceMethod(UIApplication.self, originalSelector),
      let swizzledMethod = class_getInstanceMethod(UIApplication.self, swizzledSelector)
    else {
      return
    }
    method_exchangeImplementations(originalMethod, swizzledMethod)
  }

  private func isTextInputActive() -> Bool {
    Self.trackedFirstResponder = nil
    UIApplication.shared.sendAction(
      #selector(UIResponder.speater_captureFirstResponder(_:)),
      to: nil,
      from: nil,
      for: nil
    )
    defer { Self.trackedFirstResponder = nil }
    guard let responder = Self.trackedFirstResponder else { return false }
    return responder is UITextInput || responder is UITextField || responder is UITextView
  }

  private static func mapKeyCode(_ keyCode: UIKeyboardHIDUsage) -> String? {
    switch keyCode {
    case .keyboardA:
      return "a"
    case .keyboardD:
      return "d"
    case .keyboardS:
      return "s"
    case .keyboardSpacebar:
      return "space"
    case .keyboardLeftArrow:
      return "left"
    case .keyboardRightArrow:
      return "right"
    case .keyboardEscape:
      return "escape"
    default:
      return nil
    }
  }

  fileprivate func handleEventIfNeeded(_ event: UIEvent) -> Bool {
    guard let handler, event.type == .presses, let pressesEvent = event as? UIPressesEvent else {
      return false
    }
    if isTextInputActive() {
      return false
    }

    var handled = false
    for press in pressesEvent.allPresses {
      guard press.phase == .began, let key = press.key else { continue }
      let modifiers = key.modifierFlags.intersection([.command, .control, .alternate])
      if !modifiers.isEmpty { continue }
      if let mapped = Self.mapKeyCode(key.keyCode) {
        handler(mapped, false)
        handled = true
      }
    }
    return handled
  }
}

extension UIResponder {
  @objc fileprivate func speater_captureFirstResponder(_ sender: Any?) {
    HardwareKeyListener.trackedFirstResponder = self
  }
}

extension UIApplication {
  @objc fileprivate func speater_sendEvent(_ event: UIEvent) {
    if HardwareKeyListener.shared.handleEventIfNeeded(event) {
      return
    }
    self.speater_sendEvent(event)
  }
}
