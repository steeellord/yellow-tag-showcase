import SwiftUI
import UserNotifications

/// Your account, laid out like Apple's: big avatar, name and email,
/// then grouped settings rows with coloured icon tiles.
struct ProfileView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @AppStorage(AppearancePref.key) private var appearance = AppearancePref.system.rawValue
    @AppStorage(FeedbackPrefs.soundsKey) private var soundsOn = true
    @AppStorage(FeedbackPrefs.hapticsKey) private var hapticsOn = true
    @AppStorage(NotificationManager.enabledKey) private var notificationsOn = true

    @State private var showSignOut = false
    @State private var notificationsDenied = false
    @State private var showAvatars = false
    @State private var confirmDelete = false
    @State private var deleting = false
    @State private var deleteError: String?

    var body: some View {
        NavigationStack {
            List {
                header
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())

                if let user = store.profile {
                    Section {
                        statsRow(user)
                    }
                }

                Section {
                    NavigationLink {
                        AvatarPickerView()
                    } label: {
                        SettingsRow(icon: "face.smiling.inverse", tint: .orange, title: "Avatar")
                    }
                    if let user = store.profile {
                        NavigationLink {
                            EditProfileView(user: user)
                        } label: {
                            SettingsRow(icon: "person.text.rectangle.fill", tint: .blue, title: "Personal Information")
                        }
                    }
                }

                Section {
                    Picker(selection: $appearance) {
                        ForEach(AppearancePref.allCases) { pref in
                            Text(pref.title).tag(pref.rawValue)
                        }
                    } label: {
                        SettingsRow(icon: "circle.lefthalf.filled", tint: .indigo, title: "Appearance")
                    }
                    .pickerStyle(.menu)
                    .onChange(of: appearance) { _, _ in Haptics.play(.selection) }

                    Toggle(isOn: $notificationsOn) {
                        SettingsRow(icon: "bell.badge.fill", tint: .red, title: "Notifications",
                                    subtitle: notificationsDenied ? "Turned off in iOS Settings" : nil)
                    }
                    .onChange(of: notificationsOn) { _, on in
                        Haptics.play(.selection)
                        if on { Task { notificationsDenied = !(await NotificationManager.requestPermission()) } }
                    }
                    Toggle(isOn: $soundsOn) {
                        SettingsRow(icon: "speaker.wave.2.fill", tint: .pink, title: "Sounds")
                    }
                    .onChange(of: soundsOn) { _, on in if on { Sound.play(.success) } }
                    Toggle(isOn: $hapticsOn) {
                        SettingsRow(icon: "iphone.radiowaves.left.and.right", tint: .teal, title: "Haptics")
                    }
                    .onChange(of: hapticsOn) { _, on in if on { Haptics.play(.rigid) } }
                } header: {
                    Text("Preferences")
                }
                .tint(Color.brandFill)

                if store.profile?.isAdmin == true {
                    adminSection
                }

                Section {
                    Button { store.showSafety = true } label: {
                        SettingsRow(icon: "shield.lefthalf.filled", tint: .green, title: "Safety Center", subtitle: "Or shake your phone")
                    }
                    NavigationLink { LegalView(document: .terms) } label: {
                        SettingsRow(icon: "doc.text.fill", tint: .gray, title: "Terms of Service")
                    }
                    NavigationLink { LegalView(document: .privacy) } label: {
                        SettingsRow(icon: "hand.raised.fill", tint: .blue, title: "Privacy Policy")
                    }
                    NavigationLink { LegalView(document: .guidelines) } label: {
                        SettingsRow(icon: "person.3.fill", tint: .teal, title: "Community Guidelines")
                    }
                } footer: {
                    Text(versionText)
                        .frame(maxWidth: .infinity)
                        .padding(.top, 12)
                }

                Section {
                    Button(role: .destructive) {
                        showSignOut = true
                    } label: {
                        Text("Sign Out")
                            .frame(maxWidth: .infinity, minHeight: 30)
                    }
                    .buttonStyle(.pressable(scale: 0.98, haptic: .heavy))
                    Button(role: .destructive) {
                        confirmDelete = true
                    } label: {
                        HStack {
                            Spacer()
                            if deleting { ProgressView() } else { Text("Delete Account").font(.subheadline) }
                            Spacer()
                        }
                    }
                    .disabled(deleting)
                } footer: {
                    if let deleteError { Text(deleteError).foregroundStyle(.red) }
                }
            }
            .listStyle(.insetGrouped)
            .listSectionSpacing(.compact)
            .refreshable {
                Haptics.play(.refresh)
                await store.loadProfile()
                if store.profile?.isAdmin == true { await store.loadAdminStats() }
            }
            .navigationDestination(isPresented: $showAvatars) { AvatarPickerView() }
            #if DEBUG
            .onChange(of: store.tourCue) { _, cue in
                guard let cue else { return }
                switch cue.name {
                case "profileAvatars": showAvatars = true
                case "profileBack": showAvatars = false
                case "appearance":
                    withAnimation(.easeInOut(duration: 0.5)) { appearance = cue.arg ?? AppearancePref.system.rawValue }
                case "profileDone": dismiss()
                default: break
                }
            }
            #endif
            .navigationTitle("Account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }.fontWeight(.semibold)
                }
            }
            .alert("Delete your account?", isPresented: $confirmDelete) {
                Button("Cancel", role: .cancel) {}
                Button("Delete Forever", role: .destructive) {
                    Task {
                        deleting = true
                        do {
                            try await YellowTagAPI.shared.deleteAccount()
                            await store.signOut()
                            dismiss()
                        } catch {
                            deleteError = AppStore.message(for: error)
                            Feedback.failed()
                        }
                        deleting = false
                    }
                }
            } message: {
                Text("Your profile, rides, requests and chats are permanently removed. This can't be undone.")
            }
            .alert("Sign out of Yellow Tag?", isPresented: $showSignOut) {
                Button("Cancel", role: .cancel) {}
                Button("Sign Out", role: .destructive) {
                    Task {
                        await store.signOut()
                        dismiss()
                    }
                }
            } message: {
                Text("You'll need to sign in again to post rides or chat.")
            }
        }
        .task {
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("avatars") { showAvatars = true }
            #endif
            await store.loadProfile()
            let settings = await UNUserNotificationCenter.current().notificationSettings()
            notificationsDenied = settings.authorizationStatus == .denied
        }
    }

    // MARK: Header

    private var header: some View {
        VStack(spacing: 10) {
            if store.profile == nil && store.profileLoading {
                SkeletonProfileHeader()
            } else {
                Button {
                    showAvatars = true
                } label: {
                    AvatarView(name: store.profile?.name, seed: store.myAvatarSeed, size: 96)
                        .overlay(alignment: .bottom) {
                            Text("EDIT")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundStyle(.white)
                                .frame(width: 96, height: 22)
                                .background(.black.opacity(0.45))
                        }
                        .clipShape(.circle)
                        .overlay {
                            if store.isAdmin {
                                Circle().strokeBorder(
                                    AngularGradient(colors: [Color(red: 1, green: 0.84, blue: 0.3), Color(red: 0.85, green: 0.6, blue: 0.1), Color(red: 1, green: 0.9, blue: 0.5), Color(red: 1, green: 0.84, blue: 0.3)], center: .center),
                                    lineWidth: 3.5)
                                    .padding(-5)
                            }
                        }
                        .overlay(alignment: .top) {
                            if store.isAdmin {
                                Image(systemName: "crown.fill")
                                    .font(.system(size: 20, weight: .bold))
                                    .foregroundStyle(Color(red: 1, green: 0.8, blue: 0.2))
                                    .shadow(color: .black.opacity(0.25), radius: 2, y: 1)
                                    .offset(y: -20)
                            }
                        }
                        .shadow(color: .black.opacity(0.12), radius: 12, y: 6)
                }
                .buttonStyle(PressableStyle(scale: 0.94, haptic: .tap, shape: AnyShape(Circle())))
                .accessibilityLabel("Change avatar")

                VStack(spacing: 4) {
                    HStack(spacing: 6) {
                        Text(store.profile?.name ?? "Your Account")
                            .font(.title2.weight(.bold))
                            .lineLimit(1)
                        if store.profile?.isStudent == true {
                            Image(systemName: "checkmark.seal.fill").foregroundStyle(Color.brand)
                        }
                    }
                    if let email = store.profile?.email {
                        Text(email)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                            .truncationMode(.middle)
                    }
                    if store.profile?.isAdmin == true {
                        StatusPill(text: "Admin", color: .orange).padding(.top, 2)
                    }
                }
            }
            if let error = store.profileError, store.profile == nil {
                ErrorStateView(message: error) { Task { await store.loadProfile() } }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, store.isAdmin ? 30 : 8)
        .padding(.bottom, 12)
    }

    private func statsRow(_ user: ProfileUser) -> some View {
        HStack(spacing: 0) {
            stat("\(user.ridesHosted ?? 0)", "Hosted")
            Divider().frame(height: 36)
            stat("\(user.ridesJoined ?? 0)", "Joined")
            Divider().frame(height: 36)
            VStack(spacing: 4) {
                TrustRing(score: user.trustScore, size: 38)
                Text("Trust").font(.caption).foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
        }
        .padding(.vertical, 6)
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(value)
                .font(.system(.title2, design: .rounded).weight(.bold))
                .monospacedDigit()
                .contentTransition(.numericText())
            Text(label).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    // MARK: Admin

    private var adminSection: some View {
        Section {
            if let stats = store.adminStats {
                HStack(spacing: 0) {
                    adminStat("\(stats.totalUsers)", "Users")
                    adminStat("\(stats.activeRides)", "Active")
                    adminStat("\(stats.totalMessages)", "Messages")
                    adminStat("\(stats.totalReports)", "Reports")
                }
                .padding(.vertical, 4)
            } else if let error = store.adminStatsError {
                Text(error).font(.subheadline).foregroundStyle(.secondary)
            }
            NavigationLink {
                AdminReportsView()
            } label: {
                SettingsRow(icon: "exclamationmark.bubble.fill", tint: .red, title: "Reports",
                            subtitle: store.reports.isEmpty ? nil : "\(store.reports.count) recent")
            }
            adminToggle("PAUSE_NEW_RIDES", title: "Pause New Rides", icon: "pause.circle.fill", tint: .orange)
            adminToggle("DISABLE_CHAT", title: "Turn Off Chat", icon: "bubble.left.and.exclamationmark.bubble.right.fill", tint: .purple)
            adminToggle("MAINTENANCE_MODE", title: "Maintenance Mode", icon: "wrench.and.screwdriver.fill", tint: .gray)
            Button {
                Task { await store.seedTestRides() }
            } label: {
                HStack {
                    SettingsRow(icon: "wand.and.stars", tint: .indigo, title: "Post 15 Test Rides")
                    if store.seedInProgress { Spacer(); ProgressView() }
                }
            }
            .buttonStyle(.pressable(scale: 0.98, haptic: .rigid))
            .disabled(store.seedInProgress)
            if let result = store.seedResult {
                Text(result).font(.footnote).foregroundStyle(.secondary)
            }
        } header: {
            Label("Admin", systemImage: "crown.fill")
        } footer: {
            Text("Switches apply to everyone instantly — app and website.")
        }
        .task {
            await store.loadAdminStats()
            await store.loadAdminControls()
        }
    }

    private func adminStat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(value).font(.headline.monospacedDigit())
            Text(label).font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private func adminToggle(_ key: String, title: String, icon: String, tint: Color) -> some View {
        Toggle(isOn: Binding(
            get: { store.systemSettings[key] == "true" },
            set: { on in
                Haptics.play(on ? .warning : .selection)
                Task { try? await store.setSystemFlag(key, on) }
            }
        )) {
            SettingsRow(icon: icon, tint: tint, title: title)
        }
        .tint(.orange)
    }

    private var versionText: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? "1.0"
        let build = info?["CFBundleVersion"] as? String ?? "1"
        return "Yellow Tag \(version) (\(build))\nShare the ride. Split the fare."
    }
}

/// A Settings-style row: coloured rounded icon tile + title.
struct SettingsRow: View {
    var icon: String
    var tint: Color
    var title: String
    var subtitle: String? = nil
    var showsChevron = false

    var body: some View {
        HStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 30, height: 30)
                .background(tint.gradient, in: .rect(cornerRadius: 8, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(title).foregroundStyle(.primary)
                if let subtitle {
                    Text(subtitle).font(.caption).foregroundStyle(.secondary)
                }
            }
            if showsChevron {
                Spacer()
                Image(systemName: "arrow.up.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
            }
        }
        .contentShape(.rect)
    }
}

// MARK: - Edit profile

struct EditProfileView: View {
    var user: ProfileUser

    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var name: String
    @State private var dept: String
    @State private var year: String
    @State private var phone: String
    @State private var registrationNumber: String
    @State private var gender: String
    @State private var saving = false
    @State private var saveError: String?
    @FocusState private var focused: Bool

    init(user: ProfileUser) {
        self.user = user
        _name = State(initialValue: user.name ?? "")
        _dept = State(initialValue: user.dept ?? "")
        _year = State(initialValue: user.year ?? "")
        _phone = State(initialValue: user.phone ?? "")
        _registrationNumber = State(initialValue: user.registrationNumber ?? "")
        _gender = State(initialValue: user.gender ?? "PREFER_NOT_TO_SAY")
    }

    var body: some View {
        Form {
            Section("Name") {
                TextField("Full name", text: $name)
                    .textContentType(.name)
                    .focused($focused)
            }
            Section("College") {
                TextField("Department", text: $dept).focused($focused)
                TextField("Year", text: $year).focused($focused)
                TextField("Registration number", text: $registrationNumber)
                    .textInputAutocapitalization(.characters)
                    .focused($focused)
            }
            Section {
                TextField("10-digit mobile", text: $phone)
                    .keyboardType(.phonePad)
                    .textContentType(.telephoneNumber)
                    .focused($focused)
            } header: {
                Text("Phone")
            } footer: {
                Text("Only shared with people on your rides.")
            }
            Section {
                Picker("Gender", selection: $gender) {
                    Text("Male").tag("MALE")
                    Text("Female").tag("FEMALE")
                    Text("Other").tag("OTHER")
                    Text("Prefer not to say").tag("PREFER_NOT_TO_SAY")
                }
            } footer: {
                Text("Used only for “same gender” rides.")
            }
            if let saveError {
                Section {
                    Label(saveError, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                        .font(.subheadline)
                }
            }
        }
        .navigationTitle("Personal Information")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if saving {
                    ProgressView()
                } else {
                    Button("Save") { Task { await save() } }
                        .fontWeight(.semibold)
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .dismissesKeyboardFocus($focused)
        .onDisappear { Keyboard.dismiss() }
    }

    private func clean(_ value: String) -> String? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private func save() async {
        Keyboard.dismiss()
        guard !saving else { return }
        saving = true
        saveError = nil
        let input = UpdateProfileInput(
            name: clean(name),
            dept: clean(dept),
            year: clean(year),
            phone: clean(phone),
            gender: gender,
            registrationNumber: clean(registrationNumber)
        )
        do {
            let updated = try await YellowTagAPI.shared.updateProfile(input)
            store.profile = updated
            Feedback.success()
            dismiss()
        } catch {
            saveError = AppStore.message(for: error)
            Feedback.failed()
        }
        saving = false
    }
}

// MARK: - Legal

struct LegalView: View {
    enum Document: String, Identifiable { case terms, privacy, guidelines; var id: String { rawValue } }
    var document: Document

    private var title: String {
        switch document {
        case .terms: return "Terms of Service"
        case .privacy: return "Privacy Policy"
        case .guidelines: return "Community Guidelines"
        }
    }

    private var sections: [(String, String)] {
        switch document {
        case .terms:
            return [
                ("What Yellow Tag is", "Yellow Tag helps students share rides and split the cost. We connect people; we are not a taxi operator, and we don't employ drivers. Each ride is an arrangement between the people on it."),
                ("Who can use it", "You must be at least 18, use your real name and details, and keep your account to yourself. One account per person."),
                ("Posting and joining rides", "Post only rides you're really taking, at the time you say. The total cost you enter is split equally between everyone on the ride, including you. Requesting a seat reserves it until the host decides; cancel early if your plans change."),
                ("Payments", "Riders pay their share directly to the host (cash or UPI). Yellow Tag doesn't handle money and isn't responsible for payments between users."),
                ("Behaviour", "Be respectful, punctual and safe. Harassment, discrimination, fake profiles, misrepresenting your gender for gender-restricted rides, spam and illegal activity are not allowed and can lead to suspension or a permanent ban."),
                ("Safety", "Check the route and the people before you travel, share your trip with someone you trust, and use the Safety Center (shake your phone) to report problems. In an emergency, call 112."),
                ("Liability", "Yellow Tag is provided as is. To the extent the law allows, we aren't liable for what happens during rides arranged through the app. You travel at your own risk and responsibility."),
                ("Changes", "We may update these terms. If we make important changes we'll tell you in the app. Continuing to use Yellow Tag means you accept the updated terms."),
            ]
        case .privacy:
            return [
                ("What we collect", "Your name, email, phone (optional), college details you choose to add, rides you post or join, and messages you send in the app. Your location is used on your phone to show you on the map and is not stored on our servers."),
                ("How we use it", "To run the service: show rides, match riders with hosts, deliver messages and notifications, keep the community safe, and prevent abuse."),
                ("Who sees what", "Other users see your name, avatar, trust score and the rides you post. Your phone number is only shared with people on your ride. We never sell your data."),
                ("Security", "Data is sent over encrypted connections and stored with access controls. Sign-in is handled by Clerk; we never see your Google password."),
                ("Your choices", "Edit your details any time in Personal Information, turn notifications off in Account, or ask us to delete your account and data."),
                ("Contact", "Questions about privacy? Reach us through the website."),
            ]
        case .guidelines:
            return [
                ("Be real", "Real name, real photo or avatar, real gender. Gender-restricted rides exist for safety — misusing them gets you banned."),
                ("Be on time", "Show up when you said. If plans change, cancel or withdraw early so others can take the seat."),
                ("Be fair", "Split the cost exactly as shown. No surprise charges."),
                ("Be kind", "No harassment, hate, or unwanted contact. Keep chats about the ride."),
                ("Be safe", "Follow traffic rules, wear seatbelts and helmets. If something feels wrong, shake your phone to report it, and call 112 in an emergency."),
            ]
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("Last updated 16 November 2026")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                ForEach(sections, id: \.0) { heading, text in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(heading).font(.headline)
                        Text(text).font(.body).foregroundStyle(.secondary)
                    }
                }
            }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }
}

// MARK: - Admin reports

struct AdminReportsView: View {
    @Environment(AppStore.self) private var store
    @State private var busy: String?
    @State private var message: String?

    var body: some View {
        List {
            if let message {
                Section { Text(message).font(.subheadline).foregroundStyle(.secondary) }
            }
            if store.reports.isEmpty {
                ContentUnavailableView("No reports", systemImage: "checkmark.shield", description: Text("Reports from riders show up here."))
            }
            ForEach(store.reports) { report in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(reasonTitle(report.reason)).font(.headline)
                        Spacer()
                        Text(report.createdAt.relativeLabel).font(.caption).foregroundStyle(.secondary)
                    }
                    Text("\(report.reporter?.name ?? "Someone") reported \(report.reportedUser?.name ?? report.reportedUser?.email ?? "a user")")
                        .font(.subheadline)
                    if let details = reportDetails(report.reason) {
                        Text(details).font(.footnote).foregroundStyle(.secondary).lineLimit(4)
                    }
                    if busy == report.id { ProgressView() }
                }
                .padding(.vertical, 4)
                .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                    if let id = report.reportedUser?.id {
                        Button(role: .destructive) { act(report, id, "BAN", true, "Banned") } label: { Label("Ban", systemImage: "nosign") }
                        Button { act(report, id, "FORCE_LOGOUT", nil, "Signed out") } label: { Label("Sign Out", systemImage: "rectangle.portrait.and.arrow.right") }
                            .tint(.orange)
                    }
                }
                .contextMenu {
                    if let id = report.reportedUser?.id {
                        Button(role: .destructive) { act(report, id, "BAN", true, "Banned") } label: { Label("Ban User", systemImage: "nosign") }
                        Button { act(report, id, "BAN", false, "Unbanned") } label: { Label("Unban User", systemImage: "checkmark.circle") }
                        Button { act(report, id, "FORCE_LOGOUT", nil, "Signed out everywhere") } label: { Label("Force Sign Out", systemImage: "rectangle.portrait.and.arrow.right") }
                    }
                }
            }
        }
        .navigationTitle("Reports")
        .refreshable {
            Haptics.play(.refresh)
            await store.loadAdminControls()
        }
        .task { await store.loadAdminControls() }
    }

    private func reasonTitle(_ raw: String) -> String {
        let code = raw.split(separator: "|").first.map { String($0).trimmingCharacters(in: .whitespaces) } ?? raw
        return ReportReason(rawValue: code)?.title ?? code.capitalized
    }

    private func reportDetails(_ raw: String) -> String? {
        let parts = raw.split(separator: "|").dropFirst().map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.hasPrefix("ride:") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    private func act(_ report: AdminReport, _ userId: String, _ action: String, _ value: Bool?, _ done: String) {
        busy = report.id
        Task {
            do {
                try await store.adminAction(userId: userId, action: action, value: value)
                message = "\(done): \(report.reportedUser?.name ?? "user")"
            } catch {
                message = AppStore.message(for: error)
                Feedback.failed()
            }
            busy = nil
        }
    }
}
