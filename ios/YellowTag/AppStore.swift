import Foundation
import SwiftUI
import UIKit
import Network
import UserNotifications

/// The one shared store: native Clerk auth + all live data from the
/// backend.
///
/// Speed: every list is cached on disk and shown the instant the app
/// opens, then refreshed in the background. Loads are de-duplicated —
/// the app, the tab and a pull-to-refresh asking for the same data at
/// once share ONE request (the old code fired two ride fetches on every
/// launch, which made the skeleton flicker and "break") — and the
/// signed-in refresh runs its four requests in parallel, not in a row.
@MainActor
@Observable
final class AppStore {
    static let shared = AppStore()

    // MARK: Auth

    let auth = ClerkAuthSession.shared
    var authLoaded = false

    /// DEBUG-only demo mode (launch argument `-YTDemo`): fills the app
    /// with sample data so every signed-in screen can be checked in the
    /// simulator without a real account. Never compiled into Release.
    let demoMode: Bool

    var isSignedIn: Bool { demoMode || auth.isSignedIn }

    /// Current user's DB id, used to tell "my" rides and messages apart.
    var myUserId: String? { profile?.id }

    // MARK: Connectivity

    var isOffline = false
    private let pathMonitor = NWPathMonitor()

    private func startMonitoringNetwork() {
        pathMonitor.pathUpdateHandler = { [weak self] path in
            let offline = path.status != .satisfied
            Task { @MainActor in
                guard let self, self.isOffline != offline else { return }
                withAnimation(DS.spring) { self.isOffline = offline }
                if !offline { await self.refreshAll() }   // back online: catch up
            }
        }
        pathMonitor.start(queue: DispatchQueue(label: "yt.network"))
    }

    private init() {
        demoMode = DemoFlags.demo
        avatarChoice = UserDefaults.standard.string(forKey: Self.avatarKey)
        restoreCache()
        if demoMode { DemoData.load(into: self) }
        startMonitoringNetwork()
    }

    /// Called when the session dies underneath us (not a manual sign-out).
    func sessionLost() {
        guard !demoMode else { return }
        show(Toast(icon: "person.crop.circle.badge.exclamationmark", title: "You've been signed out",
                   subtitle: "Sign in again to keep posting and chatting."))
        Haptics.play(.warning)
    }

    func loadAuth() async {
        if demoMode { authLoaded = true; return }
        await auth.restoreSession()
        authLoaded = true
    }

    var signingOut = false

    func signOut() async {
        signingOut = true
        defer { signingOut = false }
        await PushRegistration.unregister()
        await auth.signOut()
        profile = nil
        hostedRides = []
        myRequests = []
        conversations = []
        unreadCount = 0
        knownPendingRequestIds = []
        knownApprovedRequestIds = []
        Cache.clearPersonal()
        NotificationManager.setBadge(0)
    }

    // MARK: Request de-duplication

    private var inFlight: [String: Task<Void, Never>] = [:]

    private func once(_ key: String, _ work: @escaping @MainActor () async -> Void) async {
        if let running = inFlight[key] {
            await running.value
            return
        }
        let task = Task { @MainActor in await work() }
        inFlight[key] = task
        await task.value
        inFlight[key] = nil
    }

    // MARK: App-wide navigation

    var showProfile = false
    var showPost = false
    var showSignIn = false
    var showSafety = false
    /// DEBUG video tour: the next scripted action for whichever screen
    /// is showing. Views run the same code their buttons run. Never set
    /// in Release builds.
    var tourCue: TourCue?
    func cue(_ name: String, _ arg: String? = nil) { tourCue = TourCue(name: name, arg: arg) }
    /// Demo mode's ride-chat messages (the "server" copy).
    var demoMessages: [String: [ChatMessage]] = [:]
    /// A chat to open in Messages (set from anywhere; Inbox pushes it).
    var chatToOpen: Conversation?
    var openingChatForRide: String?
    /// Switch to a tab from anywhere (ContentView observes it).
    var requestedTab: String?

