import SwiftUI

/// Root: the system Liquid Glass tab bar (iOS 26) — real glass, the
/// system's own press-and-morph animation, minimises while scrolling,
/// and correct safe areas everywhere (the old hand-made bar floated
/// over content, so every screen needed manual padding and still
/// overlapped). Post is the separate round glass button on the right,
/// like Apple's own apps; Profile opens from your avatar at the top.
struct ContentView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.scenePhase) private var scenePhase

    @State private var tab: AppTab = .explore
    @State private var lastTab: AppTab = .explore
    @State private var showSplash = true
    @State private var splashFading = false

    enum AppTab: Hashable {
        case explore, trips, inbox, post
    }

    var body: some View {
        @Bindable var store = store
        TabView(selection: $tab) {
            Tab("Explore", systemImage: "map.fill", value: AppTab.explore) {
                ExploreView()
            }
            Tab("Trips", systemImage: "car.2.fill", value: AppTab.trips) {
                TripsView()
            }
            .badge(store.incomingRequests.count)
            Tab("Inbox", systemImage: "bubble.left.and.bubble.right.fill", value: AppTab.inbox) {
                InboxView()
            }
            .badge(store.unreadCount)
            Tab("Post", systemImage: "plus", value: AppTab.post, role: .search) {
                Color.clear
            }
        }
        .tint(Color.brand)
        .tabBarMinimizeBehavior(.onScrollDown)
        .onChange(of: tab) { old, new in
            Keyboard.dismiss()
            if new == .post {
                // Post is an action, not a place: open the flow and
                // stay on the tab you were on.
                tab = old == .post ? lastTab : old
                Haptics.play(.rigid)
                store.requireSignIn { store.showPost = true }
            } else {
                lastTab = new
                Haptics.play(.selection)
            }
        }
        .background(TouchWatcher())
        .overlay(alignment: .bottom) {
            if IdleWatcher.shared.showShakeHint && !showSplash {
                ShakeHintBanner()
                    .padding(.bottom, 96)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .onTapGesture { store.showSafety = true }
            }
        }
        .overlay {
            if showSplash {
                LaunchSplash(fading: splashFading)
                    .allowsHitTesting(!splashFading)
            }
        }
        .task {
            // Continue the system launch screen until there is something
            // to show (cached rides make this near-instant), max 1.6 s.
            let start = Date()
            while !(store.ridesLoadedOnce || !store.rides.isEmpty) && Date().timeIntervalSince(start) < 1.6 {
                try? await Task.sleep(for: .milliseconds(60))
            }
            try? await Task.sleep(for: .milliseconds(700))
            withAnimation(.easeOut(duration: 0.4)) { splashFading = true }
            try? await Task.sleep(for: .milliseconds(450))
            showSplash = false
        }
        .overlay(alignment: .top) {
            if store.isOffline && store.toast == nil {
                Label("You're offline — showing saved rides", systemImage: "wifi.slash")
                    .font(.footnote.weight(.semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .glassEffect(.regular, in: .capsule)
                    .padding(.top, 2)
                    .transition(.move(edge: .top).combined(with: .opacity))
            }
        }
        .onChange(of: store.auth.isSignedIn) { was, now in
            if was && !now && !store.signingOut { store.sessionLost() }
        }
        .overlay(alignment: .top) {
            if let toast = store.toast {
                ToastBanner(toast: toast)
                    .padding(.top, 4)
                    .transition(.move(edge: .top).combined(with: .opacity))
                    .onTapGesture {
                        if let conversation = toast.conversation {
                            store.requestedTab = "inbox"
                            store.chatToOpen = conversation
                        }
                        withAnimation(DS.spring) { store.toast = nil }
                    }
                    .gesture(DragGesture(minimumDistance: 10).onEnded { value in
                        if value.translation.height < -10 { withAnimation(DS.spring) { store.toast = nil } }
                    })
            }
        }
        .fullScreenCover(isPresented: $store.showPost) {
            PostRideFlow()
        }
        .sheet(isPresented: $store.showProfile) {
            ProfileView()
                .presentationDetents([.large])
                .presentationDragIndicator(.visible)
        }
        .fullScreenCover(isPresented: $store.showSignIn) {
            SignInView()
        }
        .sheet(isPresented: $store.showSafety) {
            SafetyCenterView()
                .presentationDetents([.large])
        }
        .onReceive(NotificationCenter.default.publisher(for: .ytDeviceShaken)) { _ in
            guard !store.showSafety else { return }
            Keyboard.dismiss()
            Haptics.play(.warning)
            store.showSafety = true
        }
        // Live updates only while the app is on screen and signed in.
        .task(id: LiveKey(active: scenePhase == .active, signedIn: store.isSignedIn)) {
            guard scenePhase == .active, store.isSignedIn else { return }
            await store.runLiveUpdates()
        }
        .onAppear { openDebugScreen() }
        .task { await runTour() }
        .onChange(of: store.requestedTab) { _, requested in
            guard let requested else { return }
            switch requested {
            case "inbox": tab = .inbox
            case "trips": tab = .trips
            default: tab = .explore
            }
            store.requestedTab = nil
            store.showProfile = false
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                Task { await store.refreshAll() }
            } else if phase == .background {
                BackgroundRefresh.schedule()
            }
        }
    }

    /// DEBUG only: the promo story (`-YTTour`, or the launch from the
    /// armed nudge). Two phones — HOST Aarav and RIDER Diya — told in
    /// order: post → request → approve → "You're in!" → only then the
    /// ride chat → every other feature. Each step runs the same code the
    /// on-screen button runs. Phone switches are logged as CUT marks.
    private func runTour() async {
        #if DEBUG
        guard DemoFlags.tour else { return }
        func wait(_ s: Double) async { try? await Task.sleep(for: .seconds(s)) }
        func cue(_ s: Double, _ name: String, _ arg: String? = nil) async {
            await wait(s)
            store.cue(name, arg)
        }
        func mark(_ label: String) { TourLog.mark(label) }
        func phone(_ p: DemoData.Persona) async {
            mark("CUT \(p == .host ? "host" : "rider")")
            var t = Transaction(); t.disablesAnimations = true
            withTransaction(t) {
                store.showPost = false; store.showProfile = false; store.showSafety = false
                tab = .explore
                DemoData.become(p, store: store)
            }
            store.cue("tripsReset")
        }
        let airport = "Chennai Airport"
        mark("START")
        // 1–2. Opened from the nudge: the map full of real road routes.
        await wait(6)
        await cue(0, "highlight", "r8")
        await cue(1.6, "highlight", "r9")
        await cue(1.6, "openRide", "r6")
        await cue(3.2, "closeRide")
        // 3. Aarav hosts: all four steps, then the success chime.
        await wait(2.4)
        store.showPost = true
        await cue(2.0, "postPick", airport)          // auto-advances to When
        await cue(3.0, "postTime", "Tomorrow 7 AM")
        await cue(1.6, "postNext")
        await cue(1.6, "postVehicle", "CAR")
        await cue(0.9, "postSeats", "1")
        await cue(1.4, "postNext")
        await cue(3.0, "postPublish")
        await cue(4.0, "postDone")
        await wait(1.0)
        await cue(0, "fitRoutes")
        await wait(2.5)
        // 4. Diya's phone: finds Aarav's ride, requests a seat.
        await phone(.rider)
        await wait(2.0)
        let postedId = DemoData.posted?.id ?? ""
        await cue(0, "openRide", postedId)
        await cue(3.0, "rideJoin")
        await wait(3.0)
        await cue(0, "rideClose")
        await wait(1.0)
        tab = .trips
        await cue(0.8, "tripsSegment", "Requests")
        await cue(0.8, "tripsRequestsMode", "1")
        await wait(2.5)
        // 5. Aarav's phone: the request banner, then Approve.
        await phone(.host)
        await wait(1.5)
        DemoData.sync(store: store, announce: true)
        await wait(2.6)
        tab = .trips
        await cue(1.2, "tripsSegment", "Requests")
        await cue(0.6, "tripsRequestsMode", "0")
        await cue(2.0, "tripsApprove")
        await wait(2.5)
        // 6. Diya's phone: "You're in! 🎉" + her OTP.
        await phone(.rider)
        tab = .trips
        await cue(0, "tripsSegment", "Requests")
        await cue(0, "tripsRequestsMode", "1")
        await wait(1.5)
        DemoData.sync(store: store, announce: true)
        await wait(2.4)
        await cue(0, "tripsSegment", "Joined")
        await cue(0.5, "tripsJoinedMode", "1")
        await wait(3.2)
        // 7. Only now the ride chat: join/fare notice, then messages.
        await cue(0, "tripsChat")
        await wait(2.6)
        if let chat = DemoData.chatId {
            DemoData.post("Welcome Diya! 🙌 Leaving 7 sharp from the main gate", from: DemoData.meId, in: chat, store: store)
            await wait(2.4)
            await cue(0, "chatType", "Perfect! I'll be there by 6:50 🧳")
            await wait(5.0)
        }
        // Aarav's phone: her message drops in as a banner.
        await phone(.host)
        await wait(1.2)
        DemoData.sync(store: store, announce: true)
        await wait(2.6)
        if let conversation = store.conversations.first {
            withAnimation(DS.spring) { store.toast = nil }
            store.requestedTab = "inbox"
            store.chatToOpen = conversation
        }
        await wait(2.2)
        if let chat = DemoData.chatId {
            await cue(0, "chatType", "Flight got moved, let's do 7:30 instead")
            await wait(4.6)
            _ = chat
        }
        // Edit ride: the time change shows up in the chat.
        tab = .trips
        await cue(1.0, "tripsSegment", "Hosting")
        await cue(1.2, "tripsOpenHosted")
        await cue(2.2, "rideEdit")
        await cue(1.8, "editTime", "30")
        await cue(1.6, "editSave")
        await wait(1.6)
        await cue(0, "tripsCloseRide")
        // Trips sub-tabs: My riders (with OTP), Requests.
        await cue(1.0, "tripsSegment", "Joined")
        await cue(0.6, "tripsJoinedMode", "0")
        await wait(2.6)
        await cue(0, "tripsChat")
        await wait(3.2)
        // Diya's phone: date filter, leave (kept), report + block, shake → Safety.
        await phone(.rider)
        DemoData.sync(store: store, announce: false)
        await wait(1.5)
        await cue(0, "dateFilter")
        await cue(1.8, "filterDay", "1")
        await cue(1.2, "filterWindow", "Afternoon")
        await cue(1.8, "filterApply")
        await wait(2.6)
        await cue(0, "openRide", "r9")
        await wait(2.2)
        await cue(0, "rideReport")
        await cue(1.8, "reportReason", "6")
        await cue(1.4, "reportSend")
        await cue(2.4, "reportBlock")
        await wait(1.2)
        await cue(0, "rideClose")
        await wait(1.0)
        await cue(0, "filterReset")
        tab = .trips
        await cue(1.0, "tripsSegment", "Joined")
        await cue(0.5, "tripsJoinedMode", "1")
        await cue(1.8, "tripsLeave")
        await cue(2.4, "tripsKeep")
        await wait(1.2)
        Keyboard.dismiss()
        Haptics.play(.warning)
        store.showSafety = true
        await wait(3.6)
        store.showSafety = false
        // Profile: perks, a new avatar, then dark mode.
        await wait(1.0)
        tab = .explore
        store.showProfile = true
        await cue(2.4, "profileAvatars")
        await cue(2.6, "avatarPick", "AvPeople06")
        await cue(2.0, "profileBack")
        await cue(1.4, "appearance", AppearancePref.dark.rawValue)
        await cue(2.4, "profileDone")
        await wait(1.0)
        await cue(0, "fitRoutes")
        await wait(4.0)
        mark("END")
        #endif
    }

    /// DEBUG only: `-YTScreen trips|inbox|chat|profile|avatars|post|post2|post3|post4|ride|signin`
    /// opens a screen directly, for simulator screenshots.
    private func openDebugScreen() {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-YTScreen"), i + 1 < args.count else { return }
        let screen = args[i + 1]
        switch screen {
        case "trips", "tripsJoined", "tripsRequests", "tripsSent": tab = .trips
        case "inbox", "chat": tab = .inbox
        case "profile", "avatars": store.showProfile = true
        case "signin": store.showSignIn = true
        case "safety": store.showSafety = true
        case _ where screen.hasPrefix("post"): store.showPost = true
        default: break
        }
        #endif
    }

    private struct LiveKey: Hashable {
        var active: Bool
        var signedIn: Bool
    }
}

