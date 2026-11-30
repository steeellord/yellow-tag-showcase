import SwiftUI
import UIKit

/// Trips: what you're hosting, what you've joined, and who's asking to
/// join you — as ticket cards, upcoming first, past folded away.
struct TripsView: View {
    @Environment(AppStore.self) private var store

    @State private var segment: Segment = .hosting
    @State private var selectedRide: Ride?
    @State private var actionError: String?
    @State private var busyId: String?
    @State private var rideToCancel: Ride?
    @State private var requestToWithdraw: MyRequest?
    @State private var showPast = false
    @State private var requestsMode = 0   // 0 received, 1 sent
    @State private var joinedMode = 0     // 0 my riders, 1 rides I joined
    @State private var pingNotes: [String: String] = [:]

    enum Segment: String, CaseIterable, Identifiable {
        case hosting = "Hosting", joined = "Joined", requests = "Requests"
        var id: String { rawValue }
    }

    var body: some View {
        NavigationStack {
            Group {
                if !store.isSignedIn {
                    ScrollView {
                        EmptyStateView(
                            icon: "car.2.fill",
                            title: "Your trips live here",
                            message: "Sign in to see rides you host, rides you've joined and every request.",
                            actionLabel: "Sign In",
                            action: { store.showSignIn = true }
                        )
                        .padding(.top, 60)
                    }
                } else {
                    content
                }
            }
            .background(Color(.systemGroupedBackground))
            .navigationTitle("Trips")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { ProfileButton(size: 34) }
            }
        }
        .sheet(item: $selectedRide) { ride in
            RideDetailSheet(ride: ride)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .alert("Cancel this ride?", isPresented: Binding(get: { rideToCancel != nil }, set: { if !$0 { rideToCancel = nil } }), presenting: rideToCancel) { ride in
            Button("Cancel Ride", role: .destructive) { Task { await cancel(ride) } }
            Button("Keep Ride", role: .cancel) {}
        } message: { ride in
            Text("\(ride.origin) → \(ride.destination), \(ride.departureTime.shortDayTime). Riders who asked to join lose their seat.")
        }
        .alert(requestToWithdraw?.isApproved == true ? "Leave this ride?" : "Withdraw request?", isPresented: Binding(get: { requestToWithdraw != nil }, set: { if !$0 { requestToWithdraw = nil } }), presenting: requestToWithdraw) { request in
            Button(request.isApproved ? "Leave Ride" : "Withdraw", role: .destructive) { Task { await withdraw(request) } }
            Button("Keep", role: .cancel) {}
        } message: { request in
            Text(request.isApproved
                 ? "You'll give up your confirmed seat on \(request.ride.origin) → \(request.ride.destination)."
                 : "Your request for \(request.ride.origin) → \(request.ride.destination) will be withdrawn.")
        }
        .task {
            #if DEBUG
            let args = ProcessInfo.processInfo.arguments
            if args.contains("tripsJoined") { segment = .joined }
            if args.contains("tripsRequests") { segment = .requests }
            if args.contains("tripsSent") { segment = .requests; requestsMode = 1 }
            #endif
            await store.loadMyRides()
        }
        .onChange(of: segment) { _, _ in showPast = false }
        #if DEBUG
        .onChange(of: store.tourCue) { _, cue in
            guard let cue else { return }
            switch cue.name {
            case "tripsSegment":
                if let s = Segment(rawValue: cue.arg ?? "") { withAnimation(DS.spring) { segment = s } }
            case "tripsJoinedMode": withAnimation(DS.spring) { joinedMode = Int(cue.arg ?? "0") ?? 0 }
            case "tripsRequestsMode": withAnimation(DS.spring) { requestsMode = Int(cue.arg ?? "0") ?? 0 }
            case "tripsApprove":
                if let item = store.incomingRequests.first { Task { await manage(item.request, approve: true) } }
            case "tripsOpenHosted":
                selectedRide = store.hostedRides.first
            case "tripsLeave": requestToWithdraw = store.myRequests.first(where: \.isApproved)
            case "tripsKeep": requestToWithdraw = nil
            case "tripsChat":
                if let ride = store.myRequests.first(where: \.isApproved)?.ride ?? store.hostedRides.first {
                    Task { try? await store.openRideChat(for: ride) }
                }
            case "tripsCloseRide": selectedRide = nil
            case "tripsReset": selectedRide = nil; requestToWithdraw = nil; segment = .hosting; joinedMode = 0; requestsMode = 0
            default: break
            }
        }
        #endif
    }