    /// Open a ride's group chat: host or approved riders only.
    func openRideChat(for ride: Ride) async throws {
        openingChatForRide = ride.id
        defer { openingChatForRide = nil }
        let id: String
        if demoMode {
            id = "ride-\(ride.id)"
        } else {
            id = try await YellowTagAPI.shared.openRideChat(rideId: ride.id)
            await loadConversations()
        }
        let conversation = conversations.first(where: { $0.id == id }) ?? Conversation(
            id: id, type: "GROUP", name: "\(ride.origin.components(separatedBy: ",")[0]) → \(ride.destination.components(separatedBy: ",")[0])",
            otherUser: nil, lastMessage: nil, updatedAt: nil, isUnread: false, unreadCount: 0,
            rideId: ride.id, departureTime: ride.departureTime, members: nil)
        Haptics.play(.rigid)
        requestedTab = "inbox"
        chatToOpen = conversation
    }

    /// Whether I can open this ride's chat (host with riders, or approved rider).
    func canChat(on ride: Ride) -> Bool {
        guard isSignedIn, let me = myUserId else { return false }
        if ride.departureTime < Date().addingTimeInterval(-86_400) || ride.status == "CANCELLED" { return false }
        if ride.hostId == me { return (ride.requests ?? []).contains(where: \.isApproved) || ride.seatsTaken > 0 }
        if myRequests.contains(where: { $0.ride.id == ride.id && $0.isApproved }) { return true }
        return (ride.requests ?? []).contains(where: { $0.requesterId == me && $0.isApproved })
    }
    /// A ride to post again (from Trips / ride detail) — prefills the flow.
    var postDraft: Ride?

    func postAgain(_ ride: Ride) {
        postDraft = ride
        requireSignIn { showPost = true }
    }

    /// Opens a signed-in-only screen, or sign-in first.
    func requireSignIn(then action: () -> Void) {
        Keyboard.dismiss()
        if isSignedIn { action() } else { showSignIn = true }
    }

    // MARK: Toasts (in-app banners)

    var toast: Toast?
    private var toastTask: Task<Void, Never>?

    func show(_ toast: Toast) {
        withAnimation(DS.bouncy) { self.toast = toast }
        toastTask?.cancel()
        toastTask = Task {
            try? await Task.sleep(for: .seconds(toast.conversation == nil ? 3.2 : 2.6))
            guard !Task.isCancelled else { return }
            withAnimation(DS.spring) { self.toast = nil }
        }
    }

    // MARK: Explore

    var rides: [Ride] = []
    /// True only while there is nothing at all to show (first launch,
    /// empty cache). A refresh never brings the skeleton back.
    var ridesLoading = false
    var ridesError: String?
    var ridesLoadedOnce = false

    func loadRides() async {
        if demoMode { return }
        await once("rides") {
            if self.rides.isEmpty { self.ridesLoading = true }
            self.ridesError = nil
            do {
                let fresh = try await YellowTagAPI.shared.fetchRides()
                if fresh != self.rides { self.rides = fresh }
                Cache.save(fresh, as: "rides")
            } catch {
                self.ridesError = Self.message(for: error)
            }
            self.ridesLoading = false
            self.ridesLoadedOnce = true
        }
    }

    // MARK: My trips

    var hostedRides: [Ride] = []
    var myRequests: [MyRequest] = []
    var tripsLoading = false
    var tripsError: String?
    var tripsLoadedOnce = false

    private var knownPendingRequestIds: Set<String> = []
    private var knownApprovedRequestIds: Set<String> = []
    /// My requests that were alive (pending/approved on an open ride).
    private var knownActiveJoinIds: Set<String> = []

    func loadMyRides(announce: Bool = false) async {
        guard isSignedIn, !demoMode else { return }
        await once("trips") {
            if self.hostedRides.isEmpty && self.myRequests.isEmpty { self.tripsLoading = true }
            self.tripsError = nil
            do {
                let result = try await YellowTagAPI.shared.fetchMyRides()
                if announce { self.announceTripChanges(hosted: result.hosted, requests: result.requests) }
                self.rememberTripState(hosted: result.hosted, requests: result.requests)
                if result.hosted != self.hostedRides { self.hostedRides = result.hosted }
                if result.requests != self.myRequests { self.myRequests = result.requests }
                Cache.save(result.hosted, as: "hosted")
                Cache.save(result.requests, as: "requests")
                self.scheduleRideReminders()
            } catch {
                self.tripsError = Self.message(for: error)
            }
            self.tripsLoading = false
            self.tripsLoadedOnce = true
        }
    }

