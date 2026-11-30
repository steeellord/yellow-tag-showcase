import SwiftUI
import UIKit
import CoreHaptics
import AudioToolbox
import UserNotifications

// MARK: - Preferences

enum FeedbackPrefs {
    static let hapticsKey = "yt.haptics"
    static let soundsKey = "yt.sounds"

    static var hapticsOn: Bool {
        UserDefaults.standard.object(forKey: hapticsKey) as? Bool ?? true
    }
    static var soundsOn: Bool {
        UserDefaults.standard.object(forKey: soundsKey) as? Bool ?? true
    }
}

// MARK: - Haptics
//
// One CHHapticEngine for the whole app, created once and left with
// auto-shutdown on: it sleeps when idle (no battery cost) and wakes
// the instant a pattern plays. The old code called engine.start() on
// every single tap — a blocking call that made haptics land late and
// feel mushy. Patterns are tuned strong and crisp: high intensity,
// high sharpness, short — the "click" of a real control.

enum HapticKind {
    case tap        // standard button
    case soft       // secondary, rows
    case rigid      // primary CTA, detent snap, tab change
    case selection  // chips, pickers, segmented
    case heavy      // destructive confirm
    case success
    case warning
    case error
    case send       // message sent
    case receive    // message received
    case publish    // ride published — the big one
    case refresh    // pull-to-refresh trigger
}

@MainActor
enum Haptics {
    private static var engine: CHHapticEngine?
    private static let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics

    /// Build and start the engine once (called at launch).
    static func prepare() {
        guard supported, engine == nil else { return }
        do {
            let engine = try CHHapticEngine()
            engine.playsHapticsOnly = true
            engine.isAutoShutdownEnabled = true
            engine.resetHandler = {
                Task { @MainActor in try? Haptics.engine?.start() }
            }
            try engine.start()
            self.engine = engine
        } catch {
            engine = nil
        }
    }

    static func play(_ kind: HapticKind) {
        guard FeedbackPrefs.hapticsOn else { return }
        let events = pattern(for: kind)
        if let engine, play(events, on: engine) { return }
        fallback(kind)
    }

    // Convenience names used across the app.
    static func tap() { play(.tap) }
    static func selection() { play(.selection) }
    static func success() { play(.success) }
    static func error() { play(.error) }

    private static func play(_ events: [CHHapticEvent], on engine: CHHapticEngine) -> Bool {
        do {
            let player = try engine.makePlayer(with: CHHapticPattern(events: events, parameters: []))
            try player.start(atTime: CHHapticTimeImmediate)
            return true
        } catch {
            // Engine may have been stopped by the system; one restart.
            do {
                try engine.start()
                let player = try engine.makePlayer(with: CHHapticPattern(events: events, parameters: []))
                try player.start(atTime: CHHapticTimeImmediate)
                return true
            } catch {
                return false
            }
        }
    }

    private static func tick(_ intensity: Float, _ sharpness: Float, at time: TimeInterval = 0) -> CHHapticEvent {
        CHHapticEvent(
            eventType: .hapticTransient,
            parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
            ],
            relativeTime: time
        )
    }

    private static func buzz(_ intensity: Float, _ sharpness: Float, at time: TimeInterval, duration: TimeInterval) -> CHHapticEvent {
        CHHapticEvent(
            eventType: .hapticContinuous,
            parameters: [
                CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
                CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
            ],
            relativeTime: time,
            duration: duration
        )
    }

    /// Patterns are timed to land exactly on the notes of the matching
    /// sound, so touch and audio feel like one event.
    private static func pattern(for kind: HapticKind) -> [CHHapticEvent] {
        switch kind {
        case .tap: return [tick(0.75, 0.85)]
        case .soft: return [tick(0.5, 0.45)]
        case .rigid: return [tick(1.0, 1.0)]
        case .selection: return [tick(0.6, 1.0)]
        case .heavy: return [tick(1.0, 0.5), tick(0.45, 0.3, at: 0.06)]
        case .refresh: return [tick(0.85, 1.0)]
        case .success: return [tick(0.7, 0.9), tick(1.0, 1.0, at: 0.1), buzz(0.35, 0.2, at: 0.12, duration: 0.18)]
        case .warning: return [tick(0.9, 0.7), tick(0.75, 0.7, at: 0.13), tick(0.6, 0.7, at: 0.26)]
        case .error: return [tick(1.0, 0.35), tick(0.85, 0.25, at: 0.13)]
        case .send: return [buzz(0.25, 0.9, at: 0, duration: 0.09), tick(1.0, 0.9, at: 0.09)]
        case .receive: return [tick(0.55, 0.9), tick(0.75, 0.95, at: 0.075), tick(1.0, 1.0, at: 0.15)]
        case .publish:
            return [
                tick(0.5, 0.8),
                tick(0.65, 0.85, at: 0.09),
                tick(0.8, 0.9, at: 0.18),
                tick(1.0, 1.0, at: 0.27),
                buzz(0.55, 0.3, at: 0.3, duration: 0.25),
                tick(0.7, 0.9, at: 0.36),
            ]
        }
    }

    private static func fallback(_ kind: HapticKind) {
        switch kind {
        case .success, .publish: UINotificationFeedbackGenerator().notificationOccurred(.success)
        case .error: UINotificationFeedbackGenerator().notificationOccurred(.error)
        case .warning: UINotificationFeedbackGenerator().notificationOccurred(.warning)
        case .selection: UISelectionFeedbackGenerator().selectionChanged()
        case .soft: UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        case .heavy: UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
        default: UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
        }
    }
}

