import SwiftUI
import MapKit
import CoreLocation
import UIKit

/// Map-first home, Apple Maps style: the map, and a Liquid Glass panel
/// with ONE search field and your avatar on its right. The 10 rides
/// leaving soonest are drawn as colour-coded routes; each list row
/// carries its route's colour so map and list read as one.
struct ExploreView: View {
    @Environment(AppStore.self) private var store

    @State private var cameraPosition: MapCameraPosition = .region(Self.campusRegion)
    @State private var searchText = ""
    @State private var filter: RideFilter = .all
    @State private var selectedRide: Ride?
    @State private var highlightedRideId: String?
    @State private var detent: PanelDetent = .medium
    @State private var dragOffset: CGFloat = 0
    @State private var didFitRoutes = false
    @State private var pickedDate: Date?
    @State private var timeWindow: TimeWindow = .any
    @State private var showDatePicker = false
    @State private var roadRoutes: [String: [CLLocationCoordinate2D]] = [:]
    @FocusState private var searchFocused: Bool
    @StateObject private var locationManager = LocationManager()

    enum RideFilter: String, CaseIterable, Identifiable {
        case all = "All"
        case soon = "Leaving soon"
        case today = "Today"
        case tomorrow = "Tomorrow"
        case cheap = "Under ₹150"
        var id: String { rawValue }
    }

    enum TimeWindow: String, CaseIterable, Identifiable {
        case any = "Any time", morning = "Morning", afternoon = "Afternoon", evening = "Evening", night = "Night"
        var id: String { rawValue }
        var hours: ClosedRange<Int>? {
            switch self {
            case .any: return nil
            case .morning: return 5...11
            case .afternoon: return 12...16
            case .evening: return 17...20
            case .night: return 21...28   // 9 PM – 4 AM
            }
        }
        func contains(_ date: Date) -> Bool {
            guard let hours else { return true }
            var hour = Calendar.current.component(.hour, from: date)
            if self == .night && hour < 5 { hour += 24 }
            return hours.contains(hour)
        }
    }

    private var dateChipTitle: String {
        guard let pickedDate else { return timeWindow == .any ? "Pick date" : timeWindow.rawValue }
        let day = pickedDate.dayLabel
        return timeWindow == .any ? day : "\(day) · \(timeWindow.rawValue)"
    }

    enum PanelDetent: CGFloat, CaseIterable {
        case peek = 0.0   // header only
        case medium = 0.52
        case large = 0.94
    }

    private static let campus = CLLocationCoordinate2D(latitude: 12.9692, longitude: 79.1559)
    private static let campusRegion = MKCoordinateRegion(
        center: campus,
        span: MKCoordinateSpan(latitudeDelta: 0.12, longitudeDelta: 0.12)
    )

    // MARK: Data

    private var filteredRides: [Ride] {
        var list = store.rides.filter { $0.isOpen && !store.blockedUserIds.contains($0.hostId) }
        let query = searchText.trimmingCharacters(in: .whitespaces).lowercased()
        if !query.isEmpty {
            list = list.filter {
                $0.origin.lowercased().contains(query) || $0.destination.lowercased().contains(query)
            }
        }
        let calendar = Calendar.current
        switch filter {
        case .all: break
        case .soon: list = list.filter { $0.departureTime.timeIntervalSinceNow < 3 * 3600 }
        case .today: list = list.filter { calendar.isDateInToday($0.departureTime) }
        case .tomorrow: list = list.filter { calendar.isDateInTomorrow($0.departureTime) }
        case .cheap: list = list.filter { ($0.viewerPrice ?? .infinity) < 150 }
        }
        if let pickedDate {
            list = list.filter { calendar.isDate($0.departureTime, inSameDayAs: pickedDate) }
        }
        if timeWindow != .any {
            list = list.filter { timeWindow.contains($0.departureTime) }
        }
        return list.sorted { $0.departureTime < $1.departureTime }
    }

    /// The 10 open rides leaving earliest — drawn as routes. Colour i
    /// belongs to the i-th earliest ride.
    private var routes: [Ride] {
        Array(store.rides
            .filter { $0.isOpen && $0.departureTime > Date().addingTimeInterval(-3600) }
            .sorted { $0.departureTime < $1.departureTime }
            .prefix(10))
    }