    /// Requests waiting on rides I host.
    var incomingRequests: [(ride: Ride, request: RideRequest)] {
        hostedRides.flatMap { ride in (ride.requests ?? []).filter(\.isPending).map { (ride, $0) } }
    }

    private func rememberTripState(hosted: [Ride], requests: [MyRequest]) {
        knownPendingRequestIds = Set(hosted.flatMap { ($0.requests ?? []).filter(\.isPending).map(\.id) })
        knownApprovedRequestIds = Set(requests.filter(\.isApproved).map(\.id))
        knownActiveJoinIds = Set(requests.filter { ($0.isPending || $0.isApproved) && $0.ride.isOpen }.map(\.id))
    }

    /// Live diff: someone asked to join my ride, or a host approved me.
    private func announceTripChanges(hosted: [Ride], requests: [MyRequest]) {
        let background = UIApplication.shared.applicationState != .active
        for ride in hosted {
            for request in (ride.requests ?? []).filter(\.isPending) where !knownPendingRequestIds.contains(request.id) {
                let who = request.requester?.name ?? request.userName ?? "Someone"
                let title = "\(who) wants to join"
                let body = "\(ride.origin) → \(ride.destination) · \(request.seats) seat\(request.seats == 1 ? "" : "s")"
                NotificationManager.notify(id: "yt.req.\(request.id)", title: title, body: body, sound: background, tab: "trips")
                if !background { Feedback.request() }
            }
        }
        // A ride I joined was cancelled by the host, or my request was declined.
        let byId = Dictionary(uniqueKeysWithValues: requests.map { ($0.id, $0) })
        for id in knownActiveJoinIds {
            guard let request = byId[id] else { continue }
            let route = "\(request.ride.origin) → \(request.ride.destination)"
            var title: String?
            if request.ride.status == "CANCELLED" { title = "Ride cancelled by the host" }
            else if request.status == "REJECTED" { title = "Request declined" }
            guard let title else { continue }
            NotificationManager.notify(id: "yt.gone.\(id)", title: title, body: route, sound: background, tab: "trips")
            if !background { Feedback.failed() }
        }
        for request in requests.filter(\.isApproved) where !knownApprovedRequestIds.contains(request.id) {
            let title = "You're in! 🎉"
            let body = "Your seat on \(request.ride.origin) → \(request.ride.destination) is confirmed."
            NotificationManager.notify(id: "yt.ok.\(request.id)", title: title, body: body + " Ride chat is open.", sound: background, tab: "trips")
            if !background { Feedback.success() }
        }
    }

    #if DEBUG
    /// Demo mode's "poll": new trips/chats for this phone, with the real
    /// announcement diff when `announce` is on.
    func demoApply(hosted: [Ride], requests: [MyRequest], conversations fresh: [Conversation], announce: Bool) {
        if announce {
            announceTripChanges(hosted: hosted, requests: requests)
            announceNewMessages(fresh)
        }
        rememberTripState(hosted: hosted, requests: requests)
        if hosted != hostedRides { hostedRides = hosted }
        if requests != myRequests { myRequests = requests }
        if fresh != conversations { conversations = fresh }
        unreadCount = fresh.reduce(0) { $0 + $1.unreadCount }
    }
    #endif

    func demoRemember() { rememberTripState(hosted: hostedRides, requests: myRequests) }

    // MARK: Profile

    var profile: ProfileUser?
    var profileLoading = false
    var profileError: String?

