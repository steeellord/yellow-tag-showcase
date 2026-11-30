import Foundation
import CoreLocation

/// Launch flags for the simulator, DEBUG builds only.
///
/// `-YTDemo` fills the app with sample data; `-YTTour` plays the promo
/// story. `-YTArmVideo` saves a one-shot flag and schedules the opening
/// nudge, so the NEXT launch — the one iOS makes when you tap that
/// notification, which carries no launch arguments — starts the story.
enum DemoFlags {
    /// Read once per launch (the armed flag is consumed). The flag is a
    /// file, Documents/yt-video-armed, created by `-YTArmVideo` or from
    /// the shell (`touch` inside the app's data container).
    static let videoLaunch: Bool = {
        #if DEBUG
        guard let url = armedFile, FileManager.default.fileExists(atPath: url.path) else { return false }
        try? FileManager.default.removeItem(at: url)
        return true
        #else
        return false
        #endif
    }()

    private static var armedFile: URL? {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.appendingPathComponent("yt-video-armed")
    }

    static var demo: Bool {
        #if DEBUG
        return videoLaunch || ProcessInfo.processInfo.arguments.contains("-YTDemo")
        #else
        return false
        #endif
    }

    static var tour: Bool {
        #if DEBUG
        return !arming && (videoLaunch || ProcessInfo.processInfo.arguments.contains("-YTTour"))
        #else
        return false
        #endif
    }

    static var arming: Bool {
        #if DEBUG
        return ProcessInfo.processInfo.arguments.contains("-YTArmVideo")
        #else
        return false
        #endif
    }

    static func arm() {
        if let url = armedFile { FileManager.default.createFile(atPath: url.path, contents: Data()) }
    }
}

/// Wall-clock marks for editing the recording (Documents/tour.log).
enum TourLog {
    static func mark(_ label: String) {
        #if DEBUG
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("tour.log")
        let line = String(format: "%.3f %@\n", Date().timeIntervalSince1970, label)
        if let handle = try? FileHandle(forWritingTo: url) {
            handle.seekToEndOfFile()
            handle.write(Data(line.utf8))
            try? handle.close()
        } else {
            try? Data(line.utf8).write(to: url)
        }
        #endif
    }
}

/// Sample data for the simulator, DEBUG builds only. Release builds
/// get an empty stub.
///
/// The promo story has two students: the HOST (Aarav) and the RIDER
/// (Diya). Each "phone" has its own view of the world; the world itself
/// (the posted ride, the request, the ride chat) lives here, like the
/// server. Switching phones restores that phone's last view, and a
/// `sync` then plays the real live-update diff — the same banners,
/// sounds and badges a real poll produces.
@MainActor
enum DemoData {
    #if DEBUG
    enum Persona { case host, rider }

    static let meId = "demo-me"
    static let riderId = "demo-diya"

    static func host(_ id: String, _ name: String, _ seed: String?, trust: Int, dept: String = "SCOPE", year: String = "3rd year") -> Host {
        Host(id: id, name: name, trustScore: trust, gender: nil, avatarSeed: seed, dept: dept, year: year,
             uniqueId: nil, role: "STUDENT", isStudent: true, registrationNumber: nil)
    }

    static let me = host(meId, "Aarav Mehta", "yt:AvPeople11", trust: 96, dept: "SCOPE", year: "4th year")
    static let rider = host(riderId, "Diya Menon", "yt:AvCharacters03", trust: 92, dept: "SENSE", year: "2nd year")
    static let people: [Host] = [
        host("h1", "Ishaan Verma", "yt:AvCharacters11", trust: 90, dept: "SENSE"),
        host("h2", "Kabir Rao", "yt:AvPeople02", trust: 88),
        host("h3", "Meera Iyer", "yt:AvCharacters15", trust: 97, dept: "SAS"),
        host("h4", "Rohan Das", "yt:AvPeople08", trust: 74, dept: "SMEC"),
        host("h5", "Ananya Gupta", "yt:AvCharacters19", trust: 85, dept: "VITBS"),
        host("h6", "Arjun Nair", nil, trust: 63),
        host("h7", "Saanvi Reddy", "yt:AvLiquid03", trust: 90),
        host("h8", "Vihaan Kapoor", "yt:AvHost03", trust: 94),
        host("h9", "Ira Sharma", "yt:AvLegend02", trust: 89),
        host("h10", "Kabir Joshi", "yt:AvCharacters07", trust: 91),
    ]