    private var routeColorById: [String: Color] {
        Dictionary(uniqueKeysWithValues: routes.enumerated().map { ($1.id, RoutePalette.colors[$0]) })
    }

    private var cheapestRideId: String? {
        filteredRides.compactMap { ride in ride.viewerPrice.map { ($0, ride.id) } }.min(by: { $0.0 < $1.0 })?.1
    }

    private func badge(for ride: Ride) -> (text: String, tint: Color)? {
        if ride.id == cheapestRideId, filteredRides.count > 1 { return ("Cheapest", .green) }
        return nil
    }

    // MARK: Body

    var body: some View {
        ZStack(alignment: .top) {
            mapView

            HStack(alignment: .top) {
                if locationManager.authorization == .denied || locationManager.authorization == .restricted {
                    locationBanner
                        .transition(.move(edge: .top).combined(with: .opacity))
                }
                Spacer(minLength: 0)
                mapButtons
            }

            GeometryReader { geo in
                VStack(spacing: 0) {
                    Spacer(minLength: 0)
                    ridePanel(available: geo.size.height)
                }
            }
            .padding(.horizontal, 8)
            .padding(.bottom, 4)
        }
        .animation(DS.spring, value: locationManager.authorization)
        .task {
            if !store.demoMode { locationManager.requestIfNeeded() }
            await store.loadRides()
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("ride") { selectedRide = store.rides.first }
            #endif
        }
        .onChange(of: routes.map(\.id)) { _, _ in fitRoutesIfNeeded() }
        .task(id: routes.map(\.id)) { await loadRoadRoutes() }
        .onAppear { fitRoutesIfNeeded() }
        #if DEBUG
        .onChange(of: store.tourCue) { _, cue in
            guard let cue else { return }
            switch cue.name {
            case "openRide":
                if let ride = store.rides.first(where: { $0.id == cue.arg }) {
                    Haptics.play(.selection)
                    highlightedRideId = ride.id
                    selectedRide = ride
                }
            case "highlight": withAnimation(DS.snappy) { highlightedRideId = cue.arg }
            case "closeRide": selectedRide = nil; withAnimation(DS.snappy) { highlightedRideId = nil }
            case "dateFilter": showDatePicker = true
            case "fitRoutes": fitAllRoutes(animated: true)
            case "filterReset": pickedDate = nil; timeWindow = .any
            case "panel":
                withAnimation(DS.spring) { detent = cue.arg == "large" ? .large : cue.arg == "peek" ? .peek : .medium }
            default: break
            }
        }
        #endif
        .onChange(of: searchFocused) { _, focused in
            if focused { withAnimation(DS.spring) { detent = .large } }
        }
        .sheet(item: $selectedRide) { ride in
            RideDetailSheet(ride: ride)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented: $showDatePicker) {
            DateFilterSheet(date: $pickedDate, window: $timeWindow, matching: { day, window in
                store.rides.filter { $0.isOpen && Calendar.current.isDate($0.departureTime, inSameDayAs: day) && window.contains($0.departureTime) }.count
            })
            .presentationDetents([.large])
        }
        .dismissesKeyboardFocus($searchFocused)
    }

    // MARK: Map