    func loadProfile() async {
        guard isSignedIn, !demoMode else { return }
        await once("profile") {
            if self.profile == nil { self.profileLoading = true }
            self.profileError = nil
            do {
                if let fresh = try await YellowTagAPI.shared.fetchProfile() {
                    self.profile = fresh
                    Cache.save(fresh, as: "profile")
                    // The server's seed is the truth once it carries a
                    // chosen avatar; adopt it on this phone too.
                    if let asset = AvatarCatalog.asset(for: fresh.avatarSeed) {
                        self.avatarChoice = asset
                        UserDefaults.standard.set(asset, forKey: Self.avatarKey)
                    } else if fresh.isAdmin, self.avatarChoice == nil {
                        // Admins start with a premium Signature avatar.
                        Task { await self.setAvatar(AvatarCatalog.adminDefault) }
                    }
                }
            } catch {
                self.profileError = Self.message(for: error)
            }
            self.profileLoading = false
        }
    }

    // MARK: Avatar

    private static let avatarKey = "yt.avatar"
    var avatarChoice: String?

    /// The seed to render for me: my local choice wins instantly.
    var myAvatarSeed: String? {
        if let avatarChoice { return AvatarCatalog.seed(for: avatarChoice) }
        if AvatarCatalog.asset(for: profile?.avatarSeed) == nil, profile?.isAdmin == true {
            return AvatarCatalog.seed(for: AvatarCatalog.adminDefault)
        }
        return profile?.avatarSeed ?? profile?.id
    }

    /// Choose an avatar (nil = initials). Local first, then the server
    /// so other people see it. A failed sync is retried on next choice.
    func setAvatar(_ asset: String?) async {
        avatarChoice = asset
        if demoMode { return }
        if let asset {
            UserDefaults.standard.set(asset, forKey: Self.avatarKey)
        } else {
            UserDefaults.standard.removeObject(forKey: Self.avatarKey)
        }
        guard isSignedIn else { return }
        let seed = asset.map(AvatarCatalog.seed(for:)) ?? (profile?.id ?? "user")
        if let updated = try? await YellowTagAPI.shared.updateProfile(UpdateProfileInput(avatarSeed: seed)) {
            profile = updated
            Cache.save(updated, as: "profile")
        }
    }

    // MARK: Chat

    var conversations: [Conversation] = []
    var unreadCount = 0
    var conversationsLoading = false
    var conversationsError: String?
    var conversationsLoadedOnce = false
    /// The thread currently on screen — no banner for messages in it.
    var openConversationId: String?

    func loadConversations(announce: Bool = false) async {
        guard isSignedIn, !demoMode else { return }
        await once("conversations") {
            if self.conversations.isEmpty { self.conversationsLoading = true }
            self.conversationsError = nil
            do {
                let result = try await YellowTagAPI.shared.fetchConversations()
                if announce { self.announceNewMessages(result.conversations) }
                if result.conversations != self.conversations { self.conversations = result.conversations }
                self.unreadCount = result.unread
                NotificationManager.setBadge(result.unread)
                Cache.save(result.conversations, as: "conversations")
            } catch {
                self.conversationsError = Self.message(for: error)
            }
            self.conversationsLoading = false
            self.conversationsLoadedOnce = true
        }
    }

    private func announceNewMessages(_ fresh: [Conversation]) {
        let old = Dictionary(uniqueKeysWithValues: conversations.map { ($0.id, $0) })
        let background = UIApplication.shared.applicationState != .active
        for conversation in fresh where conversation.unreadCount > (old[conversation.id]?.unreadCount ?? 0) {
            guard let last = conversation.lastMessage, last.senderId != myUserId else { continue }
            if conversation.id == openConversationId && !background { continue }
            let name = conversation.otherUser?.name ?? conversation.name
            var body = last.content
            if conversation.isRideChat, let sender = conversation.members?.first(where: { $0.id == last.senderId })?.name {
                body = sender.components(separatedBy: " ")[0] + ": " + body
            }
            if background {
                NotificationManager.notify(id: "yt.msg.\(conversation.id).\(last.createdAt.timeIntervalSince1970)", title: name, body: body, sound: true, tab: "inbox")
            } else {
                // Instagram-style: drops in on whatever screen you're on.
                Feedback.received()
                let sender = conversation.isRideChat ? conversation.members?.first(where: { $0.id == last.senderId }) : conversation.otherUser
                show(Toast(icon: "bubble.left.fill", title: name, subtitle: body,
                           avatarName: sender?.name ?? name, avatarSeed: sender?.avatarSeed, conversation: conversation))
            }
        }
    }

