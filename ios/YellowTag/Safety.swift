import SwiftUI
import UIKit

// MARK: - Shake detection

extension Notification.Name {
    static let ytDeviceShaken = Notification.Name("yt.deviceShaken")
}

extension UIWindow {
    /// Shake the phone anywhere in the app to open the Safety Center.
    open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        if motion == .motionShake {
            NotificationCenter.default.post(name: .ytDeviceShaken, object: nil)
        }
        super.motionEnded(motion, with: event)
    }
}

// MARK: - Safety Center

/// Opened by shaking the phone (or from Account). One place to report
/// someone, get help, or sign this phone out.
struct SafetyCenterView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var reportTarget: ReportTarget?
    @State private var confirmSignOut = false

    /// Everyone you've shared a ride with: hosts of rides you joined and
    /// riders on rides you host.
    private var people: [ReportTarget] {
        var seen = Set<String>()
        var list: [ReportTarget] = []
        for request in store.myRequests {
            if let host = request.ride.host, seen.insert(host.id).inserted {
                list.append(ReportTarget(userId: host.id, name: host.name ?? "Host", seed: host.avatarSeed,
                                         context: "Host · \(request.ride.origin) → \(request.ride.destination)", rideId: request.ride.id))
            }
        }
        for ride in store.hostedRides {
            for request in ride.requests ?? [] {
                guard let id = request.requesterId, seen.insert(id).inserted else { continue }
                list.append(ReportTarget(userId: id, name: request.requester?.name ?? request.userName ?? "Rider",
                                         seed: request.requester?.avatarSeed,
                                         context: "Rider · \(ride.origin) → \(ride.destination)", rideId: ride.id))
            }
        }
        return list
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    VStack(spacing: 8) {
                        Image(systemName: "shield.lefthalf.filled")
                            .font(.system(size: 40, weight: .semibold))
                            .foregroundStyle(Color.brand)
                            .symbolEffect(.bounce, options: .nonRepeating)
                        Text("Safety Center").font(.title2.weight(.bold))
                        Text("Shake your phone anytime to open this.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
                    .listRowBackground(Color.clear)
                }

                Section {
                    Link(destination: URL(string: "tel://112")!) {
                        SettingsRow(icon: "phone.fill", tint: .red, title: "Call Emergency (112)")
                    }
                    if let ride = currentRide {
                        ShareLink(item: "I'm on a Yellow Tag ride: " + RideShare.text(for: ride)) {
                            SettingsRow(icon: "location.fill", tint: .blue, title: "Share My Trip")
                        }
                    }
                } header: {
                    Text("Get help")
                }

                Section {
                    if people.isEmpty {
                        Text("People you ride with will appear here so you can report them.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(people) { person in
                            Button { reportTarget = person } label: {
                                HStack(spacing: 12) {
                                    AvatarView(name: person.name, seed: person.seed, size: 38)
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(person.name).foregroundStyle(.primary)
                                        Text(person.context).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                                    }
                                    Spacer()
                                    Text("Report").font(.subheadline.weight(.semibold)).foregroundStyle(.red)
                                }
                            }
                            .buttonStyle(.pressable(scale: 0.98, haptic: .tap))
                        }
                    }
                } header: {
                    Text("Report someone")
                } footer: {
                    Text("Reports go to the Yellow Tag team. The person isn't told who reported them.")
                }

                Section {
                    Button(role: .destructive) { confirmSignOut = true } label: {
                        SettingsRow(icon: "rectangle.portrait.and.arrow.right", tint: .gray, title: "Force Sign Out of This Phone")
                    }
                    .disabled(!store.isSignedIn)
                } footer: {
                    Text("Use this if someone else has your phone. It ends your session and clears your data from this device.")
                }
            }
            .navigationTitle("Safety")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() }.fontWeight(.semibold) }
            }
            .sheet(item: $reportTarget) { target in
                ReportSheet(target: target)
                    .presentationDetents([.large])
            }
            .alert("Sign out of this phone?", isPresented: $confirmSignOut) {
                Button("Cancel", role: .cancel) {}
                Button("Sign Out", role: .destructive) {
                    Task {
                        await store.signOut()
                        Haptics.play(.heavy)
                        dismiss()
                    }
                }
            } message: {
                Text("Your session ends now and your trips and chats are removed from this device.")
            }
        }
    }

    private var currentRide: Ride? {
        let soon = Date().addingTimeInterval(-3 * 3600)
        let joined = store.myRequests.filter(\.isApproved).map(\.ride)
        return (joined + store.hostedRides).filter { $0.departureTime > soon }.min { $0.departureTime < $1.departureTime }
    }
}