    private var mapView: some View {
        Map(position: $cameraPosition) {
            if !store.demoMode { UserAnnotation() }
            ForEach(Array(routes.enumerated()), id: \.element.id) { index, ride in
                if let route = endpoints(for: ride) {
                    let color = RoutePalette.colors[index]
                    let dimmed = highlightedRideId != nil && highlightedRideId != ride.id
                    let road = roadRoutes[ride.id]
                    let points = road ?? arc(from: route.0, to: route.1)
                    let selected = highlightedRideId == ride.id
                    MapPolyline(coordinates: points)
                        .stroke(.white.opacity(dimmed ? 0.25 : 0.95), style: StrokeStyle(lineWidth: selected ? 10 : 7, lineCap: .round, lineJoin: .round))
                    MapPolyline(coordinates: points)
                        .stroke(color.opacity(dimmed ? 0.3 : 1),
                                style: StrokeStyle(lineWidth: selected ? 6 : 4, lineCap: .round, lineJoin: .round, dash: road == nil ? [6, 6] : []))
                    Annotation("", coordinate: route.0, anchor: .center) {
                        Circle()
                            .fill(.white)
                            .frame(width: 10, height: 10)
                            .overlay(Circle().strokeBorder(color, lineWidth: 3))
                            .opacity(dimmed ? 0.4 : 1)
                    }
                    Annotation(ride.destination, coordinate: route.1, anchor: .bottom) {
                        RoutePricePill(ride: ride, color: color, highlighted: highlightedRideId == ride.id)
                            .opacity(dimmed ? 0.45 : 1)
                            .zIndex(highlightedRideId == ride.id ? 1 : 0)
                            .onTapGesture {
                                Haptics.play(.selection)
                                highlightedRideId = ride.id
                                selectedRide = ride
                            }
                    }
                    .annotationTitles(.hidden)
                }
            }
        }
        .mapStyle(.standard(elevation: .flat, emphasis: .muted, pointsOfInterest: .excludingAll))
        .mapControls { MapCompass() }
        .onTapGesture {
            Keyboard.dismiss()
            if highlightedRideId != nil { withAnimation(DS.snappy) { highlightedRideId = nil } }
        }
        .ignoresSafeArea()
    }