    // MARK: Content

    private var content: some View {
        List {
            Section {
                Picker("Trips", selection: $segment) {
                    ForEach(Segment.allCases) { s in
                        Text(label(for: s)).tag(s)
                    }
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 4, trailing: 16))
                .sensoryFeedback(.selection, trigger: segment)
            }

            if let actionError {
                Section {
                    Label(actionError, systemImage: "exclamationmark.triangle.fill")
                        .font(.subheadline)
                        .foregroundStyle(.red)
                        .listRowBackground(Color.red.opacity(0.08))
                }
            }

            if store.tripsLoading && store.hostedRides.isEmpty && store.myRequests.isEmpty {
                ForEach(0..<3, id: \.self) { _ in
                    RideCardSkeleton().cardRow()
                }
            } else if let error = store.tripsError, store.hostedRides.isEmpty && store.myRequests.isEmpty && !store.tripsLoadedOnce {
                ErrorStateView(message: error) { Task { await store.loadMyRides() } }
                    .cardRow()
            } else {
                switch segment {
                case .hosting: hosting
                case .joined: joined
                case .requests: requests
                }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .listSectionSpacing(8)
        .refreshable {
            Haptics.play(.refresh)
            await store.loadMyRides()
        }
        .animation(DS.spring, value: segment)
    }

    private func label(for segment: Segment) -> String {
        if segment == .requests, !store.incomingRequests.isEmpty {
            return "Requests (\(store.incomingRequests.count))"
        }
        return segment.rawValue
    }

    private func split<T>(_ items: [T], date: (T) -> Date) -> (upcoming: [T], past: [T]) {
        let cutoff = Date().addingTimeInterval(-3600)
        let upcoming = items.filter { date($0) >= cutoff }.sorted { date($0) < date($1) }
        let past = items.filter { date($0) < cutoff }.sorted { date($0) > date($1) }
        return (upcoming, past)
    }

    // MARK: Hosting

    @ViewBuilder
    private var hosting: some View {
        let groups = split(store.hostedRides) { $0.departureTime }
        if store.hostedRides.isEmpty {
            EmptyStateView(
                icon: "steeringwheel",
                title: "You're not hosting yet",
                message: "Post a ride and split the cost with people heading the same way.",
                actionLabel: "Host a Ride",
                action: { store.showPost = true }
            )
            .cardRow()
        } else {
            if !store.incomingRequests.isEmpty {
                Button {
                    segment = .requests
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: "bell.badge.fill")
                            .symbolRenderingMode(.multicolor)
                        Text("\(store.incomingRequests.count) request\(store.incomingRequests.count == 1 ? "" : "s") waiting for you")
                            .font(.subheadline.weight(.semibold))
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.bold)).foregroundStyle(.secondary)
                    }
                    .padding(14)
                    .background(Color.brandWash, in: .rect(cornerRadius: DS.radiusMedium, style: .continuous))
                }
                .buttonStyle(.pressable(scale: 0.98, haptic: .tap))
                .cardRow()
            }
            ForEach(groups.upcoming) { ride in
                hostedTicket(ride)
            }
            if !groups.past.isEmpty {
                pastToggle(count: groups.past.count)
                if showPast {
                    ForEach(groups.past) { ride in hostedTicket(ride).opacity(0.65) }
                }
            }
        }
    }

    private func hostedTicket(_ ride: Ride) -> some View {
        let pending = (ride.requests ?? []).filter(\.isPending).count
        return Button { selectedRide = ride } label: {
            TicketCard(date: ride.departureTime) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack {
                        StatusPill(text: ride.isOpen ? "Open" : ride.status.capitalized, color: ride.isOpen ? .green : .secondary)
                        if pending > 0 { StatusPill(text: "\(pending) waiting", color: .orange) }
                        Spacer()
                        if busyId == ride.id { ProgressView() }
                    }
                    JourneyStrip(origin: ride.origin, destination: ride.destination)
                    HStack {
                        Label(ride.departureTime.timeLabel, systemImage: "clock")
                        Text("·")
                        Text("\(ride.seatsTaken)/\(ride.seats) booked")
                        Spacer()
                        if let price = ride.memberPrice ?? ride.viewerPrice {
                            Text(price.rupees).fontWeight(.bold).foregroundStyle(.primary)
                        }
                    }
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
            }
        }
        .buttonStyle(.pressable(scale: 0.98, haptic: .soft))
        .overlay(alignment: .bottomTrailing) {
            if (ride.requests ?? []).contains(where: \.isApproved), ride.departureTime > Date().addingTimeInterval(-86_400) {
                Button {
                    Task {
                        do { try await store.openRideChat(for: ride) }
                        catch { actionError = AppStore.message(for: error); Feedback.failed() }
                    }
                } label: {
                    Image(systemName: "bubble.left.and.bubble.right.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color.onBrand)
                        .frame(width: 40, height: 40)
                        .background(Color.brandFill, in: .circle)
                }
                .buttonStyle(PressableStyle(scale: 0.88, haptic: .rigid, shape: AnyShape(Circle())))
                .padding(10)
                .padding(.bottom, 26)
                .accessibilityLabel("Ride chat")
            }
        }
        .cardRow()
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if ride.isOpen {
                Button(role: .destructive) { rideToCancel = ride } label: { Label("Cancel", systemImage: "xmark.circle") }
            }
        }
        .swipeActions(edge: .leading) {
            Button { store.postAgain(ride) } label: { Label("Post Again", systemImage: "arrow.clockwise") }
                .tint(Color.brandFill)
        }
        .contextMenu {
            Button { store.postAgain(ride) } label: { Label("Post Again", systemImage: "arrow.clockwise") }
            ShareLink(item: RideShare.text(for: ride)) { Label("Share", systemImage: "square.and.arrow.up") }
            if ride.isOpen {
                Button(role: .destructive) { rideToCancel = ride } label: { Label("Cancel Ride", systemImage: "xmark.circle") }
            }
        }
    }

    // MARK: Joined

    /// Everyone approved onto rides I host.
    private var myRiders: [(ride: Ride, request: RideRequest)] {
        store.hostedRides
            .flatMap { ride in (ride.requests ?? []).filter(\.isApproved).map { (ride, $0) } }
            .sorted { $0.ride.departureTime < $1.ride.departureTime }
    }

    @ViewBuilder
    private var joined: some View {
        GlassSwitch(options: ["My riders", "Rides I joined"], selection: $joinedMode)
            .cardRow()
        if joinedMode == 0 {
            if myRiders.isEmpty {
                EmptyStateView(icon: "person.2.fill", title: "No riders yet",
                               message: "When you approve someone on a ride you host, they show up here — with their boarding OTP and a group chat.")
                    .cardRow()
            } else {
                ForEach(myRiders, id: \.request.id) { item in riderCard(ride: item.ride, request: item.request) }
            }
        } else {
            joinedRides
        }
    }

    private func riderCard(ride: Ride, request: RideRequest) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                AvatarView(name: request.requester?.name ?? request.userName, seed: request.requester?.avatarSeed, size: 46)
                VStack(alignment: .leading, spacing: 2) {
                    Text(request.requester?.name ?? request.userName ?? "Rider").font(.headline).lineLimit(1)
                    Text("\(request.seats) seat\(request.seats == 1 ? "" : "s") · \(ride.departureTime.dayLabel), \(ride.departureTime.timeLabel)")
                        .font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                if let otp = request.otp {
                    VStack(spacing: 0) {
                        Text("OTP").font(.caption2.weight(.bold)).foregroundStyle(.secondary)
                        Text(otp).font(.headline.monospacedDigit())
                    }
                }
            }
            JourneyStrip(origin: ride.origin, destination: ride.destination)
            chatButton(for: ride)
        }
        .padding(16)
        .surfaceCard()
        .cardRow()
    }

    private func chatButton(for ride: Ride) -> some View {
        Button {
            Task {
                do { try await store.openRideChat(for: ride) }
                catch { actionError = AppStore.message(for: error); Feedback.failed() }
            }
        } label: {
            HStack(spacing: 8) {
                if store.openingChatForRide == ride.id { ProgressView().tint(Color.onBrand) } else { Image(systemName: "bubble.left.and.bubble.right.fill") }
                Text("Ride Chat")
            }
        }
        .buttonStyle(PrimaryButtonStyle(height: 44))
    }

    @ViewBuilder
    private var joinedRides: some View {
        let active = store.myRequests.filter { $0.isApproved }
        let groups = split(active) { $0.ride.departureTime }
        if active.isEmpty {
            EmptyStateView(
                icon: "ticket.fill",
                title: "No joined rides",
                message: "Rides you're confirmed on show up here with your boarding OTP and the ride chat. Pending requests are under Requests › Sent.",
                actionLabel: nil,
                action: nil
            )
            .cardRow()
        } else {
            ForEach(groups.upcoming) { request in joinedTicket(request) }
            if !groups.past.isEmpty {
                pastToggle(count: groups.past.count)
                if showPast {
                    ForEach(groups.past) { request in joinedTicket(request).opacity(0.65) }
                }
            }
        }
    }

    private func joinedTicket(_ request: MyRequest) -> some View {
        let ride = request.ride
        return VStack(spacing: 10) {
            Button { selectedRide = ride } label: {
                TicketCard(date: ride.departureTime) {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            StatusPill(text: request.isApproved ? "Confirmed" : request.isPending ? "Waiting for host" : request.status.capitalized,
                                       color: request.isApproved ? .green : request.isPending ? .orange : .secondary)
                            Spacer()
                            if busyId == request.id { ProgressView() }
                        }
                        JourneyStrip(origin: ride.origin, destination: ride.destination)
                        HStack {
                            Label(ride.departureTime.timeLabel, systemImage: "clock")
                            Text("·")
                            Text("\(request.seats) seat\(request.seats == 1 ? "" : "s")")
                            Spacer()
                            // Seats are reserved on request, so you already
                            // count in the split: show the member price.
                            if let price = ride.memberPrice ?? ride.viewerPrice {
                                Text(price.rupees).fontWeight(.bold).foregroundStyle(.primary)
                            }
                        }
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    }
                }
            }
            .buttonStyle(.pressable(scale: 0.98, haptic: .soft))
            if request.isApproved, let otp = request.otp {
                OtpCard(otp: otp)
            }
            if request.isApproved, ride.departureTime > Date().addingTimeInterval(-86_400) {
                HStack(spacing: 10) {
                    if ride.departureTime > Date() {
                        Button { requestToWithdraw = request } label: { Text("Leave Ride") }
                            .buttonStyle(SecondaryButtonStyle(tint: .red, height: 44))
                            .frame(maxWidth: 140)
                    }
                    chatButton(for: ride)
                }
            }
        }
        .cardRow()
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            if request.isPending || request.isApproved {
                Button(role: .destructive) { requestToWithdraw = request } label: {
                    Label(request.isApproved ? "Leave" : "Withdraw", systemImage: "xmark")
                }
            }
        }
    }

    // MARK: Requests

    @ViewBuilder
    private var requests: some View {
        GlassSwitch(options: ["Received (\(store.incomingRequests.count))", "Sent (\(store.myRequests.filter(\.isPending).count))"], selection: $requestsMode)
            .cardRow()
        if requestsMode == 0 { receivedRequests } else { sentRequests }
    }

    @ViewBuilder
    private var sentRequests: some View {
        let sent = store.myRequests.filter(\.isPending).sorted { $0.ride.departureTime < $1.ride.departureTime }
        if sent.isEmpty {
            EmptyStateView(icon: "paperplane.fill", title: "No pending requests",
                           message: "Requests you send wait here until the host answers. You can remind the host or withdraw.")
                .cardRow()
        } else {
            ForEach(sent) { request in
                VStack(alignment: .leading, spacing: 12) {
                    Button { selectedRide = request.ride } label: {
                        TicketCard(date: request.ride.departureTime) {
                            VStack(alignment: .leading, spacing: 10) {
                                StatusPill(text: "Waiting for host", color: .orange)
                                JourneyStrip(origin: request.ride.origin, destination: request.ride.destination)
                                HStack {
                                    TrustLine(host: request.ride.host, size: 22)
                                    Spacer()
                                    Text(request.ride.departureTime.timeLabel).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                    .buttonStyle(.pressable(scale: 0.98, haptic: .soft))
                    HStack(spacing: 10) {
                        Button { requestToWithdraw = request } label: { Text("Withdraw") }
                            .buttonStyle(SecondaryButtonStyle(tint: .red, height: 44))
                        Button {
                            Task {
                                do {
                                    let note = store.demoMode ? "Host reminded." : try await store.pingHost(rideId: request.ride.id)
                                    withAnimation(DS.snappy) { pingNotes[request.id] = note }
                                } catch {
                                    withAnimation(DS.snappy) { pingNotes[request.id] = AppStore.message(for: error) }
                                    Haptics.play(.warning)
                                }
                            }
                        } label: {
                            Label("Remind Host", systemImage: "bell.and.waves.left.and.right.fill")
                        }
                        .buttonStyle(PrimaryButtonStyle(height: 44))
                    }
                    if let note = pingNotes[request.id] {
                        Text(note).font(.caption).foregroundStyle(.secondary)
                    }
                }
                .cardRow()
            }
        }
    }

    @ViewBuilder
    private var receivedRequests: some View {
        let pending = store.incomingRequests
        if pending.isEmpty {
            EmptyStateView(
                icon: "person.badge.clock.fill",
                title: "No requests right now",
                message: "When someone asks to join a ride you're hosting, you'll approve them here — and get a notification.",
                actionLabel: nil,
                action: nil
            )
            .cardRow()
        } else {
            ForEach(pending, id: \.request.id) { item in
                requestCard(ride: item.ride, request: item.request)
            }
        }
    }

    private func requestCard(ride: Ride, request: RideRequest) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                AvatarView(name: request.requester?.name ?? request.userName, seed: request.requester?.avatarSeed, size: 48)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 5) {
                        Text(request.requester?.name ?? request.userName ?? "Rider").font(.headline).lineLimit(1)
                        if request.requester?.isStudent == true {
                            Image(systemName: "checkmark.seal.fill").font(.caption).foregroundStyle(Color.brand)
                        }
                    }
                    Text("wants \(request.seats) seat\(request.seats == 1 ? "" : "s") · \(ride.departureTime.dayLabel), \(ride.departureTime.timeLabel)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                if let score = request.requester?.trustScore { TrustRing(score: score, size: 40) }
            }
            JourneyStrip(origin: ride.origin, destination: ride.destination)
            HStack(spacing: 10) {
                Button { Task { await manage(request, approve: false) } } label: { Text("Decline") }
                    .buttonStyle(SecondaryButtonStyle(height: 46))
                Button { Task { await manage(request, approve: true) } } label: {
                    if busyId == request.id { ProgressView().tint(Color.onBrand) } else { Text("Approve") }
                }
                .buttonStyle(PrimaryButtonStyle(height: 46))
            }
            .disabled(busyId == request.id)
        }
        .padding(16)
        .surfaceCard()
        .cardRow()
    }

    private func pastToggle(count: Int) -> some View {
        Button {
            withAnimation(DS.spring) { showPast.toggle() }
        } label: {
            HStack {
                Text("Past (\(count))").font(.subheadline.weight(.semibold))
                Spacer()
                Image(systemName: "chevron.down")
                    .font(.footnote.weight(.bold))
                    .rotationEffect(.degrees(showPast ? 180 : 0))
            }
            .foregroundStyle(.secondary)
            .padding(.horizontal, 6)
            .frame(minHeight: 44)
        }
        .buttonStyle(.pressable(scale: 0.98, haptic: .soft))
        .cardRow()
    }

    // MARK: Actions

    private func manage(_ request: RideRequest, approve: Bool) async {
        busyId = request.id
        actionError = nil
        do {
            try await store.manageRequest(request, approve: approve)
            if approve { Feedback.success() } else { Haptics.play(.soft) }
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        busyId = nil
    }

    private func cancel(_ ride: Ride) async {
        busyId = ride.id
        actionError = nil
        do {
            try await store.cancelRide(ride)
            Haptics.play(.heavy)
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        busyId = nil
    }

    private func withdraw(_ request: MyRequest) async {
        busyId = request.id
        actionError = nil
        do {
            try await store.cancelRequest(id: request.id)
            Haptics.play(.success)
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        busyId = nil
    }
}

// MARK: - Ticket card

/// A boarding-pass card: a date stub on the left, a perforated edge,
/// and the trip on the right.
struct TicketCard<Content: View>: View {
    var date: Date
    @ViewBuilder var content: Content

    var body: some View {
        HStack(spacing: 0) {
            VStack(spacing: 0) {
                Text(Fmt.weekday.string(from: date).uppercased())
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(Color.onBrand.opacity(0.7))
                Text(Fmt.dayNumber.string(from: date))
                    .font(.system(size: 30, weight: .bold, design: .rounded))
                    .foregroundStyle(Color.onBrand)
                Text(Fmt.month.string(from: date).uppercased())
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(Color.onBrand.opacity(0.7))
            }
            .frame(width: 70)
            .frame(maxHeight: .infinity)
            .background(Color.brandFill)

            Line()
                .stroke(Color(.separator), style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                .frame(width: 1.5)
                .padding(.vertical, 8)

            content
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .fixedSize(horizontal: false, vertical: true)
        .background(Color(.secondarySystemGroupedBackground))
        .clipShape(.rect(cornerRadius: DS.radiusLarge, style: .continuous))
        .foregroundStyle(.primary)
    }

    private struct Line: Shape {
        func path(in rect: CGRect) -> Path {
            Path { p in
                p.move(to: CGPoint(x: rect.midX, y: rect.minY))
                p.addLine(to: CGPoint(x: rect.midX, y: rect.maxY))
            }
        }
    }
}

// MARK: - OTP card

private struct OtpCard: View {
    var otp: String
    @State private var copied = false

    var body: some View {
        Button {
            UIPasteboard.general.string = otp
            Haptics.play(.success)
            withAnimation(DS.snappy) { copied = true }
            Task {
                try? await Task.sleep(for: .seconds(1.6))
                withAnimation(DS.snappy) { copied = false }
            }
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Boarding OTP").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    Text(otp)
                        .font(.system(size: 30, weight: .bold, design: .monospaced))
                        .kerning(4)
                }
                Spacer()
                Label(copied ? "Copied" : "Copy", systemImage: copied ? "checkmark" : "doc.on.doc")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(copied ? .green : Color.brand)
                    .contentTransition(.symbolEffect(.replace))
            }
            .padding(16)
            .background(Color.brandWash, in: .rect(cornerRadius: DS.radiusMedium, style: .continuous))
        }
        .buttonStyle(.pressable(scale: 0.97, haptic: nil))
        .accessibilityLabel("Boarding OTP \(otp). Tap to copy.")
    }
}

// MARK: - List row helper

private extension View {
    /// A card in a plain list: no separator, no background, even gaps.
    func cardRow() -> some View {
        self
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 6, leading: 16, bottom: 6, trailing: 16))
    }
}

// MARK: - Glass switch

/// A small Liquid Glass segmented switch with a sliding yellow thumb.
struct GlassSwitch: View {
    var options: [String]
    @Binding var selection: Int
    @Namespace private var thumb

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options.indices, id: \.self) { index in
                Button {
                    withAnimation(DS.bouncy) { selection = index }
                } label: {
                    Text(options[index])
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(selection == index ? Color.onBrand : Color.primary)
                        .frame(maxWidth: .infinity, minHeight: 36)
                        .background {
                            if selection == index {
                                Capsule().fill(Color.brandFill).matchedGeometryEffect(id: "thumb", in: thumb)
                            }
                        }
                        .contentShape(.capsule)
                }
                .buttonStyle(PressableStyle(scale: 0.95, haptic: .selection, shape: AnyShape(Capsule())))
            }
        }
        .padding(4)
        .glassEffect(.regular.interactive(), in: .capsule)
    }
}
