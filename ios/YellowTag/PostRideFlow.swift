import SwiftUI
import MapKit
import UIKit

/// Host a ride in four calm steps — Route, When, Ride, Price — with a
/// live map of your route, quick picks everywhere, a suggested fare
/// from the real distance, and the split updating as you type.
///
/// Every rule the server enforces (future time, 1–6 seats, real
/// coordinates, a valid Indian mobile) is checked here first with a
/// plain-words hint, so Publish only fails for real reasons — and
/// when it does, the exact server message is shown and the form is
/// left intact for a retry.
struct PostRideFlow: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    enum Step: Int, CaseIterable {
        case route, when, ride, price
        var title: String {
            switch self {
            case .route: return "Where are you going?"
            case .when: return "When do you leave?"
            case .ride: return "Your ride"
            case .price: return "Price & publish"
            }
        }
    }

    enum Field: Hashable { case origin, destination, cost, phone, model, plate, notes }

    @State private var step: Step = .route
    @State private var forward = true

    // Route
    @State private var originText = ""
    @State private var destinationText = ""
    @State private var origin: GeocodeResult?
    @State private var destination: GeocodeResult?
    @State private var results: [GeocodeResult] = []
    @State private var searching = false
    @State private var searchTask: Task<Void, Never>?
    @State private var routeCamera: MapCameraPosition = .region(MKCoordinateRegion(
        center: CLLocationCoordinate2D(latitude: 12.9692, longitude: 79.1559),
        span: MKCoordinateSpan(latitudeDelta: 0.08, longitudeDelta: 0.08)
    ))

    // When
    @State private var departure = Calendar.current.date(byAdding: .hour, value: 2, to: Date()) ?? Date()

    // Ride
    @State private var vehicle = "CAR"
    @State private var seats = 3
    @State private var ac = true
    @State private var genderPref = "ANY"
    @State private var vehicleModel = ""
    @State private var vehicleNumber = ""
    @State private var phone = ""
    @State private var notes = ""
    @State private var showExtras = false

    // Price
    @State private var costText = ""

    // Publish
    @State private var publishing = false
    @State private var publishError: String?
    @State private var publishedRide: Ride?

    @FocusState private var focus: Field?

    var body: some View {
        NavigationStack {
            Group {
                if let ride = publishedRide {
                    PublishedView(ride: ride) { dismiss() }
                        .transition(.opacity.combined(with: .scale(scale: 0.96)))
                } else {
                    VStack(spacing: 0) {
                        progress
                        ScrollView {
                            VStack(alignment: .leading, spacing: 18) {
                                Text(step.title)
                                    .font(.system(.largeTitle, design: .rounded).weight(.bold))
                                    .id(step)
                                    .transition(.opacity)
                                stepContent
                                    .id(step.rawValue)
                                    .transition(.asymmetric(
                                        insertion: .move(edge: forward ? .trailing : .leading).combined(with: .opacity),
                                        removal: .move(edge: forward ? .leading : .trailing).combined(with: .opacity)
                                    ))
                            }
                            .padding(.horizontal, 20)
                            .padding(.top, 8)
                            .padding(.bottom, 24)
                        }
                        .scrollDismissesKeyboard(.interactively)
                        .safeAreaInset(edge: .bottom) { footer }
                    }
                }
            }
            .background(Color(.systemGroupedBackground))
            .animation(DS.spring, value: publishedRide?.id)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if publishedRide == nil {
                    ToolbarItem(placement: .topBarLeading) {
                        Button {
                            Keyboard.dismiss()
                            dismiss()
                        } label: { Image(systemName: "xmark") }
                        .accessibilityLabel("Cancel")
                    }
                    ToolbarItem(placement: .principal) {
                        Text("Host a ride").font(.headline)
                    }
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { Keyboard.dismiss() }.fontWeight(.semibold)
                }
            }
        }
        .dismissesKeyboardFocus($focus)
        .interactiveDismissDisabled(publishing)
        .task {
            applyDefaults()
            await debugPrefill()
        }
        #if DEBUG
        .onChange(of: store.tourCue) { _, cue in
            guard let cue else { return }
            switch cue.name {
            case "postPick": Task { await quickPick(cue.arg ?? "") }
            case "postTime":
                if let preset = timePresets.first(where: { $0.title == cue.arg }) {
                    Haptics.play(.selection)
                    withAnimation(DS.snappy) { departure = preset.date }
                }
            case "postVehicle":
                Haptics.play(.selection)
                withAnimation(DS.snappy) { vehicle = cue.arg ?? "CAR" }
            case "postSeats":
                Haptics.play(.selection)
                withAnimation(DS.snappy) { seats = max(1, min(maxSeats, seats + (Int(cue.arg ?? "1") ?? 1))) }
            case "postAC": withAnimation(DS.snappy) { ac = cue.arg != "off" }
            case "postNext": go(to: Step(rawValue: step.rawValue + 1) ?? .price)
            case "postPublish": Task { await publish() }
            case "postDone": dismiss()
            default: break
            }
        }
        #endif
    }

    // MARK: Progress + footer

    private var progress: some View {
        HStack(spacing: 6) {
            ForEach(Step.allCases, id: \.self) { s in
                Capsule()
                    .fill(s.rawValue <= step.rawValue ? Color.brandFill : Color(.systemFill))
                    .frame(height: 5)
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 6)
        .padding(.bottom, 4)
        .animation(DS.spring, value: step)
        .accessibilityLabel("Step \(step.rawValue + 1) of \(Step.allCases.count)")
    }

    private var footer: some View {
        VStack(spacing: 10) {
            if let hint = blockingHint {
                Label(hint, systemImage: "info.circle")
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .transition(.opacity)
            }
            if let publishError {
                Label(publishError, systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.red)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .transition(.opacity)
            }
            HStack(spacing: 12) {
                if step != .route {
                    Button {
                        go(to: Step(rawValue: step.rawValue - 1) ?? .route)
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.headline)
                            .foregroundStyle(.primary)
                            .frame(width: 54, height: 54)
                            .glassEffect(.regular.interactive(), in: .circle)
                    }
                    .buttonStyle(PressableStyle(scale: 0.9, haptic: .tap, shape: AnyShape(Circle())))
                    .accessibilityLabel("Back")
                    .disabled(publishing)
                }
                Button {
                    if step == .price {
                        Task { await publish() }
                    } else {
                        go(to: Step(rawValue: step.rawValue + 1) ?? .price)
                    }
                } label: {
                    HStack(spacing: 8) {
                        if publishing { ProgressView().tint(Color.onBrand) }
                        Text(step == .price ? (publishing ? "Publishing…" : "Publish Ride") : "Continue")
                    }
                }
                .buttonStyle(.primary)
                .disabled(blockingHint != nil || publishing)
            }
        }
        .padding(.horizontal, 20)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .background(.bar)
        .animation(DS.snappy, value: blockingHint)
        .animation(DS.snappy, value: publishError)
    }

    private func go(to newStep: Step) {
        Keyboard.dismiss()
        publishError = nil
        if newStep == .price, costText.isEmpty, let suggestedCost { costText = "\(suggestedCost)" }
        forward = newStep.rawValue > step.rawValue
        withAnimation(DS.spring) { step = newStep }
    }

    /// Why Continue / Publish is disabled, in plain words.
    private var blockingHint: String? {
        switch step {
        case .route:
            if origin == nil { return "Pick where you're leaving from." }
            if destination == nil { return "Pick where you're going." }
            if let origin, let destination, origin.lat == destination.lat, origin.lng == destination.lng {
                return "Start and destination are the same place."
            }
            return nil
        case .when:
            return departure > Date().addingTimeInterval(60) ? nil : "Pick a time in the future."
        case .ride:
            if !phone.isEmpty && normalizedPhone == nil { return "Enter a valid 10-digit Indian mobile, or leave it empty." }
            return nil
        case .price:
            if !costText.isEmpty && cost == nil { return "Enter the total cost in digits, e.g. 600." }
            return nil
        }
    }

    @ViewBuilder
    private var stepContent: some View {
        switch step {
        case .route: routeStep
        case .when: whenStep
        case .ride: rideStep
        case .price: priceStep
        }
    }

    // MARK: Step 1 — Route

    private var routeStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            routeMap

            VStack(spacing: 0) {
                placeRow(.origin, text: $originText, place: origin, placeholder: "Leaving from", dot: AnyView(
                    Circle().strokeBorder(Color.brand, lineWidth: 3).frame(width: 14, height: 14)))
                Divider().padding(.leading, 46)
                placeRow(.destination, text: $destinationText, place: destination, placeholder: "Going to", dot: AnyView(
                    Circle().fill(Color.brand).frame(width: 14, height: 14)))
            }
            .surfaceCard(cornerRadius: DS.radiusMedium)
            .overlay(alignment: .trailing) {
                Button(action: swap) {
                    Image(systemName: "arrow.up.arrow.down")
                        .font(.subheadline.weight(.bold))
                        .frame(width: 40, height: 40)
                        .glassEffect(.regular.interactive(), in: .circle)
                }
                .buttonStyle(PressableStyle(scale: 0.88, haptic: .selection, shape: AnyShape(Circle())))
                .padding(.trailing, 10)
                .accessibilityLabel("Swap start and destination")
                .disabled(origin == nil && destination == nil)
            }

            if focus == .origin || focus == .destination {
                suggestions
            } else {
                quickPicks
            }
        }
    }

    private var routeMap: some View {
        Map(position: $routeCamera, interactionModes: []) {
            if let origin {
                Annotation("", coordinate: origin.coordinate) {
                    Circle().fill(.white).frame(width: 14, height: 14)
                        .overlay(Circle().strokeBorder(Color.brandFill, lineWidth: 4))
                }
            }
            if let destination {
                Annotation("", coordinate: destination.coordinate) {
                    Image(systemName: "mappin.circle.fill")
                        .font(.title)
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(Color.onBrand, Color.brandFill)
                        .background(Circle().fill(.white).padding(4))
                }
            }
            if let origin, let destination {
                MapPolyline(coordinates: [origin.coordinate, destination.coordinate])
                    .stroke(Color.brandFill, style: StrokeStyle(lineWidth: 4, lineCap: .round, dash: [1, 7]))
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
        .frame(height: 150)
        .clipShape(.rect(cornerRadius: DS.radiusLarge, style: .continuous))
        .overlay(alignment: .bottomLeading) {
            if let km = distanceKm {
                Text("≈ \(Int(km.rounded())) km")
                    .font(.caption.weight(.semibold))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .glassEffect(.regular, in: .capsule)
                    .padding(10)
            }
        }
        .allowsHitTesting(false)
    }

    private func placeRow(_ field: Field, text: Binding<String>, place: GeocodeResult?, placeholder: String, dot: AnyView) -> some View {
        HStack(spacing: 12) {
            dot.frame(width: 22)
            VStack(alignment: .leading, spacing: 1) {
                Text(placeholder)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                TextField("Search a place", text: text)
                    .font(.body.weight(place != nil ? .semibold : .regular))
                    .focused($focus, equals: field)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                    .onChange(of: text.wrappedValue) { _, value in
                        textChanged(field, value)
                    }
            }
            if place != nil {
                Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
            }
            Color.clear.frame(width: 44)
        }
        .padding(.leading, 14)
        .padding(.vertical, 10)
        .frame(minHeight: 60)
        .contentShape(.rect)
        .onTapGesture { focus = field }
    }

    private var suggestions: some View {
        VStack(alignment: .leading, spacing: 0) {
            if searching && results.isEmpty {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Searching places…").font(.subheadline).foregroundStyle(.secondary)
                }
                .padding(16)
            } else if results.isEmpty {
                let typed = focus == .origin ? originText : destinationText
                Text(typed.count < 2 ? "Type a place — a campus spot, station, or city." : "No places found for “\(typed)”.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .padding(16)
                quickPickChips
                    .padding(.horizontal, 16)
                    .padding(.bottom, 14)
            } else {
                ForEach(results) { result in
                    Button { choose(result) } label: {
                        HStack(spacing: 12) {
                            Image(systemName: "mappin.circle.fill")
                                .font(.title2)
                                .symbolRenderingMode(.palette)
                                .foregroundStyle(Color.onBrand, Color.brandFill)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(result.label)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)
                                if let km = result.distanceKm {
                                    Text(String(format: "%.1f km from VIT", km))
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                            Spacer()
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .frame(minHeight: 54)
                    }
                    .buttonStyle(.pressable(scale: 0.98, haptic: .selection))
                    if result.id != results.last?.id { Divider().padding(.leading, 52) }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .surfaceCard(cornerRadius: DS.radiusMedium)
    }

    private var quickPicks: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(origin == nil ? "Popular starting points" : "Popular destinations")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.secondary)
            quickPickChips
        }
    }

    private var quickPickNames: [String] {
        let names = origin == nil
            ? ["VIT Main Gate", "Katpadi Station", "Vellore Fort", "CMC Vellore"]
            : ["Katpadi Station", "Chennai Airport", "Chennai Central", "Bengaluru", "Tirupati", "Vellore Fort", "VIT Main Gate"]
        // Never offer the place you've already picked for the other end.
        let picked = [origin?.label, destination?.label].compactMap { $0?.lowercased() }
        return names.filter { name in !picked.contains(where: { $0.hasPrefix(name.lowercased()) }) }
    }

    private var quickPickChips: some View {
        FlowLayout(spacing: 8) {
            ForEach(quickPickNames, id: \.self) { name in
                Button {
                    Task { await quickPick(name) }
                } label: {
                    Label(name, systemImage: "sparkle.magnifyingglass")
                        .labelStyle(.titleOnly)
                        .chip(selected: false)
                }
                .buttonStyle(PressableStyle(scale: 0.92, haptic: .selection, shape: AnyShape(Capsule())))
            }
        }
    }

    private var distanceKm: Double? {
        guard let origin, let destination else { return nil }
        return straightLineKm(from: origin.coordinate, to: destination.coordinate)
    }

    private func textChanged(_ field: Field, _ value: String) {
        let place = field == .origin ? origin : destination
        if let place, place.label == value { return }
        if field == .origin { origin = nil } else { destination = nil }
        searchTask?.cancel()
        let query = value.trimmingCharacters(in: .whitespaces)
        guard query.count >= 2 else {
            results = []
            searching = false
            return
        }
        searching = true
        searchTask = Task {
            try? await Task.sleep(for: .milliseconds(280))
            guard !Task.isCancelled else { return }
            let found = (try? await YellowTagAPI.shared.geocode(query: query)) ?? []
            guard !Task.isCancelled else { return }
            results = found
            searching = false
        }
    }

    private func choose(_ result: GeocodeResult) {
        searchTask?.cancel()
        let field: Field = focus == .destination ? .destination : (focus == .origin ? .origin : (origin == nil ? .origin : .destination))
        if field == .origin {
            origin = result
            originText = result.label
        } else {
            destination = result
            destinationText = result.label
        }
        results = []
        searching = false
        Haptics.play(.selection)
        // Jump straight to the empty field, or close the keyboard.
        if origin == nil { focus = .origin } else if destination == nil { focus = .destination } else { Keyboard.dismiss() }
        fitRoute()
        // Both ends chosen: move straight on — posting should feel instant.
        if step == .route, origin != nil, destination != nil, blockingHint == nil {
            Task {
                try? await Task.sleep(for: .milliseconds(450))
                if step == .route, origin != nil, destination != nil { go(to: .when) }
            }
        }
    }

    private func quickPick(_ name: String) async {
        let found = (try? await YellowTagAPI.shared.geocode(query: name)) ?? []
        guard let first = found.first else {
            Feedback.failed()
            publishError = "Couldn't find “\(name)”. Try typing it."
            return
        }
        if focus == nil { focus = origin == nil ? .origin : .destination }
        choose(first)
    }

    private func swap() {
        (origin, destination) = (destination, origin)
        (originText, destinationText) = (destinationText, originText)
        fitRoute()
    }

    private func fitRoute() {
        let points = [origin?.coordinate, destination?.coordinate].compactMap { $0 }
        guard !points.isEmpty else { return }
        let lats = points.map(\.latitude), lngs = points.map(\.longitude)
        let center = CLLocationCoordinate2D(latitude: (lats.min()! + lats.max()!) / 2, longitude: (lngs.min()! + lngs.max()!) / 2)
        let span = max(0.03, max(lats.max()! - lats.min()!, lngs.max()! - lngs.min()!) * 1.7)
        withAnimation(DS.spring) {
            routeCamera = .region(MKCoordinateRegion(center: center, span: MKCoordinateSpan(latitudeDelta: span, longitudeDelta: span)))
        }
    }

    // MARK: Step 2 — When

    private var whenStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            FlowLayout(spacing: 8) {
                ForEach(timePresets, id: \.title) { preset in
                    Button {
                        withAnimation(DS.snappy) { departure = preset.date }
                    } label: {
                        Text(preset.title).chip(selected: abs(departure.timeIntervalSince(preset.date)) < 60)
                    }
                    .buttonStyle(PressableStyle(scale: 0.92, haptic: .selection, shape: AnyShape(Capsule())))
                }
            }

            VStack(spacing: 0) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(departure.dayLabel).font(.title2.weight(.bold))
                        Text(departure.timeLabel).font(.headline).foregroundStyle(Color.brand)
                    }
                    Spacer()
                    if let countdown = departure.countdownLabel {
                        StatusPill(text: "Leaves \(countdown)", color: .orange)
                    }
                }
                .padding(16)
                Divider()
                DatePicker("Departure", selection: $departure, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                    .datePickerStyle(.graphical)
                    .tint(Color.brand)
                    .padding(.horizontal, 8)
                    .onChange(of: departure) { _, _ in Haptics.play(.selection) }
            }
            .surfaceCard()
        }
    }

    private var timePresets: [(title: String, date: Date)] {
        let calendar = Calendar.current
        let now = Date()
        func at(_ dayOffset: Int, _ hour: Int) -> Date {
            let day = calendar.date(byAdding: .day, value: dayOffset, to: calendar.startOfDay(for: now)) ?? now
            return calendar.date(bySettingHour: hour, minute: 0, second: 0, of: day) ?? day
        }
        let roundedHour = calendar.date(bySetting: .minute, value: 0, of: now.addingTimeInterval(3600)) ?? now
        var presets: [(String, Date)] = [("In 1 hour", max(roundedHour, now.addingTimeInterval(3600)))]
        if at(0, 20) > now.addingTimeInterval(1800) { presets.append(("Tonight 8 PM", at(0, 20))) }
        presets.append(("Tomorrow 7 AM", at(1, 7)))
        presets.append(("Tomorrow 6 PM", at(1, 18)))
        presets.append(("This weekend", nextSaturday(at: 9)))
        return presets.map { (title: $0.0, date: $0.1) }
    }

    private func nextSaturday(at hour: Int) -> Date {
        let calendar = Calendar.current
        var components = DateComponents()
        components.weekday = 7
        components.hour = hour
        return calendar.nextDate(after: Date(), matching: components, matchingPolicy: .nextTime) ?? Date()
    }

    // MARK: Step 3 — Ride

    private var maxSeats: Int {
        switch vehicle { case "BIKE": return 1; case "AUTO": return 3; default: return 6 }
    }

    private var rideStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                vehicleCard("CAR", title: "Car", icon: "car.fill")
                vehicleCard("AUTO", title: "Auto", icon: "auto")
                vehicleCard("BIKE", title: "Bike", icon: "scooter")
            }

            VStack(spacing: 0) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Seats for riders").font(.headline)
                        Text("Not counting you").font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    HStack(spacing: 0) {
                        roundStep("minus", enabled: seats > 1) { seats -= 1 }
                        Text("\(seats)")
                            .font(.title3.weight(.bold).monospacedDigit())
                            .frame(minWidth: 30)
                            .contentTransition(.numericText())
                        roundStep("plus", enabled: seats < maxSeats) { seats += 1 }
                    }
                }
                .padding(16)
                if vehicle != "BIKE" {
                    Divider().padding(.leading, 16)
                    Toggle(isOn: $ac) {
                        Label("Air conditioning", systemImage: "snowflake")
                    }
                    .tint(Color.brandFill)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 54)
                    .onChange(of: ac) { _, _ in Haptics.play(.selection) }
                }
                Divider().padding(.leading, 16)
                HStack {
                    Label("Who can join", systemImage: "person.2")
                    Spacer()
                    Picker("Who can join", selection: $genderPref) {
                        Text("Anyone").tag("ANY")
                        Text("Same gender").tag("SAME_GENDER")
                    }
                    .pickerStyle(.menu)
                    .tint(Color.brand)
                    .onChange(of: genderPref) { _, _ in Haptics.play(.selection) }
                }
                .padding(.horizontal, 16)
                .frame(minHeight: 54)
            }
            .surfaceCard(cornerRadius: DS.radiusMedium)

            VStack(spacing: 0) {
                textRow("Phone (optional)", text: $phone, field: .phone, icon: "phone", keyboard: .phonePad)
                Divider().padding(.leading, 52)
                Button {
                    withAnimation(DS.spring) { showExtras.toggle() }
                } label: {
                    HStack {
                        Label("Vehicle details & notes", systemImage: "square.and.pencil")
                            .foregroundStyle(.primary)
                        Spacer()
                        Image(systemName: "chevron.down")
                            .font(.footnote.weight(.bold))
                            .foregroundStyle(.secondary)
                            .rotationEffect(.degrees(showExtras ? 180 : 0))
                    }
                    .padding(.horizontal, 16)
                    .frame(minHeight: 54)
                }
                .buttonStyle(.pressable(scale: 0.99, haptic: .soft))
                if showExtras {
                    Divider().padding(.leading, 52)
                    textRow("Model, e.g. Swift Dzire", text: $vehicleModel, field: .model, icon: "car")
                    Divider().padding(.leading, 52)
                    textRow("Number plate", text: $vehicleNumber, field: .plate, icon: "number", capitalization: .characters)
                    Divider().padding(.leading, 52)
                    textRow("Notes for riders", text: $notes, field: .notes, icon: "text.bubble", axis: .vertical)
                }
            }
            .surfaceCard(cornerRadius: DS.radiusMedium)
        }
        .onChange(of: vehicle) { _, _ in
            seats = min(seats, maxSeats)
            if vehicle == "BIKE" { ac = false }
        }
    }

    private func vehicleCard(_ value: String, title: String, icon: String) -> some View {
        let selected = vehicle == value
        return Button {
            withAnimation(DS.snappy) { vehicle = value }
        } label: {
            VStack(spacing: 8) {
                VehicleGlyph(type: value, size: 26)
                    .frame(height: 30)
                    .scaleEffect(selected ? 1.08 : 1)
                Text(title).font(.subheadline.weight(.semibold))
            }
            .foregroundStyle(selected ? Color.onBrand : Color.primary)
            .frame(maxWidth: .infinity, minHeight: 92)
            .background(selected ? Color.brandFill : Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: DS.radiusMedium, style: .continuous))
        }
        .buttonStyle(PressableStyle(scale: 0.94, haptic: .selection, shape: AnyShape(RoundedRectangle(cornerRadius: DS.radiusMedium))))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private func roundStep(_ icon: String, enabled: Bool, action: @escaping () -> Void) -> some View {
        Button {
            withAnimation(DS.snappy) { action() }
        } label: {
            Image(systemName: icon)
                .font(.subheadline.weight(.bold))
                .frame(width: 40, height: 40)
                .background(Color(.tertiarySystemFill), in: .circle)
        }
        .buttonStyle(PressableStyle(scale: 0.86, haptic: .selection, shape: AnyShape(Circle())))
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
    }

    private func textRow(_ placeholder: String, text: Binding<String>, field: Field, icon: String,
                         keyboard: UIKeyboardType = .default,
                         capitalization: TextInputAutocapitalization = .sentences,
                         axis: Axis = .horizontal) -> some View {
        HStack(alignment: axis == .vertical ? .top : .center, spacing: 14) {
            Image(systemName: icon)
                .foregroundStyle(Color.brand)
                .frame(width: 22)
                .padding(.top, axis == .vertical ? 2 : 0)
            TextField(placeholder, text: text, axis: axis)
                .focused($focus, equals: field)
                .keyboardType(keyboard)
                .textInputAutocapitalization(capitalization)
                .lineLimit(axis == .vertical ? 2...5 : 1...1)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(minHeight: 54)
        .contentShape(.rect)
        .onTapGesture { focus = field }
    }

    /// Server rule: a valid Indian mobile (10 digits starting 6–9).
    private var normalizedPhone: String? {
        var digits = phone.filter(\.isNumber)
        if digits.count == 12, digits.hasPrefix("91") { digits.removeFirst(2) }
        if digits.count == 11, digits.hasPrefix("0") { digits.removeFirst() }
        guard digits.count == 10, let first = digits.first, "6789".contains(first) else { return nil }
        return digits
    }

    // MARK: Step 4 — Price

    private var cost: Double? {
        let clean = costText.replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespaces)
        guard let value = Double(clean), value >= 0, value < 1_000_000 else { return nil }
        return value
    }

    private var suggestedCost: Int? {
        guard let km = distanceKm else { return nil }
        let road = km * 1.3
        let perKm: Double, minimum: Double
        switch vehicle {
        case "AUTO": perKm = 16; minimum = 60
        case "BIKE": perKm = 7; minimum = 40
        default: perKm = ac ? 14 : 12; minimum = 150
        }
        let raw = max(minimum, road * perKm)
        return Int((raw / 10).rounded() * 10)
    }

    private var priceStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 12) {
                Text("Total trip cost").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text("₹")
                        .font(.system(size: 40, weight: .bold, design: .rounded))
                        .foregroundStyle(Color.brand)
                    TextField("0", text: $costText)
                        .font(.system(size: 48, weight: .bold, design: .rounded))
                        .keyboardType(.numberPad)
                        .focused($focus, equals: .cost)
                        .monospacedDigit()
                }
                if let suggestedCost {
                    Button {
                        costText = "\(suggestedCost)"
                        Haptics.play(.selection)
                    } label: {
                        Label("Suggested ₹\(suggestedCost) for ~\(Int(((distanceKm ?? 0) * 1.3).rounded())) km", systemImage: "wand.and.sparkles")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.brand)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 36)
                            .background(Color.brandWash, in: .capsule)
                    }
                    .buttonStyle(PressableStyle(scale: 0.94, haptic: nil, shape: AnyShape(Capsule())))
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .surfaceCard()

            splitPreview

            reviewCard
        }
    }

    private var splitPreview: some View {
        let total = cost ?? 0
        let full = seats + 1
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Everyone splits it equally").font(.headline)
                Spacer()
                Image(systemName: "person.3.fill").foregroundStyle(Color.brand)
            }
            if total > 0 {
                HStack(alignment: .top, spacing: 0) {
                    splitColumn(title: "First rider joins", value: total / 2)
                    Divider().frame(height: 44)
                    splitColumn(title: "When full (\(full))", value: total / Double(full))
                }
                Text("Riders see the price drop as more people join. You pay your share too.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            } else {
                Text("Leave it empty and the ride shows “Price not set”.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .surfaceCard()
        .animation(DS.snappy, value: costText)
    }

    private func splitColumn(title: String, value: Double) -> some View {
        VStack(spacing: 2) {
            Text(value.rupees)
                .font(.title2.weight(.bold).monospacedDigit())
                .contentTransition(.numericText())
            Text(title).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private var reviewCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Review").font(.headline)
            JourneyStrip(origin: origin?.label ?? originText, destination: destination?.label ?? destinationText)
            Divider()
            reviewRow("calendar", departure.shortDayTime)
            reviewRow(vehicle == "BIKE" ? "scooter" : "car.fill",
                      [vehicle.capitalized, vehicleModel.isEmpty ? nil : vehicleModel, ac && vehicle != "BIKE" ? "AC" : nil].compactMap { $0 }.joined(separator: " · "))
            reviewRow("person.2.fill", "\(seats) seat\(seats == 1 ? "" : "s") for riders" + (genderPref == "SAME_GENDER" ? " · same gender" : ""))
            if let normalizedPhone { reviewRow("phone.fill", normalizedPhone) }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .surfaceCard()
    }

    private func reviewRow(_ icon: String, _ text: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).foregroundStyle(Color.brand).frame(width: 22)
            Text(text).font(.subheadline)
            Spacer()
        }
    }

    // MARK: Fast posting

    private static let vitGate = GeocodeResult(label: "VIT Main Gate, VIT Vellore", displayName: "VIT Main Gate",
                                               lat: 12.9692, lng: 79.1559, distanceKm: 0, source: "popular")
    private enum Remember {
        static let vehicle = "yt.post.vehicle", seats = "yt.post.seats", ac = "yt.post.ac"
        static let gender = "yt.post.gender", phone = "yt.post.phone"
    }

    /// Start from what you did last time, or from a ride you're posting again.
    private func applyDefaults() {
        guard origin == nil, destination == nil else { return }
        let d = UserDefaults.standard
        if let v = d.string(forKey: Remember.vehicle) { vehicle = v }
        if d.object(forKey: Remember.seats) != nil { seats = max(1, min(6, d.integer(forKey: Remember.seats))) }
        if d.object(forKey: Remember.ac) != nil { ac = d.bool(forKey: Remember.ac) }
        if let g = d.string(forKey: Remember.gender) { genderPref = g }
        if let p = d.string(forKey: Remember.phone) { phone = p }

        if let ride = store.postDraft {
            store.postDraft = nil
            if let lat = ride.originLat, let lng = ride.originLng {
                origin = GeocodeResult(label: ride.origin, displayName: ride.origin, lat: lat, lng: lng, distanceKm: nil, source: nil)
                originText = ride.origin
            }
            if let lat = ride.destLat, let lng = ride.destLng {
                destination = GeocodeResult(label: ride.destination, displayName: ride.destination, lat: lat, lng: lng, distanceKm: nil, source: nil)
                destinationText = ride.destination
            }
            vehicle = ride.vehicleType.uppercased()
            seats = max(1, min(6, ride.seats))
            ac = ride.ac
            genderPref = ride.genderPref ?? "ANY"
            if let total = ride.totalTripCost, total > 0 { costText = String(Int(total)) }
            // Same time of day, next time it comes round.
            let calendar = Calendar.current
            let parts = calendar.dateComponents([.hour, .minute], from: ride.departureTime)
            if let next = calendar.nextDate(after: Date().addingTimeInterval(1800), matching: parts, matchingPolicy: .nextTime) {
                departure = next
            }
            fitRoute()
            forward = true
            step = .when
        } else {
            origin = Self.vitGate
            originText = Self.vitGate.label
            fitRoute()
        }
    }

    private func rememberChoices() {
        let d = UserDefaults.standard
        d.set(vehicle, forKey: Remember.vehicle)
        d.set(seats, forKey: Remember.seats)
        d.set(ac, forKey: Remember.ac)
        d.set(genderPref, forKey: Remember.gender)
        if let normalizedPhone { d.set(normalizedPhone, forKey: Remember.phone) }
    }

    /// DEBUG only: `-YTScreen post2/post3/post4` jumps to a step with a route filled in.
    private func debugPrefill() async {
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        guard let screen = args.first(where: { $0.hasPrefix("post") && $0.count == 5 }), let n = Int(screen.suffix(1)) else { return }
        origin = GeocodeResult(label: "VIT Main Gate, VIT Vellore", displayName: "VIT Main Gate", lat: 12.9692, lng: 79.1559, distanceKm: 0, source: nil)
        destination = GeocodeResult(label: "Chennai Airport", displayName: "Chennai Airport", lat: 12.9941, lng: 80.1709, distanceKm: 121, source: nil)
        originText = origin!.label
        destinationText = destination!.label
        fitRoute()
        step = Step(rawValue: min(3, n - 1)) ?? .route
        #endif
    }

    // MARK: Publish

    private func publish() async {
        guard !publishing else { return }
        Keyboard.dismiss()
        publishError = nil
        guard let origin, let destination else {
            go(to: .route)
            return
        }
        guard departure > Date().addingTimeInterval(60) else {
            publishError = "That time has passed — pick a new one."
            go(to: .when)
            Feedback.failed()
            return
        }
        publishing = true
        let input = CreateRideInput(
            origin: origin.label,
            destination: destination.label,
            departureTime: departure,
            seats: min(max(1, seats), 6),
            totalTripCost: cost ?? 0,
            vehicleType: vehicle,
            vehicleModel: vehicleModel.trimmingCharacters(in: .whitespaces).isEmpty ? nil : String(vehicleModel.prefix(50)),
            vehicleNumber: vehicleNumber.trimmingCharacters(in: .whitespaces).isEmpty ? nil : String(vehicleNumber.prefix(20)),
            ac: vehicle == "BIKE" ? false : ac,
            driverName: nil,
            contactNumber: normalizedPhone,
            genderPref: genderPref,
            notes: notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : String(notes.prefix(1000)),
            originLat: origin.lat,
            originLng: origin.lng,
            destLat: destination.lat,
            destLng: destination.lng
        )
        do {
            let ride = try await store.createRide(input)
            rememberChoices()
            Feedback.published()
            withAnimation(DS.bouncy) { publishedRide = ride }
        } catch APIError.unauthorized {
            publishError = "Your sign-in expired. Sign in again — your ride details are kept."
            Feedback.failed()
            store.showSignIn = true
        } catch {
            publishError = AppStore.message(for: error)
            Feedback.failed()
        }
        publishing = false
    }
}