    private var mapButtons: some View {
        VStack(spacing: 0) {
            Button(action: recenter) {
                Image(systemName: locationManager.lastLocation == nil ? "location" : "location.fill")
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.brand)
                    .frame(width: 46, height: 46)
            }
            .buttonStyle(PressableStyle(scale: 0.88, shape: AnyShape(Rectangle())))
            .accessibilityLabel("Show my location")
            Divider().frame(width: 30)
            Button(action: fitAllRoutes) {
                Image(systemName: "point.topleft.down.to.point.bottomright.curvepath.fill")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(.primary)
                    .frame(width: 46, height: 46)
            }
            .buttonStyle(PressableStyle(scale: 0.88, shape: AnyShape(Rectangle())))
            .accessibilityLabel("Show all routes")
        }
        .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 23))
        .padding(.trailing, 14)
        .padding(.top, 4)
    }

    private var locationBanner: some View {
        Button {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: "location.slash.fill").foregroundStyle(.orange)
                Text("Location is off — turn it on to see yourself on the map.")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.primary)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Text("Settings").font(.footnote.weight(.bold)).foregroundStyle(Color.brand)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
        }
        .buttonStyle(.pressable)
        .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 20))
        .padding(.leading, 14)
        .padding(.top, 4)
    }

    // MARK: Panel

    private func panelHeight(available: CGFloat) -> CGFloat {
        let headerOnly: CGFloat = 132
        let target: CGFloat
        switch detent {
        case .peek: target = headerOnly
        case .medium: target = max(headerOnly, available * PanelDetent.medium.rawValue)
        case .large: target = available * PanelDetent.large.rawValue
        }
        return min(available, max(headerOnly, target - dragOffset))
    }

    private func ridePanel(available: CGFloat) -> some View {
        VStack(spacing: 0) {
            panelHeader(available: available)
            if detent != .peek || dragOffset < -20 {
                panelContent
                    .transition(.opacity)
            }
        }
        .frame(height: panelHeight(available: available), alignment: .top)
        .frame(maxWidth: .infinity)
        .clipShape(.rect(cornerRadius: DS.radiusSheet, style: .continuous))
        .glassEffect(.regular, in: .rect(cornerRadius: DS.radiusSheet, style: .continuous))
        .animation(DS.spring, value: detent)
    }

    private func panelHeader(available: CGFloat) -> some View {
        VStack(spacing: 12) {
            Capsule()
                .fill(Color.secondary.opacity(0.45))
                .frame(width: 38, height: 5)
                .padding(.top, 8)

            HStack(spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(.secondary)
                    TextField("Where to?", text: $searchText)
                        .font(.body)
                        .focused($searchFocused)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .submitLabel(.search)
                        .onSubmit { Keyboard.dismiss() }
                    if !searchText.isEmpty {
                        Button {
                            searchText = ""
                        } label: {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundStyle(.secondary)
                                .frame(width: 30, height: 30)
                        }
                        .buttonStyle(PressableStyle(scale: 0.85, haptic: .soft, shape: AnyShape(Circle())))
                    }
                }
                .padding(.leading, 14)
                .padding(.trailing, 6)
                .frame(height: 46)
                .background(Color(.tertiarySystemFill), in: .capsule)
                .contentShape(.capsule)
                .onTapGesture { searchFocused = true }

                if searchFocused {
                    Button("Cancel") {
                        searchText = ""
                        Keyboard.dismiss()
                        withAnimation(DS.spring) { detent = .medium }
                    }
                    .font(.body)
                    .foregroundStyle(Color.brand)
                    .buttonStyle(.pressable(haptic: .soft))
                    .transition(.move(edge: .trailing).combined(with: .opacity))
                } else {
                    ProfileButton(size: 40)
                        .transition(.scale.combined(with: .opacity))
                }
            }
            .animation(DS.snappy, value: searchFocused)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Button {
                        showDatePicker = true
                    } label: {
                        Label(dateChipTitle, systemImage: "calendar")
                            .chip(selected: pickedDate != nil || timeWindow != .any)
                    }
                    .buttonStyle(PressableStyle(scale: 0.92, haptic: .selection, shape: AnyShape(Capsule())))
                    ForEach(RideFilter.allCases) { option in
                        Button {
                            withAnimation(DS.snappy) { filter = option }
                        } label: {
                            Text(option.rawValue).chip(selected: filter == option)
                        }
                        .buttonStyle(PressableStyle(scale: 0.92, haptic: .selection, shape: AnyShape(Capsule())))
                    }
                }
            }
            .contentMargins(.horizontal, 16, for: .scrollContent)
            .padding(.horizontal, -16)
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 10)
        .contentShape(.rect)
        .gesture(panelDrag(available: available))
    }

    private func panelDrag(available: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 6)
            .onChanged { value in dragOffset = value.translation.height }
            .onEnded { value in
                let current = panelHeight(available: available) // includes drag
                let projected = current - value.predictedEndTranslation.height * 0.25 + value.translation.height * 0.25
                let options: [(PanelDetent, CGFloat)] = [
                    (.peek, 132),
                    (.medium, available * PanelDetent.medium.rawValue),
                    (.large, available * PanelDetent.large.rawValue),
                ]
                let nearest = options.min(by: { abs($0.1 - projected) < abs($1.1 - projected) })?.0 ?? .medium
                withAnimation(DS.spring) {
                    detent = nearest
                    dragOffset = 0
                }
                Haptics.play(.rigid)
                if nearest != .large { Keyboard.dismiss() }
            }
    }

    @ViewBuilder
    private var panelContent: some View {
        if store.ridesLoading && store.rides.isEmpty {
            ScrollView {
                VStack(spacing: 12) {
                    ForEach(0..<3, id: \.self) { _ in RideCardSkeleton() }
                }
                .padding(.horizontal, 16)
                .padding(.top, 4)
            }
            .scrollDisabled(true)
        } else if let error = store.ridesError, store.rides.isEmpty {
            ScrollView { ErrorStateView(message: error) { Task { await store.loadRides() } } }
                .refreshable { await refresh() }
        } else if filteredRides.isEmpty {
            ScrollView { emptyState }
                .refreshable { await refresh() }
                .scrollDismissesKeyboard(.immediately)
        } else {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 6) {
                        Text(searchText.isEmpty ? "Leaving soon" : "Results")
                            .font(.title3.weight(.bold))
                        Spacer()
                        LiveDot(color: .green, pulsing: true)
                        Text("\(filteredRides.count) open")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                            .contentTransition(.numericText())
                            .monospacedDigit()
                    }
                    .padding(.horizontal, 4)
                    ForEach(filteredRides) { ride in
                        Button {
                            highlightedRideId = ride.id
                            selectedRide = ride
                        } label: {
                            RideRowView(ride: ride, routeColor: routeColorById[ride.id], badge: badge(for: ride))
                        }
                        .buttonStyle(PressableStyle(scale: 0.97, haptic: .soft, shape: AnyShape(RoundedRectangle(cornerRadius: DS.radiusLarge))))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.top, 4)
                .padding(.bottom, 24)
            }
            .refreshable { await refresh() }
            .scrollDismissesKeyboard(.immediately)
        }
    }

    private var emptyState: some View {
        EmptyStateView(
            icon: searchText.isEmpty ? "car.side.fill" : "magnifyingglass",
            title: pickedDate != nil || timeWindow != .any ? "No rides then — yet" : (searchText.isEmpty ? "No rides open right now" : "No rides match"),
            message: searchText.isEmpty
                ? "Rides show up here the moment someone posts one. Be the first — it takes under a minute."
                : "Try another place, or clear the search to see every open ride.",
            actionLabel: searchText.isEmpty ? "Post a ride" : "Clear search",
            action: {
                if pickedDate != nil || timeWindow != .any {
                    pickedDate = nil
                    timeWindow = .any
                }
                if searchText.isEmpty {
                    store.requireSignIn { store.showPost = true }
                } else {
                    searchText = ""
                    filter = .all
                }
            }
        )
    }

    private func refresh() async {
        Haptics.play(.refresh)
        await store.loadRides()
    }

    // MARK: Camera

    private func endpoints(for ride: Ride) -> (CLLocationCoordinate2D, CLLocationCoordinate2D)? {
        guard let oLat = ride.originLat, let oLng = ride.originLng,
              let dLat = ride.destLat, let dLng = ride.destLng else { return nil }
        return (CLLocationCoordinate2D(latitude: oLat, longitude: oLng),
                CLLocationCoordinate2D(latitude: dLat, longitude: dLng))
    }

    /// A gentle arc (quadratic bezier) so overlapping routes fan out.
    private func arc(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D) -> [CLLocationCoordinate2D] {
        let dx = to.longitude - from.longitude
        let dy = to.latitude - from.latitude
        let control = CLLocationCoordinate2D(
            latitude: (from.latitude + to.latitude) / 2 + dx * 0.22,
            longitude: (from.longitude + to.longitude) / 2 - dy * 0.22
        )
        return (0...20).map { i in
            let t = Double(i) / 20, u = 1 - t
            return CLLocationCoordinate2D(
                latitude: u * u * from.latitude + 2 * u * t * control.latitude + t * t * to.latitude,
                longitude: u * u * from.longitude + 2 * u * t * control.longitude + t * t * to.longitude
            )
        }
    }

    private func fitRoutesIfNeeded() {
        guard !didFitRoutes, !routes.isEmpty else { return }
        didFitRoutes = true
        fitAllRoutes(animated: false)
    }

    /// Opening view: centre on the ride leaving soonest, plus every other
    /// route that starts and ends near it — all inside the part of the map
    /// the panel doesn't cover. "Show all routes" zooms out to everything.
    private func focusSoonest(animated: Bool) {
        guard let first = routes.first, let anchor = endpoints(for: first) else { return }
        var points = [anchor.0, anchor.1]
        for ride in routes.dropFirst() {
            guard let e = endpoints(for: ride) else { continue }
            if straightLineKm(from: anchor.0, to: e.0) < 25 && straightLineKm(from: anchor.0, to: e.1) < 40 {
                points += [e.0, e.1]
            }
        }
        frame(points, animated: animated)
    }

    /// Frames coordinates inside the visible strip above the panel.
    private func frame(_ points: [CLLocationCoordinate2D], animated: Bool) {
        guard !points.isEmpty else { return }
        let lats = points.map(\.latitude), lngs = points.map(\.longitude)
        let latRange = max(0.02, lats.max()! - lats.min()!)
        let lngRange = max(0.02, lngs.max()! - lngs.min()!)
        // The medium panel covers roughly the bottom half; keep the routes
        // in the band between the status bar and the panel's top edge.
        let visibleTop = 0.12, visibleBottom = 0.46
        let visibleFraction = visibleBottom - visibleTop
        let latSpan = latRange * 1.6 / visibleFraction
        let lngSpan = max(lngRange * 1.6, latSpan * 0.45)
        let bandMiddle = (visibleTop + visibleBottom) / 2
        let center = CLLocationCoordinate2D(
            latitude: (lats.min()! + lats.max()!) / 2 - (0.5 - bandMiddle) * latSpan,
            longitude: (lngs.min()! + lngs.max()!) / 2
        )
        let region = MKCoordinateRegion(center: center, span: MKCoordinateSpan(latitudeDelta: latSpan, longitudeDelta: lngSpan))
        if animated {
            withAnimation(DS.spring) { cameraPosition = .region(region) }
        } else {
            cameraPosition = .region(region)
        }
    }

    private func fitAllRoutes() { fitAllRoutes(animated: true) }

    /// Real road routes for the 10 rides on the map (Apple directions),
    /// simplified to ≤ 160 points and cached for the session.
    private func loadRoadRoutes() async {
        for ride in routes where roadRoutes[ride.id] == nil {
            guard let ends = endpoints(for: ride) else { continue }
            let key = RoadRouteCache.key(ends.0, ends.1)
            if let cached = RoadRouteCache.shared[key] {
                roadRoutes[ride.id] = cached
                continue
            }
            let request = MKDirections.Request()
            request.source = MKMapItem(location: CLLocation(latitude: ends.0.latitude, longitude: ends.0.longitude), address: nil)
            request.destination = MKMapItem(location: CLLocation(latitude: ends.1.latitude, longitude: ends.1.longitude), address: nil)
            request.transportType = .automobile
            guard let response = try? await MKDirections(request: request).calculate(),
                  let polyline = response.routes.first?.polyline else { continue }
            var coords = [CLLocationCoordinate2D](repeating: kCLLocationCoordinate2DInvalid, count: polyline.pointCount)
            polyline.getCoordinates(&coords, range: NSRange(location: 0, length: polyline.pointCount))
            let step = max(1, coords.count / 160)
            var simplified = stride(from: 0, to: coords.count, by: step).map { coords[$0] }
            if let last = coords.last { simplified.append(last) }
            RoadRouteCache.shared[key] = simplified
            withAnimation(.easeInOut(duration: 0.4)) { roadRoutes[ride.id] = simplified }
            if Task.isCancelled { return }
        }
    }

    private func fitAllRoutes(animated: Bool) {
        let points = routes.compactMap(endpoints(for:)).flatMap { [$0.0, $0.1] }
        guard !points.isEmpty else {
            withAnimation(DS.spring) { cameraPosition = .region(Self.campusRegion) }
            return
        }
        frame(points, animated: animated)
    }

    private func recenter() {
        switch locationManager.authorization {
        case .denied, .restricted:
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        default:
            locationManager.requestIfNeeded()
            withAnimation(DS.spring) {
                if locationManager.lastLocation != nil {
                    cameraPosition = .userLocation(fallback: .region(Self.campusRegion))
                } else {
                    cameraPosition = .region(Self.campusRegion)
                }
            }
        }
    }
}