    static func ride(_ id: String, host: Host, _ origin: String, _ o: (Double, Double), _ dest: String, _ d: (Double, Double),
                     at departure: Date, seats: Int, taken: Int, total: Double, vehicle: String,
                     notes: String? = nil, requests: [RideRequest]? = nil) -> Ride {
        let members = 1 + taken
        let pricing = RidePricing(totalTripCost: total, memberCount: members,
                                  viewerPrice: (total / Double(members + 1)).rounded(),
                                  memberPrice: (total / Double(members)).rounded())
        return Ride(id: id, hostId: host.id, host: host, origin: origin, destination: dest,
                    departureTime: departure, vehicleType: vehicle,
                    vehicleModel: vehicle == "CAR" ? "Swift Dzire" : nil, vehicleNumber: nil, ac: vehicle == "CAR",
                    driverName: nil, contactNumber: nil, seats: seats, seatsTaken: taken, price: pricing.viewerPrice,
                    totalTripCost: total, genderPref: "ANY", notes: notes,
                    status: "OPEN", originLat: o.0, originLng: o.1, destLat: d.0, destLng: d.1, pricing: pricing,
                    requests: requests, createdAt: Date(), updatedAt: Date())
    }

    static let vit = (12.9692, 79.1559)

    /// Today / tomorrow at a clock time (always in the future).
    static func at(_ dayOffset: Int, _ hour: Int, _ minute: Int = 0) -> Date {
        let calendar = Calendar.current
        let day = calendar.date(byAdding: .day, value: dayOffset, to: calendar.startOfDay(for: Date())) ?? Date()
        let date = calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
        return date > Date().addingTimeInterval(1200) ? date : date.addingTimeInterval(86_400)
    }

    /// Ten real trips VIT students take, each drawn on its real road route.
    static var rides: [Ride] {
        let p = people
        let soon = Date().addingTimeInterval(50 * 60)
        return [
            ride("r1", host: p[0], "VIT Main Gate", vit, "Katpadi Station", (12.9719, 79.1378), at: soon, seats: 3, taken: 1, total: 150, vehicle: "AUTO",
                 notes: "Meeting at the main gate, auto is already booked."),
            ride("r2", host: p[1], "VIT Main Gate", vit, "Vellore Fort", (12.9206, 79.1300), at: soon.addingTimeInterval(5400), seats: 2, taken: 0, total: 120, vehicle: "AUTO"),
            ride("r3", host: p[2], "VIT Main Gate", vit, "CMC Vellore", (12.9246, 79.1356), at: soon.addingTimeInterval(9000), seats: 3, taken: 2, total: 100, vehicle: "AUTO"),
            ride("r5", host: p[4], "VIT Main Gate", vit, "Chennai Airport", (12.9941, 80.1709), at: at(0, 21), seats: 3, taken: 1, total: 2400, vehicle: "CAR"),
            ride("r6", host: p[5], "VIT Main Gate", vit, "Chennai Central", (13.0827, 80.2757), at: at(1, 9, 30), seats: 4, taken: 2, total: 2600, vehicle: "CAR"),
            ride("r7", host: p[6], "VIT Main Gate", vit, "Tirupati", (13.6288, 79.4192), at: at(1, 11), seats: 3, taken: 0, total: 1800, vehicle: "CAR"),
            ride("r8", host: p[7], "VIT Main Gate", vit, "Bengaluru Majestic", (12.9767, 77.5713), at: at(1, 14), seats: 4, taken: 3, total: 4200, vehicle: "CAR"),
            ride("r9", host: p[3], "VIT Main Gate", vit, "Pondicherry", (11.9416, 79.8083), at: at(1, 16), seats: 3, taken: 1, total: 2800, vehicle: "CAR"),
            ride("r10", host: p[8], "VIT Main Gate", vit, "Chittoor", (13.2172, 79.0931), at: at(1, 17, 30), seats: 2, taken: 0, total: 900, vehicle: "CAR"),
        ]
    }

    // MARK: The shared world (what the server would hold)

    static var current: Persona = .host
    /// The ride Aarav posts in the story, with its requests.
    static var posted: Ride?
    /// Per phone: the chat messages that phone has seen (for unread counts).
    static var seen: [Persona: Int] = [:]
    /// Each phone's last view of its trips and chats.
    struct Phone { var hosted: [Ride] = []; var requests: [MyRequest] = []; var conversations: [Conversation] = []; var unread = 0 }
    static var phones: [Persona: Phone] = [:]
    static let systemId = "system"

    static var chatId: String? { posted.map { "ride-\($0.id)" } }

    static func persona(_ p: Persona) -> Host { p == .host ? me : rider }
    static var myHost: Host { persona(current) }