/// Matches the system launch screen exactly (same colour, same logo,
/// same size), so the hand-off is invisible, then fades into the app.
private struct LaunchSplash: View {
    var fading: Bool
    @State private var revealed = false
    @State private var line = LaunchSplash.lines.randomElement() ?? ""

    /// Campus one-liners — one per launch.
    static let lines = [
        "No more “bhaiya, Katpadi ₹300?”",
        "Splitting the auto so you can afford Gazebo.",
        "Faster than the hostel Wi-Fi. Low bar, we know.",
        "Your 75% attendance is your problem. Your ride isn't.",
        "Outing approved? Ride sorted.",
        "Back before the hostel gate closes. Probably.",
        "Cheaper than a cab. Kinder than FFCS.",
        "5 AM train from Katpadi? Someone's already going.",
        "Split the fare, not the friendship.",
        "Weekend in Chennai, fare split four ways.",
        "Fewer autos haggled. More naps taken.",
        "Find your ride faster than your mess card.",
    ]

    var body: some View {
        ZStack {
            Color("LaunchBackground").ignoresSafeArea()
            Image("LaunchLogo")
                .resizable()
                .frame(width: 200, height: 200)
                .scaleEffect(fading ? 1.15 : 1)
            VStack(spacing: 10) {
                Spacer()
                HStack(spacing: 0) {
                    Text("YELLOW ").foregroundStyle(Color(red: 1, green: 0.84, blue: 0.04))
                    Text("TAG").foregroundStyle(.white)
                }
                .font(.system(size: 26, weight: .heavy, design: .rounded))
                .kerning(1.5)
                Text(line)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.white.opacity(0.7))
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 40)
            }
            .padding(.bottom, 100)
            .opacity(revealed ? 1 : 0)
            .offset(y: revealed ? 0 : 10)
        }
        // The system launch screen centres the logo in the FULL screen
        // (UIImageRespectsSafeAreaInsets = false); match it exactly or
        // the two logos show doubled during the hand-off.
        .ignoresSafeArea()
        .opacity(fading ? 0 : 1)
        .onAppear { withAnimation(.easeOut(duration: 0.35)) { revealed = true } }
    }
}

/// The avatar button that opens your profile — top right of every
/// main screen, like the App Store and Apple Maps.
struct ProfileButton: View {
    @Environment(AppStore.self) private var store
    var size: CGFloat = 36

    var body: some View {
        Button {
            store.requireSignIn { store.showProfile = true }
        } label: {
            Group {
                if store.isSignedIn {
                    AvatarView(name: store.profile?.name, seed: store.myAvatarSeed, size: size)
                } else {
                    Image(systemName: "person.crop.circle.fill")
                        .font(.system(size: size * 0.86))
                        .symbolRenderingMode(.hierarchical)
                        .foregroundStyle(.secondary)
                        .frame(width: size, height: size)
                }
            }
            .frame(width: max(size, DS.touchTarget), height: max(size, DS.touchTarget))
        }
        .buttonStyle(PressableStyle(scale: 0.88, haptic: .tap, shape: AnyShape(Circle())))
        .accessibilityLabel(store.isSignedIn ? "Your profile" : "Sign in")
    }
}