// MARK: - Date filter

/// "Is anyone going on Friday evening?" — pick a day and a time of day,
/// see how many rides match before you apply it.
private struct DateFilterSheet: View {
    @Binding var date: Date?
    @Binding var window: ExploreView.TimeWindow
    var matching: (Date, ExploreView.TimeWindow) -> Int

    @Environment(\.dismiss) private var dismiss
    @Environment(AppStore.self) private var store
    @State private var draftDate = Date()
    @State private var draftWindow: ExploreView.TimeWindow = .any

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    DatePicker("Day", selection: $draftDate, in: Calendar.current.startOfDay(for: Date())..., displayedComponents: .date)
                        .datePickerStyle(.graphical)
                        .tint(Color.brand)
                        .padding(8)
                        .surfaceCard()
                        .onChange(of: draftDate) { _, _ in Haptics.play(.selection) }

                    Text("Time of day").font(.headline)
                    FlowLayout(spacing: 8) {
                        ForEach(ExploreView.TimeWindow.allCases) { option in
                            Button {
                                withAnimation(DS.snappy) { draftWindow = option }
                            } label: {
                                Text(option.rawValue).chip(selected: draftWindow == option)
                            }
                            .buttonStyle(PressableStyle(scale: 0.92, haptic: .selection, shape: AnyShape(Capsule())))
                        }
                    }

