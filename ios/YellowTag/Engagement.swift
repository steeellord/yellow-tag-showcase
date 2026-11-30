import SwiftUI
import UIKit
import UserNotifications

// MARK: - Push registration
//
// Registers this phone with Apple Push and sends the token to the
// server (/api/devices). With the free Apple account the registration
// simply fails quietly; once the app is signed with a paid Developer
// account (push capability on), the same code starts delivering
// server pushes for messages, requests, approvals and more.

final class PushAppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        UserDefaults.standard.set(token, forKey: "yt.pushToken")
        Task { try? await YellowTagAPI.shared.registerDevice(token: token) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // Expected on free (Personal Team) builds — no push capability.
    }
}

enum PushRegistration {
    @MainActor
    static func register() {
        UIApplication.shared.registerForRemoteNotifications()
    }

    static func unregister() async {
        guard let token = UserDefaults.standard.string(forKey: "yt.pushToken") else { return }
        try? await YellowTagAPI.shared.unregisterDevice(token: token)
        UserDefaults.standard.removeObject(forKey: "yt.pushToken")
    }
}

// MARK: - Daily nudges
//
// One or two friendly, campus-flavoured notifications a day, scheduled
// on the phone (no server needed, so they work today). The plan covers
// the next 10 days and is rebuilt every time the app opens, so the
// copy stays fresh and seasonal: FAT season, winter break, weekends,
// fests, festivals. Never more than two a day, never at night.

enum DailyNudges {
    private static let prefix = "yt.nudge."

    struct Nudge { let title: String; let body: String }

    /// Rebuild the next 10 days of nudges.
    static func schedule(firstName: String?) async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { return }
        guard UserDefaults.standard.object(forKey: NotificationManager.enabledKey) as? Bool ?? true else { return }

