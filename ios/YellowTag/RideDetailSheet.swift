import SwiftUI
import MapKit

/// Ride detail as a sheet: route map, the split, host, passengers and
/// the join flow. Opens from the map, the list and Trips.
struct RideDetailSheet: View {
    var ride: Ride

    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var fullRide: Ride?
    @State private var loading = true
    @State private var loadError: String?
    @State private var camera: MapCameraPosition = .automatic
    @State private var joinSeats = 1
    @State private var joining = false
    @State private var joined = false
    @State private var confirmCancel = false
    @State private var actionError: String?
    @State private var managingId: String?
    @State private var withdrawing = false
    @State private var cancelling = false
    @State private var pinging = false
    @State private var pingMessage: String?
    @State private var reportTarget: ReportTarget?
    @State private var showEdit = false

    private var shown: Ride { fullRide ?? ride }
    private var isHost: Bool { store.myUserId != nil && store.myUserId == shown.hostId }
    private var myRequest: RideRequest? {
        guard let me = store.myUserId else { return nil }
        return shown.requests?.first(where: { $0.requesterId == me })
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    routeMap
                    header
                    splitCard
                    hostCard
                    passengersSection
                    if let error = actionError ?? loadError {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline)
                            .foregroundStyle(.red)
                            .padding(14)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color.red.opacity(0.1), in: .rect(cornerRadius: 16, style: .continuous))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }
            .background(Color(.systemGroupedBackground))
            .refreshable {
                Haptics.play(.refresh)
                await loadDetail()
            }
            .navigationTitle(shown.departureTime.dayLabel + " · " + shown.departureTime.timeLabel)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button { dismiss() } label: { Image(systemName: "xmark") }
                        .accessibilityLabel("Close")
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if loading { ProgressView() }
                    Menu {
                        ShareLink(item: RideShare.text(for: shown)) { Label("Share Ride", systemImage: "square.and.arrow.up") }
                        if let url = directionsURL {
                            Link(destination: url) { Label("Directions to Pickup", systemImage: "map") }
                        }
                        if isHost {
                            Button { dismiss(); store.postAgain(shown) } label: { Label("Post Again", systemImage: "arrow.clockwise") }
                        } else if let host = shown.host, store.isSignedIn {
                            Button(role: .destructive) {
                                reportTarget = ReportTarget(userId: host.id, name: host.name ?? "Host", seed: host.avatarSeed,
                                                            context: "Host · \(shown.origin) → \(shown.destination)", rideId: shown.id)
                            } label: { Label("Report Host", systemImage: "exclamationmark.bubble") }
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                    }
                    .accessibilityLabel("More")
                }
            }
            .safeAreaInset(edge: .bottom) {
                actionBar
                    .padding(.horizontal, 16)
                    .padding(.top, 10)
                    .padding(.bottom, 6)
                    .background(.bar)
            }
        }
        .task { await loadDetail() }
        #if DEBUG
        .onChange(of: store.tourCue) { _, cue in
            guard let cue, reportTarget == nil, !showEdit else { return }
            switch cue.name {
            case "rideJoin": Task { await join() }
            case "rideEdit": showEdit = true
            case "rideChat": Task { try? await store.openRideChat(for: shown); dismiss() }
            case "rideReport":
                if let host = shown.host {
                    reportTarget = ReportTarget(userId: host.id, name: host.name ?? "Host", seed: host.avatarSeed,
                                                context: "Host · \(shown.origin) → \(shown.destination)", rideId: shown.id)
                }
            case "rideClose": dismiss()
            default: break
            }
        }
        #endif
        .sheet(item: $reportTarget) { target in ReportSheet(target: target) }
        .sheet(isPresented: $showEdit) {
            EditRideSheet(ride: shown) { updated in
                fullRide = updated
                Task { await loadDetail(); await store.loadMyRides(); await store.loadRides() }
            }
        }
        .alert("Cancel this ride?", isPresented: $confirmCancel) {
            Button("Keep Ride", role: .cancel) {}
            Button("Cancel Ride", role: .destructive) { Task { await cancelRide() } }
        } message: {
            Text("Anyone who asked to join will lose their seat. This can't be undone.")
        }
    }

    // MARK: Sections

    private var region: MKCoordinateRegion? {
        guard let oLat = shown.originLat, let oLng = shown.originLng,
              let dLat = shown.destLat, let dLng = shown.destLng else { return nil }
        let span = max(abs(oLat - dLat), abs(oLng - dLng)) * 1.6 + 0.02
        return MKCoordinateRegion(
            center: CLLocationCoordinate2D(latitude: (oLat + dLat) / 2, longitude: (oLng + dLng) / 2),
            span: MKCoordinateSpan(latitudeDelta: span, longitudeDelta: span)
        )
    }

    private var routeDistanceKm: Double? {
        guard let oLat = shown.originLat, let oLng = shown.originLng,
              let dLat = shown.destLat, let dLng = shown.destLng else { return nil }
        return straightLineKm(
            from: CLLocationCoordinate2D(latitude: oLat, longitude: oLng),
            to: CLLocationCoordinate2D(latitude: dLat, longitude: dLng)
        )
    }

    private var routeMap: some View {
        Map(position: $camera, interactionModes: [.pan, .zoom]) {
            if let oLat = shown.originLat, let oLng = shown.originLng,
               let dLat = shown.destLat, let dLng = shown.destLng {
                let o = CLLocationCoordinate2D(latitude: oLat, longitude: oLng)
                let d = CLLocationCoordinate2D(latitude: dLat, longitude: dLng)
                MapPolyline(coordinates: [o, d])
                    .stroke(Color.brandFill, style: StrokeStyle(lineWidth: 4, lineCap: .round, dash: [1, 7]))
                Annotation(shown.origin, coordinate: o) {
                    Circle().fill(.white).frame(width: 14, height: 14)
                        .overlay(Circle().strokeBorder(Color.brandFill, lineWidth: 4))
                }
                Annotation(shown.destination, coordinate: d) {
                    Image(systemName: "mappin.circle.fill")
                        .font(.title)
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(Color.onBrand, Color.brandFill)
                        .background(Circle().fill(.white).padding(4))
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
        .frame(height: 180)
        .clipShape(.rect(cornerRadius: DS.radiusLarge, style: .continuous))
        .overlay(alignment: .bottomLeading) {
            if let km = routeDistanceKm {
                Text("≈ \(Int(km.rounded())) km")
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .glassEffect(.regular, in: .capsule)
                    .padding(10)
            }
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                JourneyStrip(origin: shown.origin, destination: shown.destination, font: .headline)
                Spacer()
                StatusPill(text: shown.isOpen ? "Open" : shown.status.capitalized, color: shown.isOpen ? .green : .secondary)
            }
            HStack(spacing: 0) {
                infoTile(icon: "calendar", title: shown.departureTime.dayLabel, subtitle: shown.departureTime.timeLabel)
                Divider().frame(height: 34)
                VStack(spacing: 3) {
                    VehicleGlyph(type: shown.vehicleType, size: 15).foregroundStyle(Color.brand).frame(height: 18)
                    Text(shown.vehicleType.capitalized).font(.subheadline.weight(.semibold)).lineLimit(1)
                    Text(shown.ac ? "AC" : (shown.vehicleModel ?? "Non-AC")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                }
                .frame(maxWidth: .infinity)
                Divider().frame(height: 34)
                infoTile(icon: "person.2.fill", title: "\(shown.seatsLeft) left", subtitle: "of \(shown.seats) seats")
            }
            if let notes = shown.notes, !notes.isEmpty {
                Text(notes)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(Color(.tertiarySystemFill), in: .rect(cornerRadius: 14, style: .continuous))
            }
        }
        .padding(16)
        .surfaceCard()
    }

    private var directionsURL: URL? {
        guard let lat = shown.originLat, let lng = shown.originLng else { return nil }
        let name = shown.origin.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        return URL(string: "https://maps.apple.com/?daddr=\(lat),\(lng)&q=\(name)")
    }

    private var hasDeparted: Bool { shown.departureTime < Date() }

    private var vehicleIcon: String {
        switch shown.vehicleType.uppercased() {
        case "AUTO": return "car.side.rear.open"
        case "BIKE": return "bicycle"
        default: return "car.fill"
        }
    }

    private func infoTile(icon: String, title: String, subtitle: String) -> some View {
        VStack(spacing: 3) {
            Image(systemName: icon).font(.subheadline).foregroundStyle(Color.brand)
            Text(title).font(.subheadline.weight(.semibold)).lineLimit(1)
            Text(subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private var splitCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("Split the cost", systemImage: "indianrupeesign.circle.fill")
                .font(.headline)
                .foregroundStyle(.primary)
            if let total = shown.pricing?.totalTripCost, total > 0 {
                // The server reserves a seat the moment someone requests,
                // so a pending or approved rider already counts in the split.
                let asMember = isHost || (myRequest?.isPending == true || myRequest?.isApproved == true)
                let people = max(1, shown.memberCount + (asMember ? 0 : 1))
                let price = (asMember ? shown.memberPrice : shown.viewerPrice) ?? (total / Double(people))
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(price.rupees)
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .monospacedDigit()
                        .contentTransition(.numericText())
                    Text("each").font(.headline).foregroundStyle(.secondary)
                    Spacer()
                }
                Text("\(total.rupees) total ÷ \(people) \(people == 1 ? "person" : "people"). The price drops as more people join.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            } else {
                Text("The host hasn't set a trip cost yet.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .surfaceCard()
    }

    private var hostCard: some View {
        HStack(spacing: 12) {
            AvatarView(name: shown.host?.name, seed: shown.host?.avatarSeed, size: 50)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 5) {
                    Text(shown.host?.name ?? "Host").font(.headline).lineLimit(1)
                    if shown.host?.isStudent == true {
                        Image(systemName: "checkmark.seal.fill").font(.caption).foregroundStyle(Color.brand)
                    }
                }
                let details = [shown.host?.dept, shown.host?.year].compactMap { $0 }.joined(separator: " · ")
                Text(details.isEmpty ? "Host" : details)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Spacer()
            if let score = shown.host?.trustScore {
                TrustRing(score: score, size: 46)
            }
            // Call the host once you're confirmed (the server only shares
            // the number with members).
            if !isHost, myRequest?.isApproved == true, let phone = shown.contactNumber,
               let url = URL(string: "tel://\(phone.filter(\.isNumber))") {
                Link(destination: url) {
                    Image(systemName: "phone.fill")
                        .font(.headline)
                        .foregroundStyle(Color.onBrand)
                        .frame(width: 44, height: 44)
                        .background(Color.brandFill, in: .circle)
                }
                .accessibilityLabel("Call host")
            }
        }
        .padding(16)
        .surfaceCard()
    }

    private var passengersSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Passengers").font(.headline).padding(.horizontal, 4)
            let requests = (shown.requests ?? []).filter { $0.status != "REJECTED" && $0.status != "CANCELLED" }
            if requests.isEmpty {
                Label("No one yet — you'd be the first.", systemImage: "person.crop.circle.badge.plus")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .surfaceCard(cornerRadius: DS.radiusMedium)
            } else {
                VStack(spacing: 0) {
                    ForEach(requests) { request in
                        passengerRow(request)
                        if request.id != requests.last?.id { Divider().padding(.leading, 64) }
                    }
                }
                .surfaceCard(cornerRadius: DS.radiusMedium)
            }
        }
    }

    private func passengerRow(_ request: RideRequest) -> some View {
        HStack(spacing: 12) {
            AvatarView(name: request.requester?.name ?? request.userName, seed: request.requester?.avatarSeed, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(request.requester?.name ?? request.userName ?? "Passenger")
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                Text("\(request.seats) seat\(request.seats == 1 ? "" : "s") · \(request.isApproved ? "Confirmed" : "Waiting")")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if managingId == request.id {
                ProgressView()
            } else if isHost, request.isPending {
                HStack(spacing: 8) {
                    Button { Task { await manage(request, approve: false) } } label: {
                        Image(systemName: "xmark")
                            .font(.subheadline.weight(.bold))
                            .frame(width: 40, height: 40)
                            .background(Color(.tertiarySystemFill), in: .circle)
                    }
                    .buttonStyle(PressableStyle(scale: 0.88, haptic: .tap, shape: AnyShape(Circle())))
                    .accessibilityLabel("Decline")
                    Button { Task { await manage(request, approve: true) } } label: {
                        Image(systemName: "checkmark")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(Color.onBrand)
                            .frame(width: 40, height: 40)
                            .background(Color.brandFill, in: .circle)
                    }
                    .buttonStyle(PressableStyle(scale: 0.88, haptic: .rigid, shape: AnyShape(Circle())))
                    .accessibilityLabel("Approve")
                }
            } else if isHost, request.isApproved, let otp = request.otp {
                Text("OTP \(otp)")
                    .font(.caption.weight(.bold).monospacedDigit())
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(Color.green.opacity(0.16), in: .capsule)
            } else if request.isApproved {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contextMenu {
            if isHost, let id = request.requesterId {
                Button(role: .destructive) {
                    reportTarget = ReportTarget(userId: id, name: request.requester?.name ?? request.userName ?? "Rider",
                                                seed: request.requester?.avatarSeed,
                                                context: "Rider · \(shown.origin) → \(shown.destination)", rideId: shown.id)
                } label: { Label("Report Rider", systemImage: "exclamationmark.bubble") }
            }
        }
    }

    // MARK: Action bar

    @ViewBuilder
    private var actionBar: some View {
        if joined {
            Label("Request sent — the host will confirm", systemImage: "checkmark.circle.fill")
                .font(.headline)
                .foregroundStyle(.green)
                .frame(maxWidth: .infinity, minHeight: 54)
                .transition(.scale.combined(with: .opacity))
        } else if hasDeparted && !isHost && myRequest == nil {
            Label("This ride has already left", systemImage: "clock.badge.xmark")
                .font(.headline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, minHeight: 54)
        } else if isHost && (hasDeparted || !shown.isOpen) {
            Button { dismiss(); store.postAgain(shown) } label: { Label("Post This Ride Again", systemImage: "arrow.clockwise") }
                .buttonStyle(.primary)
        } else if isHost {
            HStack(spacing: 10) {
                Button(role: .destructive) { confirmCancel = true } label: {
                    if cancelling { ProgressView() } else { Text("Cancel") }
                }
                .buttonStyle(SecondaryButtonStyle(tint: .red, height: 54))
                .disabled(cancelling)
                Button { showEdit = true } label: { Text("Edit") }
                    .buttonStyle(SecondaryButtonStyle(height: 54))
                if (shown.requests ?? []).contains(where: \.isApproved) {
                    rideChatButton
                }
            }
        } else if let request = myRequest, request.status == "REJECTED" {
            Label("The host couldn't take you on this ride", systemImage: "xmark.circle")
                .font(.headline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, minHeight: 54)
        } else if let request = myRequest {
            VStack(spacing: 10) {
                if request.isApproved, let otp = request.otp {
                    HStack {
                        Label("You're in", systemImage: "checkmark.seal.fill").foregroundStyle(.green)
                        Spacer()
                        Text("OTP \(otp)").font(.title3.weight(.bold).monospacedDigit())
                    }
                    .font(.headline)
                    rideChatButton
                } else {
                    HStack {
                        Label("Waiting for the host", systemImage: "hourglass")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.secondary)
                        Spacer()
                        Button {
                            Task { await ping() }
                        } label: {
                            HStack(spacing: 6) {
                                if pinging { ProgressView().controlSize(.small) } else { Image(systemName: "bell.and.waves.left.and.right.fill") }
                                Text("Remind Host")
                            }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.onBrand)
                            .padding(.horizontal, 14)
                            .frame(minHeight: 38)
                            .background(Color.brandFill, in: .capsule)
                        }
                        .buttonStyle(PressableStyle(scale: 0.92, haptic: .rigid, shape: AnyShape(Capsule())))
                        .disabled(pinging)
                    }
                    if let pingMessage {
                        Text(pingMessage)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .transition(.opacity)
                    }
                }
                Button(role: .destructive) { Task { await withdraw(request) } } label: {
                    if withdrawing { ProgressView() } else { Text(request.isApproved ? "Leave Ride" : "Withdraw Request") }
                }
                .buttonStyle(SecondaryButtonStyle(tint: .red, height: 46))
                .disabled(withdrawing)
            }
        } else if shown.isOpen && shown.seatsLeft > 0 {
            HStack(spacing: 12) {
                HStack(spacing: 0) {
                    stepperButton("minus", enabled: joinSeats > 1) { joinSeats -= 1 }
                    Text("\(joinSeats)")
                        .font(.headline.monospacedDigit())
                        .frame(minWidth: 22)
                        .contentTransition(.numericText())
                    stepperButton("plus", enabled: joinSeats < min(6, shown.seatsLeft)) { joinSeats += 1 }
                }
                .frame(height: 54)
                .background(Color(.tertiarySystemFill), in: .capsule)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(joinSeats) seat\(joinSeats == 1 ? "" : "s")")

                Button {
                    Task { await join() }
                } label: {
                    if joining {
                        ProgressView().tint(Color.onBrand)
                    } else {
                        Text(store.isSignedIn ? "Request \(joinSeats == 1 ? "Seat" : "\(joinSeats) Seats")" : "Sign in to Join")
                    }
                }
                .buttonStyle(.primary)
                .disabled(joining)
            }
        } else {
            Text(shown.isOpen ? "This ride is full" : "This ride is no longer open")
                .font(.headline)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, minHeight: 54)
        }
    }

    private var rideChatButton: some View {
        Button {
            Task {
                do {
                    try await store.openRideChat(for: shown)
                    dismiss()
                } catch {
                    actionError = AppStore.message(for: error)
                    Feedback.failed()
                }
            }
        } label: {
            HStack(spacing: 8) {
                if store.openingChatForRide == shown.id { ProgressView().tint(Color.onBrand) } else { Image(systemName: "bubble.left.and.bubble.right.fill") }
                Text("Ride Chat")
            }
        }
        .buttonStyle(PrimaryButtonStyle(height: 54))
    }

    private func stepperButton(_ icon: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button {
            withAnimation(DS.snappy) { action() }
        } label: {
            Image(systemName: icon)
                .font(.subheadline.weight(.bold))
                .frame(width: 44, height: 54)
        }
        .buttonStyle(PressableStyle(scale: 0.85, haptic: .selection, shape: AnyShape(Rectangle())))
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
    }

    // MARK: Data

    private func loadDetail() async {
        if let region { camera = .region(region) }
        if store.demoMode {
            let all = store.rides + store.hostedRides + store.myRequests.map(\.ride)
            if let latest = all.first(where: { $0.id == ride.id }), latest != shown {
                withAnimation(DS.spring) { fullRide = latest }
            }
            loading = false
            return
        }
        loading = true
        do {
            let result = try await YellowTagAPI.shared.fetchRide(id: ride.id)
            fullRide = result.ride
            loadError = nil
            if let region { camera = .region(region) }
        } catch {
            if fullRide == nil { loadError = AppStore.message(for: error) }
        }
        loading = false
    }

    private func join() async {
        guard store.isSignedIn else { store.showSignIn = true; return }
        joining = true
        actionError = nil
        do {
            try await store.joinRide(shown, seats: joinSeats)
            withAnimation(DS.bouncy) { joined = true }
            Feedback.success()
            await loadDetail()
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        joining = false
    }

    private func ping() async {
        pinging = true
        do {
            let message = store.demoMode ? "Host reminded. You can remind again in 30 minutes." : try await store.pingHost(rideId: shown.id)
            withAnimation(DS.snappy) { pingMessage = message }
        } catch {
            withAnimation(DS.snappy) { pingMessage = AppStore.message(for: error) }
            Haptics.play(.warning)
        }
        pinging = false
    }

    private func withdraw(_ request: RideRequest) async {
        withdrawing = true
        do {
            try await store.cancelRequest(id: request.id)
            Haptics.play(.success)
            await loadDetail()
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        withdrawing = false
    }

    private func manage(_ request: RideRequest, approve: Bool) async {
        managingId = request.id
        do {
            try await store.manageRequest(request, approve: approve)
            if approve { Feedback.success() } else { Haptics.play(.soft) }
            await loadDetail()
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        managingId = nil
    }

    private func cancelRide() async {
        cancelling = true
        do {
            try await store.cancelRide(shown)
            Haptics.play(.heavy)
            dismiss()
        } catch {
            actionError = AppStore.message(for: error)
            Feedback.failed()
        }
        cancelling = false
    }
}

// MARK: - Edit ride (host)

/// Change time, seats, total cost or notes. Everyone on the ride is
/// notified and the group chat shows what changed (server side).
struct EditRideSheet: View {
    var ride: Ride
    var onSaved: (Ride) -> Void

    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    @State private var departure: Date
    @State private var seats: Int
    @State private var cost: String
    @State private var notes: String
    @State private var saving = false
    @State private var error: String?

    init(ride: Ride, onSaved: @escaping (Ride) -> Void) {
        self.ride = ride
        self.onSaved = onSaved
        _departure = State(initialValue: max(ride.departureTime, Date().addingTimeInterval(600)))
        _seats = State(initialValue: ride.seats)
        _cost = State(initialValue: ride.totalTripCost.map { String(Int($0)) } ?? "")
        _notes = State(initialValue: ride.notes ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("When") {
                    DatePicker("Departure", selection: $departure, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                        .tint(Color.brand)
                }
                Section {
                    Stepper("\(seats) seat\(seats == 1 ? "" : "s") for riders", value: $seats, in: max(1, ride.seatsTaken)...6)
                } header: { Text("Seats") } footer: {
                    if ride.seatsTaken > 0 { Text("\(ride.seatsTaken) already taken, so you can't go below that.") }
                }
                Section {
                    HStack {
                        Text("₹")
                        TextField("Total trip cost", text: $cost).keyboardType(.numberPad)
                    }
                } header: { Text("Total cost") } footer: {
                    if let total = Double(cost), total > 0 {
                        Text("Each member pays \((total / Double(1 + ride.seatsTaken)).rupees) right now.")
                    }
                }
                Section("Notes for riders") {
                    TextField("Pickup spot, luggage, anything", text: $notes, axis: .vertical).lineLimit(2...5)
                }
                if let error {
                    Section { Label(error, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.red) }
                }
            }
            .navigationTitle("Edit Ride")
            .navigationBarTitleDisplayMode(.inline)
            #if DEBUG
            .onChange(of: store.tourCue) { _, cue in
                guard let cue else { return }
                switch cue.name {
                case "editTime":
                    Haptics.play(.selection)
                    withAnimation(DS.snappy) { departure = departure.addingTimeInterval((Double(cue.arg ?? "30") ?? 30) * 60) }
                case "editSave": Task { await save() }
                default: break
                }
            }
            #endif
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .topBarTrailing) {
                    if saving { ProgressView() } else {
                        Button("Save") { Task { await save() } }.fontWeight(.semibold)
                    }
                }
            }
        }
    }

    private func save() async {
        Keyboard.dismiss()
        saving = true
        error = nil
        let input = CreateRideInput(
            origin: ride.origin, destination: ride.destination, departureTime: departure, seats: seats,
            totalTripCost: Double(cost.filter(\.isNumber)) ?? 0, vehicleType: ride.vehicleType,
            vehicleModel: ride.vehicleModel, vehicleNumber: ride.vehicleNumber, ac: ride.ac,
            driverName: ride.driverName, contactNumber: ride.contactNumber, genderPref: ride.genderPref ?? "ANY",
            notes: notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : notes,
            originLat: ride.originLat ?? 0, originLng: ride.originLng ?? 0, destLat: ride.destLat ?? 0, destLng: ride.destLng ?? 0
        )
        do {
            let updated: Ride
            #if DEBUG
            if store.demoMode {
                try? await Task.sleep(for: .milliseconds(500))
                updated = DemoData.update(ride, input: input, store: store)
                if let index = store.rides.firstIndex(where: { $0.id == ride.id }) { store.rides[index] = updated }
                DemoData.sync(store: store, announce: false)
            } else {
                updated = try await YellowTagAPI.shared.updateRide(id: ride.id, input: input)
            }
            #else
            updated = try await YellowTagAPI.shared.updateRide(id: ride.id, input: input)
            #endif
            Feedback.success()
            onSaved(updated)
            dismiss()
        } catch {
            self.error = AppStore.message(for: error)
            Feedback.failed()
        }
        saving = false
    }
}