                    let count = matching(draftDate, draftWindow)
                    Label(count == 0 ? "No rides yet for this time" : "\(count) ride\(count == 1 ? "" : "s") match",
                          systemImage: count == 0 ? "car.side" : "checkmark.circle.fill")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(count == 0 ? Color.secondary : Color.green)
                        .contentTransition(.numericText())
                }
                .padding(20)
            }
            .background(Color(.systemGroupedBackground))
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 12) {
                    Button("Clear") {
                        date = nil
                        window = .any
                        dismiss()
                    }
                    .buttonStyle(SecondaryButtonStyle(height: 54))
                    .frame(maxWidth: 120)
                    Button("Show Rides") {
                        date = draftDate
                        window = draftWindow
                        dismiss()
                    }
                    .buttonStyle(.primary)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 10)
                .background(.bar)
            }
            .navigationTitle("When are you going?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button { dismiss() } label: { Image(systemName: "xmark") } }
            }
            .onAppear {
                draftDate = date ?? Date()
                draftWindow = window
            }
            #if DEBUG
            .onChange(of: store.tourCue) { _, cue in
                guard let cue else { return }
                switch cue.name {
                case "filterDay":
                    let offset = Int(cue.arg ?? "0") ?? 0
                    draftDate = Calendar.current.date(byAdding: .day, value: offset, to: Date()) ?? Date()
                case "filterWindow":
                    if let option = ExploreView.TimeWindow(rawValue: cue.arg ?? "") {
                        Haptics.play(.selection)
                        withAnimation(DS.snappy) { draftWindow = option }
                    }
                case "filterApply":
                    date = draftDate
                    window = draftWindow
                    dismiss()
                case "filterClear":
                    date = nil
                    window = .any
                    dismiss()
                default: break
                }
            }
            #endif
        }
    }
}