    // MARK: Live updates
    //
    // While the app is open, conversations refresh every 12 s and trips
    // every 30 s — enough for "it just arrived" without draining the
    // battery. New messages / requests / approvals ring, buzz and drop
    // a banner. The loop stops the moment the app leaves the screen.

    /// Ask once, then register for push and plan the daily nudges.
    func enableNotifications() async {
        guard await NotificationManager.requestPermission() else { return }
        PushRegistration.register()
        await DailyNudges.schedule(firstName: profile?.name?.components(separatedBy: " ").first)
    }

    func runLiveUpdates() async {
        guard isSignedIn, !demoMode else { return }
        await enableNotifications()
        await checkNotifications()
        var tick = 0
        while !Task.isCancelled {
            // Messages every 4 s from any screen; trips every 12 s; rides every 32 s.
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled, isSignedIn else { return }
            await loadConversations(announce: true)
            tick += 1
            if tick % 3 == 0 {
                await checkNotifications()
                await loadMyRides(announce: true)
            }
            if tick % 8 == 0 { await loadRides() }
        }
    }

    /// Background refresh entry point (BGAppRefreshTask).
    func backgroundRefresh() async {
        guard isSignedIn, !demoMode else { return }
        async let messages: Void = loadConversations(announce: true)
        async let trips: Void = loadMyRides(announce: true)
        async let pings: Void = checkNotifications()
        _ = await (messages, trips, pings)
    }

    // MARK: Server notifications (host reminders)

    func checkNotifications() async {
        guard isSignedIn, !demoMode else { return }
        guard let items = try? await YellowTagAPI.shared.fetchNotifications(), !items.isEmpty else { return }
        let background = UIApplication.shared.applicationState != .active
        for item in items {
            let title = item.type == "RIDE_PING" ? "Someone is waiting for you" : "Yellow Tag"
            NotificationManager.notify(id: "yt.n.\(item.id)", title: title, body: item.message, sound: background, tab: "trips")
            if !background { Feedback.request() }
        }
        if items.contains(where: { $0.type == "RIDE_PING" }) { await loadMyRides() }
    }

    /// Remind the host about my pending request. Returns a user-facing
    /// confirmation; throws with the server's cooldown message if too soon.
    func pingHost(rideId: String) async throws -> String {
        let remaining = try await YellowTagAPI.shared.pingHost(rideId: rideId)
        Feedback.sent()
        if let remaining, remaining <= 0 { return "Host reminded. That was your last reminder for this ride." }
        return "Host reminded. You can remind again in 30 minutes."
    }

    func report(userId: String, reason: ReportReason, details: String, rideId: String?) async throws {
        try await YellowTagAPI.shared.report(userId: userId, reason: reason, details: details, rideId: rideId)
        Feedback.success()
    }

    // MARK: Admin controls

    var reports: [AdminReport] = []
    var systemSettings: [String: String] = [:]

    func loadAdminControls() async {
        guard isAdmin, !demoMode else { return }
        async let r = try? YellowTagAPI.shared.fetchReports()
        async let s = try? YellowTagAPI.shared.fetchSystemSettings()
        let (reportsResult, settingsResult) = await (r, s)
        if let reportsResult { reports = reportsResult }
        if let settingsResult { systemSettings = settingsResult }
    }

    func setSystemFlag(_ key: String, _ on: Bool) async throws {
        systemSettings[key] = on ? "true" : "false"
        try await YellowTagAPI.shared.setSystemSetting(key: key, value: on)
    }

    func adminAction(userId: String, action: String, value: Bool? = nil) async throws {
        try await YellowTagAPI.shared.adminUserAction(userId: userId, action: action, value: value)
        Feedback.success()
    }

    var isAdmin: Bool { profile?.isAdmin == true }

    // MARK: Blocking (required with user content)
    private static let blockedKey = "yt.blocked"
    var blockedUserIds: Set<String> = Set(UserDefaults.standard.stringArray(forKey: "yt.blocked") ?? [])

    func block(_ userId: String) {
        blockedUserIds.insert(userId)
        UserDefaults.standard.set(Array(blockedUserIds), forKey: Self.blockedKey)
        Haptics.play(.heavy)
    }