struct ReportTarget: Identifiable, Hashable {
    var id: String { userId + (rideId ?? "") }
    let userId: String
    let name: String
    let seed: String?
    let context: String
    let rideId: String?
}

// MARK: - Report sheet

struct ReportSheet: View {
    var target: ReportTarget

    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var reason: ReportReason?
    @State private var details = ""
    @State private var sending = false
    @State private var error: String?
    @State private var sent = false
    @FocusState private var detailsFocused: Bool

    var body: some View {
        NavigationStack {
            Group {
                if sent {
                    VStack(spacing: 14) {
                        Image(systemName: "checkmark.shield.fill")
                            .font(.system(size: 56, weight: .semibold))
                            .foregroundStyle(.green)
                            .symbolEffect(.bounce, options: .nonRepeating)
                        Text("Report sent").font(.title2.weight(.bold))
                        Text("Thanks for keeping Yellow Tag safe. Our team will review it. If you're in danger, call 112.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 32)
                        Button("Done") { dismiss() }
                            .buttonStyle(.primary)
                            .padding(.horizontal, 40)
                            .padding(.top, 8)
                        if !store.blockedUserIds.contains(target.userId) {
                            Button("Also block \(target.name)") {
                                store.block(target.userId)
                                dismiss()
                            }
                            .buttonStyle(SecondaryButtonStyle(tint: .red, height: 46))
                            .padding(.horizontal, 40)
                        }
                        Text("Blocked people's rides and chats are hidden from you.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    form
                }
            }
            .navigationTitle("Report \(target.name)")
            .navigationBarTitleDisplayMode(.inline)
            #if DEBUG
            .onChange(of: store.tourCue) { _, cue in
                guard let cue else { return }
                switch cue.name {
                case "reportReason":
                    let index = Int(cue.arg ?? "0") ?? 0
                    if ReportReason.allCases.indices.contains(index) {
                        Haptics.play(.selection)
                        withAnimation(DS.snappy) { reason = ReportReason.allCases[index] }
                    }
                case "reportSend": Task { await send() }
                case "reportBlock":
                    store.block(target.userId)
                    dismiss()
                case "reportDone": dismiss()
                default: break
                }
            }
            #endif
            .toolbar {
                if !sent {
                    ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
                }
            }
        }
        .dismissesKeyboardFocus($detailsFocused)
    }

    private var form: some View {
        List {
            Section {
                ForEach(ReportReason.allCases) { option in
                    Button {
                        withAnimation(DS.snappy) { reason = option }
                    } label: {
                        HStack(spacing: 12) {
                            Image(systemName: option.icon)
                                .frame(width: 26)
                                .foregroundStyle(reason == option ? Color.brand : .secondary)
                            Text(option.title).foregroundStyle(.primary)
                            Spacer()
                            if reason == option {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(Color.brand)
                                    .transition(.scale.combined(with: .opacity))
                            }
                        }
                        .frame(minHeight: 34)
                    }
                    .buttonStyle(.pressable(scale: 0.98, haptic: .selection))
                }
            } header: {
                Text("What happened?")
            }

            Section {
                TextField("Add details (optional)", text: $details, axis: .vertical)
                    .lineLimit(3...6)
                    .focused($detailsFocused)
            } footer: {
                Text("\(target.context). Reports are private.")
            }

            if let error {
                Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
            }

            Section {
                Button {
                    Task { await send() }
                } label: {
                    if sending { ProgressView().tint(Color.onBrand) } else { Text("Send Report") }
                }
                .buttonStyle(PrimaryButtonStyle(tint: .red, foreground: .white))
                .disabled(reason == nil || sending)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
        }
    }

    private func send() async {
        guard let reason else { return }
        Keyboard.dismiss()
        sending = true
        error = nil
        do {
            if !store.demoMode {
                try await store.report(userId: target.userId, reason: reason, details: details, rideId: target.rideId)
            } else {
                Feedback.success()
            }
            withAnimation(DS.bouncy) { sent = true }
        } catch {
            self.error = AppStore.message(for: error)
            Feedback.failed()
        }
        sending = false
    }
}