// MARK: - Sounds
//
// Short custom chimes bundled as WAVs and played as system sounds:
// they follow the ringer volume and the silent switch, never blast
// through the media speaker, and cost nothing to play.

enum SoundKind: String {
    case publish, sent, received, success, error, request, refresh
}

@MainActor
enum Sound {
    private static var ids: [SoundKind: SystemSoundID] = [:]

    static func prepare() {
        for kind in [SoundKind.publish, .sent, .received, .success, .error, .request, .refresh] {
            guard let url = Bundle.main.url(forResource: kind.rawValue, withExtension: "wav") else { continue }
            var id: SystemSoundID = 0
            if AudioServicesCreateSystemSoundID(url as CFURL, &id) == kAudioServicesNoError {
                ids[kind] = id
            }
        }
    }

    static func play(_ kind: SoundKind) {
        guard FeedbackPrefs.soundsOn, let id = ids[kind] else { return }
        AudioServicesPlaySystemSound(id)
    }
}

/// Haptic + sound together, for the moments that deserve both.
@MainActor
enum Feedback {
    static func published() { Haptics.play(.publish); Sound.play(.publish) }
    static func sent() { Haptics.play(.send); Sound.play(.sent) }
    static func received() { Haptics.play(.receive); Sound.play(.received) }
    static func success() { Haptics.play(.success); Sound.play(.success) }
    static func request() { Haptics.play(.warning); Sound.play(.request) }
    static func failed() { Haptics.play(.error); Sound.play(.error) }
}

// MARK: - Notifications
//
// Local notifications: ride reminders, new messages, new join
// requests and approvals. The delegate makes them show as banners
// even while the app is open.

final class NotificationManager: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationManager()

    static let enabledKey = "yt.notifications"

    func install() {
        UNUserNotificationCenter.current().delegate = self
    }

    static func requestPermission() async -> Bool {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        switch settings.authorizationStatus {
        case .authorized, .provisional, .ephemeral: return true
        case .denied: return false
        default:
            return (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
        }
    }

    private static var enabled: Bool {
        UserDefaults.standard.object(forKey: enabledKey) as? Bool ?? true
    }

    static func notify(id: String, title: String, body: String, sound: Bool = true, tab: String? = nil) {
        guard enabled else { return }
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = sound ? .default : nil
        content.interruptionLevel = .active
        if let tab { content.userInfo = ["tab": tab] }
        content.threadIdentifier = tab ?? "general"
        UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: id, content: content, trigger: nil)
        )
    }

    /// One reminder 30 minutes before departure (replaced if re-scheduled).
    static func scheduleRideReminder(ride: Ride) {
        guard enabled else { return }
        let fireDate = ride.departureTime.addingTimeInterval(-30 * 60)
        guard fireDate > Date() else { return }
        let content = UNMutableNotificationContent()
        content.title = "Your ride leaves in 30 minutes"
        content.body = "\(ride.origin) → \(ride.destination)"
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: fireDate.timeIntervalSinceNow, repeats: false)
        UNUserNotificationCenter.current().add(
            UNNotificationRequest(identifier: "yt.ride.\(ride.id)", content: content, trigger: trigger)
        )
    }

    static func scheduleReminders(for rides: [Ride]) {
        rides.forEach(scheduleRideReminder)
    }

    static func setBadge(_ count: Int) {
        UNUserNotificationCenter.current().setBadgeCount(count)
    }

    // Show banners while the app is in the foreground too.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    // Tapping a notification opens the right tab.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let tab = response.notification.request.content.userInfo["tab"] as? String
        await MainActor.run { AppStore.shared.requestedTab = tab ?? "explore" }
    }
}

// MARK: - Keyboard
//
// Why the keyboard "stayed on screen": resigning first responder
// hides it, but SwiftUI's @FocusState for that field was still true,
// so the next re-render handed focus straight back and the keyboard
// returned. `Keyboard.dismiss()` now does both: it resigns, and it
// broadcasts so every focused field clears its FocusState too
// (see `.dismissesKeyboardFocus(_:)`).

extension Notification.Name {
    static let ytDismissKeyboard = Notification.Name("yt.dismissKeyboard")
}

enum Keyboard {
    @MainActor
    static func dismiss() {
        NotificationCenter.default.post(name: .ytDismissKeyboard, object: nil)
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
}

extension View {
    /// Clears this FocusState whenever the app dismisses the keyboard.
    func dismissesKeyboardFocus(_ focus: FocusState<Bool>.Binding) -> some View {
        onReceive(NotificationCenter.default.publisher(for: .ytDismissKeyboard)) { _ in
            focus.wrappedValue = false
        }
    }

    func dismissesKeyboardFocus<Value: Hashable>(_ focus: FocusState<Value?>.Binding) -> some View {
        onReceive(NotificationCenter.default.publisher(for: .ytDismissKeyboard)) { _ in
            focus.wrappedValue = nil
        }
    }
}