    func unblock(_ userId: String) {
        blockedUserIds.remove(userId)
        UserDefaults.standard.set(Array(blockedUserIds), forKey: Self.blockedKey)
    }
    /// Rides done (hosted + joined-and-approved), for perk unlocks.
    var completedRides: Int { (profile?.ridesHosted ?? 0) + (profile?.ridesJoined ?? 0) }
    /// Anyone who has hosted a ride (or admin) gets the Host avatars.
    var isHost: Bool { isAdmin || (profile?.ridesHosted ?? 0) > 0 || !hostedRides.isEmpty }

    // MARK: Admin

    var adminStats: AdminStats?
    var adminStatsError: String?

    func loadAdminStats() async {
        guard isSignedIn, !demoMode else { return }
        do {
            adminStats = try await YellowTagAPI.shared.fetchAdminStats()
        } catch {
            adminStatsError = Self.message(for: error)
        }
    }

    var seedInProgress = false
    var seedResult: String?

    /// Admin-only: posts 15 real test rides through the API.
    func seedTestRides() async {
        guard !seedInProgress, !demoMode else { return }
        seedInProgress = true
        seedResult = nil
        do {
            let result = try await YellowTagAPI.shared.seedTestRides()
            seedResult = result.failed == 0
                ? "Created \(result.created) test rides"
                : "Created \(result.created) test rides, \(result.failed) failed"
            if result.created > 0 { Feedback.published() } else { Feedback.failed() }
            async let a: Void = loadRides()
            async let b: Void = loadMyRides()
            _ = await (a, b)
        } catch {
            seedResult = Self.message(for: error)
            Feedback.failed()
        }
        seedInProgress = false
    }

