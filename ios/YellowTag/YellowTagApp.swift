import SwiftUI
import BackgroundTasks

@main
struct YellowTagApp: App {
    @UIApplicationDelegateAdaptor(PushAppDelegate.self) private var pushDelegate
    @State private var store = AppStore.shared
    @AppStorage(AppearancePref.key) private var appearance = AppearancePref.system.rawValue

    init() {
        _ = DemoFlags.videoLaunch   // read the one-shot video flag before anything can arm it
        NotificationManager.shared.install()
        BackgroundRefresh.register()
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(store)
                .preferredColorScheme(AppearancePref(rawValue: appearance)?.colorScheme)
                .task {
                    Haptics.prepare()
                    Sound.prepare()
                    #if DEBUG
                    if DemoFlags.arming {
                        _ = await NotificationManager.requestPermission()
                        DemoFlags.arm()
                        let seconds = Double(UserDefaults.standard.string(forKey: "YTNudgeDelay") ?? "") ?? 14
                        await DailyNudges.demoNudge(in: seconds, firstName: "Aarav")
                    }
                    if store.demoMode { _ = await NotificationManager.requestPermission() }
                    #endif
                    await store.loadAuth()
                    if store.isSignedIn {
                        await store.refreshAfterAuth()
                        if !store.demoMode { await store.enableNotifications() }
                    } else {
                        await store.loadRides()
                    }
                }
                .onOpenURL { url in
                    // Safety net for the Google sign-in callback.
                    Task { await store.auth.handleCallbackURL(url) }
                }
        }
    }
}

/// System / Light / Dark, chosen in Profile.
enum AppearancePref: String, CaseIterable, Identifiable {
    case system, light, dark
    static let key = "yt.appearance"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .system: return "System"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }
    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

/// Background app refresh: iOS wakes the app now and then while it
/// is closed; we check for new messages and requests and post local
/// notifications for anything new.
enum BackgroundRefresh {
    static let identifier = "com.abhishek.drovanova.refresh"

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            guard let task = task as? BGAppRefreshTask else { return }
            schedule()
            let work = Task { @MainActor in
                await AppStore.shared.backgroundRefresh()
                task.setTaskCompleted(success: true)
            }
            task.expirationHandler = { work.cancel() }
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try? BGTaskScheduler.shared.submit(request)
    }
}