// MARK: - Route price pill

private struct RoutePricePill: View {
    var ride: Ride
    var color: Color
    var highlighted: Bool

    var body: some View {
        Text(ride.viewerPrice?.rupees ?? "₹–")
            .font(.caption.weight(.bold))
            .monospacedDigit()
            .foregroundStyle(.white)
            .padding(.horizontal, 9)
            .padding(.vertical, 5)
            .background(color, in: .capsule)
            .overlay(Capsule().strokeBorder(.white, lineWidth: 1.5))
            .shadow(color: .black.opacity(0.2), radius: 3, y: 1)
            .scaleEffect(highlighted ? 1.18 : 1)
            .animation(DS.bouncy, value: highlighted)
            .frame(minWidth: DS.touchTarget, minHeight: DS.touchTarget)
            .contentShape(.rect)
            .accessibilityLabel("Ride to \(ride.destination), \(ride.viewerPrice?.rupees ?? "price not set")")
    }
}

// MARK: - Ride row

struct RideRowView: View {
    var ride: Ride
    var routeColor: Color?
    var badge: (text: String, tint: Color)?

    @Environment(\.colorScheme) private var scheme

    private var accent: Color { routeColor ?? .brandFill }

    private var vehicleIcon: String {
        switch ride.vehicleType.uppercased() {
        case "AUTO": return "car.side.rear.open.fill"
        case "BIKE": return "scooter"
        default: return "car.fill"
        }
    }