    static func profile(for p: Persona) -> ProfileUser {
        p == .host
            ? ProfileUser(id: meId, email: "aarav.mehta@vitstudent.ac.in", name: me.name, dept: "SCOPE", year: "4th year",
                          phone: "9876543210", gender: "MALE", registrationNumber: "21BCE1234", isProfileComplete: true,
                          uniqueId: "YT-1234", trustScore: 96, role: "STUDENT", avatarSeed: me.avatarSeed, isStudent: true,
                          isBanned: false, ridesHosted: 12, ridesJoined: 7, createdAt: Date())
            : ProfileUser(id: riderId, email: "diya.menon@vitstudent.ac.in", name: rider.name, dept: "SENSE", year: "2nd year",
                          phone: "9123456780", gender: "FEMALE", registrationNumber: "23BEC0420", isProfileComplete: true,
                          uniqueId: "YT-2077", trustScore: 92, role: "STUDENT", avatarSeed: rider.avatarSeed, isStudent: true,
                          isBanned: false, ridesHosted: 0, ridesJoined: 4, createdAt: Date())
    }

    static func load(into store: AppStore) {
        current = .host
        posted = nil
        seen = [:]
        phones = [:]
        store.avatarChoice = nil
        UserDefaults.standard.set(AppearancePref.system.rawValue, forKey: AppearancePref.key)
        store.blockedUserIds = []
        store.demoMessages = [:]
        store.rides = rides
        store.ridesLoadedOnce = true
        store.profile = profile(for: .host)
        store.hostedRides = []
        store.myRequests = []
        store.conversations = []
        store.unreadCount = 0
        store.demoRemember()
    }

    /// Switch phones: that persona's view of the world, without any
    /// banners (the next `sync` brings the news).
    static func become(_ p: Persona, store: AppStore, catchUp: Bool = false) {
        phones[current] = Phone(hosted: store.hostedRides, requests: store.myRequests,
                                conversations: store.conversations, unread: store.unreadCount)
        current = p
        let phone = phones[p] ?? Phone()
        store.hostedRides = phone.hosted
        store.myRequests = phone.requests
        store.conversations = phone.conversations
        store.unreadCount = phone.unread
        store.avatarChoice = nil
        store.toast = nil
        store.profile = profile(for: p)
        if catchUp { sync(store: store, announce: false) }
        store.demoRemember()
    }

    /// The live poll: what this phone sees now, with the real diff
    /// announcements (request banner, "You're in!", message banners).
    static func sync(store: AppStore, announce: Bool) {
        let me = myHost.id
        let hosted = posted.map { $0.hostId == me ? [$0] : [] } ?? []
        var requests: [MyRequest] = []
        if let posted, let mine = posted.requests?.first(where: { $0.requesterId == me }) {
            requests = [MyRequest(id: mine.id, rideId: posted.id, requesterId: me, status: mine.status, seats: mine.seats,
                                  userName: mine.userName, otp: mine.otp, isBoarded: false, createdAt: mine.createdAt, ride: posted)]
        }
        var conversations: [Conversation] = []
        if let posted, let id = chatId, posted.requests?.contains(where: \.isApproved) == true,
           posted.hostId == me || requests.contains(where: \.isApproved) {
            let all = store.demoMessages[id] ?? []
            let chat = all.filter { !$0.content.hasPrefix("ℹ️") }
            let read = store.openConversationId == id ? chat.count : (seen[current] ?? 0)
            if store.openConversationId == id { seen[current] = chat.count }
            let unread = chat.dropFirst(read).filter { $0.senderId != me }.count
            let last = all.last
            conversations = [Conversation(
                id: id, type: "GROUP", name: "VIT Main Gate → \(posted.destination)", otherUser: nil,
                lastMessage: last.map { LastMessage(content: $0.content, senderId: $0.senderId, createdAt: $0.createdAt) },
                updatedAt: last?.createdAt ?? Date(), isUnread: unread > 0, unreadCount: unread,
                rideId: posted.id, departureTime: posted.departureTime, members: [Self.me, Self.rider])]
        }
        store.demoApply(hosted: hosted, requests: requests, conversations: conversations, announce: announce)
    }

    /// Marks the ride chat read on this phone.
    static func markSeen(store: AppStore) {
        guard let id = chatId else { return }
        seen[current] = (store.demoMessages[id] ?? []).filter { !$0.content.hasPrefix("ℹ️") }.count
    }

    // MARK: Server-side actions (what the API would do)