    func scheduleRideReminders() {
        let now = Date()
        var upcoming = hostedRides.filter { $0.departureTime > now && $0.isOpen }
        for ride in myRequests.filter(\.isApproved).map(\.ride) where ride.departureTime > now {
            if !upcoming.contains(where: { $0.id == ride.id }) { upcoming.append(ride) }
        }
        NotificationManager.scheduleReminders(for: upcoming)
        // Requests waiting on me: a reminder in 2 hours if still unanswered.
        let waiting = incomingRequests.count
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["yt.pendingReminder"])
        if waiting > 0, UserDefaults.standard.object(forKey: NotificationManager.enabledKey) as? Bool ?? true {
            let content = UNMutableNotificationContent()
            content.title = waiting == 1 ? "1 rider is waiting for you" : "\(waiting) riders are waiting for you"
            content.body = "Approve or decline their seat requests so they can plan their trip."
            content.sound = .default
            content.userInfo = ["tab": "trips"]
            center.add(UNNotificationRequest(identifier: "yt.pendingReminder", content: content,
                                             trigger: UNTimeIntervalNotificationTrigger(timeInterval: 2 * 3600, repeats: false)))
        }
    }

    // MARK: Ride actions

    func createRide(_ input: CreateRideInput) async throws -> Ride {
        #if DEBUG
        if demoMode {
            try? await Task.sleep(for: .milliseconds(700))
            let ride = DemoData.createRide(input)
            rides.append(ride)
            rides.sort { $0.departureTime < $1.departureTime }
            hostedRides.insert(ride, at: 0)
            return ride
        }
        #endif
        let ride = try await YellowTagAPI.shared.createRide(input)
        // Show it immediately — don't wait for the refetch.
        if !rides.contains(where: { $0.id == ride.id }) {
            rides.append(ride)
            rides.sort { $0.departureTime < $1.departureTime }
        }
        if !hostedRides.contains(where: { $0.id == ride.id }) { hostedRides.insert(ride, at: 0) }
        NotificationManager.scheduleRideReminder(ride: ride)
        Task {
            async let a: Void = loadRides()
            async let b: Void = loadMyRides()
            _ = await (a, b)
        }
        return ride
    }

    func joinRide(_ ride: Ride, seats: Int) async throws {
        #if DEBUG
        if demoMode {
            try? await Task.sleep(for: .milliseconds(600))
            if let updated = DemoData.join(ride, seats: seats), let index = rides.firstIndex(where: { $0.id == ride.id }) {
                rides[index] = updated
            }
            DemoData.sync(store: self, announce: false)
            return
        }
        #endif
        try await YellowTagAPI.shared.joinRide(id: ride.id, seats: seats)
        // Seats are reserved the moment you request — reflect it at once.
        if let index = rides.firstIndex(where: { $0.id == ride.id }) {
            rides[index] = rides[index].withSeatsTaken(rides[index].seatsTaken + seats)
        }
        async let a: Void = loadRides()
        async let b: Void = loadMyRides()
        _ = await (a, b)
    }

    func cancelRide(_ ride: Ride) async throws {
        try await YellowTagAPI.shared.cancelRide(id: ride.id)
        rides.removeAll { $0.id == ride.id }
        hostedRides.removeAll { $0.id == ride.id }
        async let a: Void = loadRides()
        async let b: Void = loadMyRides()
        _ = await (a, b)
    }

    func cancelRequest(id: String) async throws {
        if demoMode { myRequests.removeAll { $0.id == id }; return }
        try await YellowTagAPI.shared.cancelRequest(id: id)
        myRequests.removeAll { $0.id == id }
        await loadMyRides()
    }

    func manageRequest(_ request: RideRequest, approve: Bool) async throws {
        #if DEBUG
        if demoMode {
            try? await Task.sleep(for: .milliseconds(500))
            if let updated = DemoData.manage(request, approve: approve, store: self),
               let index = rides.firstIndex(where: { $0.id == updated.id }) {
                rides[index] = updated
            }
            knownPendingRequestIds.remove(request.id)
            DemoData.sync(store: self, announce: false)
            return
        }
        #endif
        try await YellowTagAPI.shared.manageRequest(id: request.id, approve: approve)
        knownPendingRequestIds.remove(request.id)
        async let a: Void = loadMyRides()
        async let b: Void = loadRides()
        _ = await (a, b)
    }

    /// After sign-in or launch: everything at once, in parallel.
    func refreshAfterAuth() async {
        async let p: Void = loadProfile()
        async let t: Void = loadMyRides()
        async let c: Void = loadConversations()
        async let r: Void = loadRides()
        _ = await (p, t, c, r)
    }

    func refreshAll() async {
        await refreshAfterAuth()
    }

    // MARK: Cache

    private func restoreCache() {
        if let cached: [Ride] = Cache.load("rides") {
            // Drop rides that left more than an hour ago.
            let cutoff = Date().addingTimeInterval(-3600)
            rides = cached.filter { $0.departureTime > cutoff }
        }
        if let cached: [Ride] = Cache.load("hosted") { hostedRides = cached }
        if let cached: [MyRequest] = Cache.load("requests") { myRequests = cached }
        if let cached: ProfileUser = Cache.load("profile") { profile = cached }
        if let cached: [Conversation] = Cache.load("conversations") {
            conversations = cached
            unreadCount = cached.reduce(0) { $0 + $1.unreadCount }
        }
        rememberTripState(hosted: hostedRides, requests: myRequests)
    }

    static func message(for error: Error) -> String {
        let text = ((error as? APIError)?.errorDescription ?? error.localizedDescription)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? "Something went wrong. Please try again." : text
    }
}

// MARK: - Disk cache

/// Tiny JSON cache in Caches/ — makes every screen instant on launch.
enum Cache {
    private static let folder: URL = {
        let base = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        let url = base.appendingPathComponent("yt-cache", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }()

    static func save<T: Encodable>(_ value: T, as name: String) {
        let url = folder.appendingPathComponent("\(name).json")
        Task.detached(priority: .utility) {
            if let data = try? JSONEncoder.ytEncoder().encode(value) {
                try? data.write(to: url, options: .atomic)
            }
        }
    }

    static func load<T: Decodable>(_ name: String) -> T? {
        let url = folder.appendingPathComponent("\(name).json")
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder.ytDecoder().decode(T.self, from: data)
    }

    static func clearPersonal() {
        for name in ["hosted", "requests", "profile", "conversations"] {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent("\(name).json"))
        }
    }
}