    private var distanceKm: Int? {
        guard let a = ride.originLat, let b = ride.originLng, let c = ride.destLat, let d = ride.destLng else { return nil }
        let km = straightLineKm(from: .init(latitude: a, longitude: b), to: .init(latitude: c, longitude: d)) * 1.3
        return max(1, Int(km.rounded()))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            // Header: vehicle tile · time · price
            HStack(alignment: .center, spacing: 12) {
                VehicleGlyph(type: ride.vehicleType, size: 18)
                    .foregroundStyle(.white)
                    .frame(width: 44, height: 44)
                    .background(accent.gradient, in: .rect(cornerRadius: 13, style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text(ride.departureTime.timeLabel)
                        .font(.system(.title3, design: .rounded).weight(.bold))
                        .monospacedDigit()
                    HStack(spacing: 4) {
                        Text(ride.departureTime.dayLabel)
                        if let countdown = ride.departureTime.countdownLabel {
                            Text("· \(countdown)").foregroundStyle(.orange)
                        }
                    }
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 1) {
                    if let price = ride.viewerPrice {
                        Text(price.rupees)
                            .font(.system(.title2, design: .rounded).weight(.heavy))
                            .monospacedDigit()
                            .contentTransition(.numericText())
                        Text("per seat")
                            .font(.caption2.weight(.medium))
                            .foregroundStyle(.secondary)
                    } else {
                        Text("Price not set").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                    }
                }
                .fixedSize()
            }

            // Route
            HStack(alignment: .center, spacing: 12) {
                VStack(spacing: 3) {
                    Circle().strokeBorder(accent, lineWidth: 2.5).frame(width: 10, height: 10)
                    VStack(spacing: 3) {
                        ForEach(0..<3, id: \.self) { _ in Circle().fill(accent.opacity(0.5)).frame(width: 2.5, height: 2.5) }
                    }
                    Circle().fill(accent).frame(width: 10, height: 10)
                }
                VStack(alignment: .leading, spacing: 12) {
                    Text(ride.origin).font(.subheadline.weight(.semibold)).lineLimit(1)
                    Text(ride.destination).font(.subheadline.weight(.semibold)).lineLimit(1)
                }
                Spacer(minLength: 4)
                if let distanceKm {
                    Text("\(distanceKm) km")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(Color(.tertiarySystemFill), in: .capsule)
                }
            }
            .padding(12)
            .background(Color(.tertiarySystemFill).opacity(0.5), in: .rect(cornerRadius: 16, style: .continuous))

            // Footer: host · tags · seats
            HStack(spacing: 8) {
                TrustLine(host: ride.host, size: 24)
                Spacer(minLength: 6)
                if let badge, badge.text != ride.departureTime.countdownLabel?.capitalized {
                    RideBadge(text: badge.text, tint: badge.tint)
                }
                if ride.ac && ride.vehicleType.uppercased() == "CAR" {
                    Image(systemName: "snowflake").font(.caption2.weight(.bold)).foregroundStyle(.cyan)
                }
                HStack(spacing: 4) {
                    Image(systemName: "person.fill").font(.caption2)
                    Text("\(ride.seatsLeft) left").font(.caption.weight(.semibold)).monospacedDigit()
                }
                .foregroundStyle(ride.seatsLeft <= 1 ? Color.red : Color.primary)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background((ride.seatsLeft <= 1 ? Color.red : Color.primary).opacity(0.08), in: .capsule)
                .fixedSize()
            }
        }
        .padding(14)
        .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 24, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Color.primary.opacity(scheme == .dark ? 0.08 : 0.04), lineWidth: 1))
        .shadow(color: .black.opacity(scheme == .dark ? 0 : 0.06), radius: 10, y: 4)
        .foregroundStyle(.primary)
    }
}

// MARK: - Location

/// The one location manager in the app: asks once (When In Use), and
/// publishes only meaningful moves (> 50 m) so GPS jitter never
/// re-renders the map.
final class LocationManager: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var authorization: CLAuthorizationStatus = .notDetermined
    @Published var lastLocation: CLLocationCoordinate2D?

    private let manager = CLLocationManager()

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        manager.distanceFilter = 50
        authorization = manager.authorizationStatus
    }

    func requestIfNeeded() {
        guard manager.authorizationStatus == .notDetermined else { return }
        manager.requestWhenInUseAuthorization()
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        authorization = manager.authorizationStatus
        if authorization == .authorizedWhenInUse || authorization == .authorizedAlways {
            manager.startUpdatingLocation()
        } else {
            manager.stopUpdatingLocation()
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let latest = locations.last else { return }
        if let current = lastLocation,
           latest.distance(from: CLLocation(latitude: current.latitude, longitude: current.longitude)) < 50 {
            return
        }
        lastLocation = latest.coordinate
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

/// Session cache of road routes, keyed by endpoints.
@MainActor
final class RoadRouteCache {
    static let shared = RoadRouteCache()
    private var store: [String: [CLLocationCoordinate2D]] = [:]
    subscript(key: String) -> [CLLocationCoordinate2D]? {
        get { store[key] }
        set { store[key] = newValue }
    }
    static func key(_ a: CLLocationCoordinate2D, _ b: CLLocationCoordinate2D) -> String {
        String(format: "%.4f,%.4f>%.4f,%.4f", a.latitude, a.longitude, b.latitude, b.longitude)
    }
}