    static func createRide(_ input: CreateRideInput) -> Ride {
        let ride = ride("yt-\(Int(Date().timeIntervalSince1970))", host: myHost, input.origin, (input.originLat, input.originLng),
                        input.destination, (input.destLat, input.destLng), at: input.departureTime, seats: input.seats, taken: 0,
                        total: input.totalTripCost, vehicle: input.vehicleType, notes: input.notes, requests: [])
        posted = ride
        return ride
    }

    static func join(_ ride: Ride, seats: Int) -> Ride? {
        guard var posted, posted.id == ride.id else { return nil }
        let request = RideRequest(id: "req-diya", rideId: posted.id, requesterId: myHost.id, status: "PENDING", seats: seats,
                                  userName: myHost.name, otp: nil, isBoarded: false, createdAt: Date(), requester: myHost)
        posted = with(posted, requests: (posted.requests ?? []) + [request]).withSeatsTaken(posted.seatsTaken + seats)
        Self.posted = posted
        return posted
    }

    static func manage(_ request: RideRequest, approve: Bool, store: AppStore) -> Ride? {
        guard let posted else { return nil }
        let updated = (posted.requests ?? []).map { r -> RideRequest in
            guard r.id == request.id else { return r }
            return RideRequest(id: r.id, rideId: r.rideId, requesterId: r.requesterId, status: approve ? "APPROVED" : "REJECTED",
                               seats: r.seats, userName: r.userName, otp: approve ? "4827" : nil, isBoarded: false,
                               createdAt: r.createdAt, requester: r.requester)
        }
        var ride = with(posted, requests: updated)
        if !approve { ride = ride.withSeatsTaken(max(0, ride.seatsTaken - request.seats)) }
        Self.posted = ride
        if approve, let id = chatId, let each = ride.memberPrice {
            let name = request.requester?.name ?? request.userName ?? "A rider"
            post("ℹ️ \(name) joined · fare is now \(each.rupees) each", from: systemId, in: id, store: store)
        }
        return ride
    }

    static func update(_ ride: Ride, input: CreateRideInput, store: AppStore) -> Ride {
        let old = ride.departureTime
        let new = Self.ride(ride.id, host: ride.host ?? myHost, ride.origin, (ride.originLat ?? 0, ride.originLng ?? 0),
                            ride.destination, (ride.destLat ?? 0, ride.destLng ?? 0), at: input.departureTime, seats: input.seats,
                            taken: ride.seatsTaken, total: input.totalTripCost, vehicle: ride.vehicleType, notes: input.notes,
                            requests: ride.requests)
        if ride.id == posted?.id {
            posted = new
            if let id = chatId, abs(old.timeIntervalSince(input.departureTime)) > 59 {
                let who = (ride.host?.name ?? "The host").components(separatedBy: " ")[0]
                post("ℹ️ \(who) moved the ride to \(input.departureTime.dayLabel), \(input.departureTime.timeLabel)", from: systemId, in: id, store: store)
            }
        }
        return new
    }

    /// A message lands in the ride chat (from anyone).
    static func post(_ text: String, from senderId: String, in conversationId: String, store: AppStore) {
        let message = ChatMessage(id: UUID().uuidString, conversationId: conversationId, senderId: senderId, senderName: nil,
                                  content: text, readAt: nil, createdAt: Date(), sender: nil)
        store.demoMessages[conversationId, default: []].append(message)
    }

    private static func with(_ ride: Ride, requests: [RideRequest]) -> Ride {
        Ride(id: ride.id, hostId: ride.hostId, host: ride.host, origin: ride.origin, destination: ride.destination,
             departureTime: ride.departureTime, vehicleType: ride.vehicleType, vehicleModel: ride.vehicleModel,
             vehicleNumber: ride.vehicleNumber, ac: ride.ac, driverName: ride.driverName, contactNumber: ride.contactNumber,
             seats: ride.seats, seatsTaken: ride.seatsTaken, price: ride.price, totalTripCost: ride.totalTripCost,
             genderPref: ride.genderPref, notes: ride.notes, status: ride.status, originLat: ride.originLat,
             originLng: ride.originLng, destLat: ride.destLat, destLng: ride.destLng, pricing: ride.pricing,
             requests: requests, createdAt: ride.createdAt, updatedAt: Date())
    }

    static func messages(for conversationId: String, store: AppStore) -> [ChatMessage] {
        store.demoMessages[conversationId] ?? []
    }
    #else
    static func load(into store: AppStore) {}
    static func messages(for conversationId: String, store: AppStore) -> [ChatMessage] { [] }
    #endif
}