        let pending = await center.pendingNotificationRequests()
        center.removePendingNotificationRequests(withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix(prefix) })

        let name = (firstName?.isEmpty == false) ? firstName! : "there"
        let calendar = Calendar.current
        var rng = SeededRandom(seed: UInt64(calendar.ordinality(of: .day, in: .era, for: Date()) ?? 1))

        for dayOffset in 0..<10 {
            guard let day = calendar.date(byAdding: .day, value: dayOffset, to: calendar.startOfDay(for: Date())) else { continue }
            for (slot, hour) in slots(for: day).enumerated() {
                let minute = [5, 12, 20, 35, 40][Int(rng.next() % 5)]
                guard let fire = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day), fire > Date().addingTimeInterval(600) else { continue }
                let options = nudges(for: day, hour: hour, name: name)
                guard !options.isEmpty else { continue }
                let nudge = options[Int(rng.next() % UInt64(options.count))]
                let content = UNMutableNotificationContent()
                content.title = nudge.title
                content.body = nudge.body
                content.sound = .default
                content.userInfo = ["tab": "explore"]
                content.threadIdentifier = "nudges"
                let parts = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
                let request = UNNotificationRequest(
                    identifier: "\(prefix)\(dayOffset).\(slot)",
                    content: content,
                    trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                )
                try? await center.add(request)
            }
        }
    }

    #if DEBUG
    /// Video: today's real nudge copy, delivered in a few seconds.
    static func demoNudge(in seconds: TimeInterval, firstName: String) async {
        let options = nudges(for: Date(), hour: 17, name: firstName)
        let nudge = options.first(where: { $0.title.contains("doom-scrolling") }) ?? options.first
            ?? Nudge(title: "Weekend plan: ✅ Ride: ❌", body: "Fix the second one in 3 taps.")
        let content = UNMutableNotificationContent()
        content.title = nudge.title
        content.body = nudge.body
        content.sound = .default
        content.userInfo = ["tab": "explore"]
        content.threadIdentifier = "nudges"
        try? await UNUserNotificationCenter.current().add(UNNotificationRequest(
            identifier: "\(prefix)demo", content: content,
            trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
    }
    #endif

    /// Weekdays: one evening nudge. Fri/Sat/Sun and holidays: two.
    private static func slots(for day: Date) -> [Int] {
        let weekday = Calendar.current.component(.weekday, from: day) // 1 = Sun
        if season(of: day) == .winterBreak || weekday == 6 || weekday == 7 || weekday == 1 { return [11, 18] }
        return [17]
    }

    enum Season { case fat, winterBreak, pongal, normal }

    static func season(of day: Date) -> Season {
        let c = Calendar.current.dateComponents([.month, .day], from: day)
        switch (c.month ?? 0, c.day ?? 0) {
        case (11, 10...30): return .fat
        case (12, _): return .winterBreak
        case (1, 1...3): return .winterBreak
        case (1, 10...17): return .pongal
        default: return .normal
        }
    }

    private static func nudges(for day: Date, hour: Int, name: String) -> [Nudge] {
        let weekday = Calendar.current.component(.weekday, from: day)
        var list: [Nudge] = []
        switch season(of: day) {
        case .fat:
            list += [
                Nudge(title: "FAT ka syllabus: infinite. Time: 0.", body: "\(name), at least the ride home is sorted. Book it before your brain shuts down."),
                Nudge(title: "Last paper = freedom 🕊️", body: "Mentally you've left campus already. Physically? Katpadi is ₹40 away."),
                Nudge(title: "Studying or doom-scrolling? 👀", body: "Either way, plan the ride home now. Future you will be too tired to."),
                Nudge(title: "Grade: pending. Ride: confirmed.", body: "Control what you can control, \(name). Grab a seat home."),
                Nudge(title: "Exam hall → Railway station speedrun", body: "Someone's leaving right after the last paper. Be in that car."),
            ]
        case .winterBreak:
            list += [
                Nudge(title: "Mummy ne poocha: kab aa rahe ho? 🏠", body: "\(name), have an answer ready. Rides home are filling up."),
                Nudge(title: "Chennai airport at 5 AM? Alone? Never.", body: "Split the cab, split the yawns. Find your airport squad."),
                Nudge(title: "Holidays loading… 98% ❄️", body: "The last 2% is booking a ride. You know what to do."),
                Nudge(title: "Back to campus? Already? 😮‍💨", body: "Same. Post your return ride early — the last week is chaos."),
            ]
        case .pongal:
            list += [
                Nudge(title: "Pongal at home > Pongal in the mess 🌾", body: "Not even close, \(name). Rides home are leaving — split and go."),
            ]
        case .normal:
            break
        }
        if weekday == 6 {
            list += [
                Nudge(title: "It's Friday and your attendance is still 74.9%", body: "Can't fix that. Can fix your weekend. Chennai rides are up."),
                Nudge(title: "Pondy this weekend? 🌊", body: "\(name), your group chat is all talk. Here's a ride that's actually going."),
                Nudge(title: "Weekend plan: ✅ Ride: ❌", body: "Fix the second one in 3 taps."),
            ]
        }
        if weekday == 7 || weekday == 1 {
            list += [
                Nudge(title: "Mess menu ne phir dhoka diya? 🍛", body: "\(name), town has biryani. Autos have empty seats. Do the maths."),
                Nudge(title: "Sunday reset: leave campus for 3 hours", body: "Fort, Katpadi, anywhere that isn't your room. Rides leave all day."),
                Nudge(title: "Laundry can wait. Biryani can't.", body: "Split an auto to town — ₹40 each, zero regrets."),
            ]
        }
        if hour >= 17 {
            list += [
                Nudge(title: "\(name), aaj dinner mein kya hai? 🍜", body: "If the answer is 'mess', we have bad news and a better idea. Split an auto to town."),
                Nudge(title: "The auto bhaiya said ₹300", body: "Four of you, ₹75 each. The maths is mathing. Find a ride."),
                Nudge(title: "Tomorrow-you will thank tonight-you", body: "Post tomorrow's ride now. Early riders pay the least."),
                Nudge(title: "Hostel in-time is a suggestion, right? 👀", body: "It's not. Leave early, come back on time — rides going out now."),
            ]
        } else {
            list += [
                Nudge(title: "8 AM class? Respect. 🫡", body: "Plan your evening escape now while you're still awake."),
                Nudge(title: "Katpadi train in 2 hours? 🚆", body: "\(name), someone near Main Gate is leaving soon. Don't pay solo."),
                Nudge(title: "Why pay ₹200 alone…", body: "…when 4 people pay ₹50? Rides from VIT are live."),
            ]
        }
        list += [
            Nudge(title: "Your crush left you on seen 💔", body: "This ride won't. Seats near Main Gate are waiting for you, \(name)."),
            Nudge(title: "Kal Ho Na Ho. Ride aaj hai. 🎬", body: "Don't wait for tomorrow — someone's leaving campus right now."),
            Nudge(title: "Emotional support auto has arrived 🛺", body: "Bad day? Get off campus for an hour. ₹40, split four ways."),
            Nudge(title: "Tum paas aaye… fare kam ho gaya 🎶", body: "Every new rider makes the ride cheaper. Join one, \(name)."),
            Nudge(title: "Bank balance: 📉 Mood: 📉", body: "Splitting the fare fixes at least one of those."),
            Nudge(title: "Your wallet called. It's tired. 💸", body: "Split your next ride and give it a break, \(name)."),
            Nudge(title: "Main character energy 🚕", body: "Host a ride today. Pick the music, split the fare, become legendary."),
            Nudge(title: "Plot twist: you don't need a cab alone", body: "New rides near VIT just went live."),
        ]
        return list
    }
}

/// Small deterministic RNG so a day's picks stay stable across rebuilds.
struct SeededRandom {
    private var state: UInt64
    init(seed: UInt64) { state = seed &* 0x9E3779B97F4A7C15 | 1 }
    mutating func next() -> UInt64 {
        state ^= state << 13
        state ^= state >> 7
        state ^= state << 17
        return state
    }
}

// MARK: - Shake hint
//
// If someone sits on a screen without touching it for a while (stuck,
// lost, or unsure), a gentle banner shows them that shaking the phone
// opens the Safety Center. At most once a day.

@MainActor
@Observable
final class IdleWatcher {
    static let shared = IdleWatcher()
    var showShakeHint = false
    private var timer: Timer?
    private let idleSeconds: TimeInterval = 25
    private let lastShownKey = "yt.shakeHintShown"

    func touched() {
        if showShakeHint { withAnimation(DS.spring) { showShakeHint = false } }
        timer?.invalidate()
        timer = Timer.scheduledTimer(withTimeInterval: idleSeconds, repeats: false) { _ in
            Task { @MainActor in IdleWatcher.shared.fire() }
        }
    }

    private func fire() {
        let last = UserDefaults.standard.object(forKey: lastShownKey) as? Date ?? .distantPast
        guard Date().timeIntervalSince(last) > 86_400 else { return }
        UserDefaults.standard.set(Date(), forKey: lastShownKey)
        Haptics.play(.soft)
        withAnimation(DS.bouncy) { showShakeHint = true }
        Task {
            try? await Task.sleep(for: .seconds(7))
            withAnimation(DS.spring) { showShakeHint = false }
        }
    }

    func stop() { timer?.invalidate() }
}

/// Watches touches anywhere in the window without interfering with them.
struct TouchWatcher: UIViewRepresentable {
    func makeUIView(context: Context) -> UIView {
        let view = UIView()
        view.isUserInteractionEnabled = false
        DispatchQueue.main.async {
            guard let window = view.window, !(window.gestureRecognizers ?? []).contains(where: { $0.name == "yt.idle" }) else { return }
            let recognizer = AnyTouchRecognizer { IdleWatcher.shared.touched() }
            recognizer.name = "yt.idle"
            recognizer.cancelsTouchesInView = false
            recognizer.delaysTouchesBegan = false
            window.addGestureRecognizer(recognizer)
        }
        return view
    }
    func updateUIView(_ uiView: UIView, context: Context) {}
}

final class AnyTouchRecognizer: UIGestureRecognizer, UIGestureRecognizerDelegate {
    private let onTouch: () -> Void
    init(onTouch: @escaping () -> Void) {
        self.onTouch = onTouch
        super.init(target: nil, action: nil)
        delegate = self
    }
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        onTouch()
        state = .failed
    }
    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
}

struct ShakeHintBanner: View {
    @State private var wiggle = false

    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: "iphone.gen3.radiowaves.left.and.right")
                .font(.system(size: 22, weight: .semibold))
                .foregroundStyle(Color.onBrand)
                .frame(width: 42, height: 42)
                .background(Color.brandFill, in: .circle)
                .rotationEffect(.degrees(wiggle ? 14 : -14))
                .animation(.easeInOut(duration: 0.12).repeatCount(9, autoreverses: true), value: wiggle)
            VStack(alignment: .leading, spacing: 2) {
                Text("Stuck or need help?").font(.subheadline.weight(.semibold))
                Text("Shake your phone to open the Safety Center.").font(.caption).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .glassEffect(.regular, in: .rect(cornerRadius: 24, style: .continuous))
        .padding(.horizontal, 16)
        .onAppear {
            wiggle = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { wiggle = false }
        }
    }
}