private extension GeocodeResult {
    var coordinate: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: lat, longitude: lng) }
}

// MARK: - Published

private struct PublishedView: View {
    var ride: Ride
    var onDone: () -> Void

    @State private var shown = false

    var body: some View {
        VStack(spacing: 22) {
            Spacer()
            ZStack {
                Circle()
                    .fill(Color.brandWash)
                    .frame(width: 150, height: 150)
                    .scaleEffect(shown ? 1 : 0.4)
                Image(systemName: "checkmark")
                    .font(.system(size: 60, weight: .bold))
                    .foregroundStyle(Color.onBrand)
                    .frame(width: 104, height: 104)
                    .background(Color.brandFill, in: .circle)
                    .scaleEffect(shown ? 1 : 0.2)
                    .symbolEffect(.bounce, value: shown)
            }
            VStack(spacing: 8) {
                Text("Your ride is live")
                    .font(.system(.largeTitle, design: .rounded).weight(.bold))
                Text("Riders can see it on the map now. You'll get a notification the moment someone asks to join.")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
            }
            .opacity(shown ? 1 : 0)
            VStack(alignment: .leading, spacing: 12) {
                JourneyStrip(origin: ride.origin, destination: ride.destination)
                Divider()
                HStack {
                    Label(ride.departureTime.shortDayTime, systemImage: "calendar")
                        .font(.subheadline)
                    Spacer()
                    if let price = ride.viewerPrice {
                        Text(price.rupees + " each").font(.subheadline.weight(.bold)).foregroundStyle(Color.brand)
                    }
                }
            }
            .padding(16)
            .surfaceCard()
            .padding(.horizontal, 24)
            .opacity(shown ? 1 : 0)
            .offset(y: shown ? 0 : 20)
            Spacer()
            Button("Done", action: onDone)
                .buttonStyle(.primary)
                .padding(.horizontal, 24)
                .padding(.bottom, 12)
        }
        .onAppear {
            withAnimation(DS.bouncy.delay(0.05)) { shown = true }
        }
    }
}

// MARK: - Flow layout

/// Wraps chips onto new lines.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, maxX: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > width {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            maxX = max(maxX, x - spacing)
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: min(maxX, width), height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x + size.width > bounds.maxX {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}
