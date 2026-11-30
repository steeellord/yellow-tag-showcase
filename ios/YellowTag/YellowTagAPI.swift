import Foundation
import AuthenticationServices
import Security
import UIKit

// MARK: - Errors

enum APIError: LocalizedError {
    case unauthorized
    case server(String)
    case network(Error)
    case decoding

    var errorDescription: String? {
        switch self {
        case .unauthorized: return "Your session expired. Please sign in again."
        case .server(let message): return message
        case .network: return "Couldn't reach Yellow Tag. Check your connection and try again."
        case .decoding: return "The server sent something unexpected. Please try again."
        }
    }
}

// MARK: - JSON date handling

extension JSONDecoder {
    static func ytDecoder() -> JSONDecoder {
        let decoder = JSONDecoder()
        let withFractional: ISO8601DateFormatter = {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            return formatter
        }()
        let plain: ISO8601DateFormatter = {
            let formatter = ISO8601DateFormatter()
            formatter.formatOptions = [.withInternetDateTime]
            return formatter
        }()
        decoder.dateDecodingStrategy = .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            if let date = withFractional.date(from: text) ?? plain.date(from: text) {
                return date
            }
            throw DecodingError.dataCorruptedError(
                in: container, debugDescription: "Unparseable date: \(text)"
            )
        }
        return decoder
    }
}

extension JSONEncoder {
    static func ytEncoder() -> JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        return encoder
    }
}

// MARK: - Models

struct RidePricing: Codable, Hashable {
    let totalTripCost: Double?
    let memberCount: Int
    let viewerPrice: Double?
    let memberPrice: Double?
}

struct Host: Codable, Hashable, Identifiable {
    let id: String
    let name: String?
    let trustScore: Int?
    let gender: String?
    let avatarSeed: String?
    let dept: String?
    let year: String?
    let uniqueId: String?
    let role: String?
    let isStudent: Bool?
    let registrationNumber: String?
}

struct Ride: Codable, Hashable, Identifiable {
    let id: String
    let hostId: String
    let host: Host?
    let origin: String
    let destination: String
    let departureTime: Date
    let vehicleType: String
    let vehicleModel: String?
    let vehicleNumber: String?
    let ac: Bool
    let driverName: String?
    let contactNumber: String?
    let seats: Int
    let seatsTaken: Int
    let price: Double?
    let totalTripCost: Double?
    let genderPref: String?
    let notes: String?
    let status: String
    let originLat: Double?
    let originLng: Double?
    let destLat: Double?
    let destLng: Double?
    let pricing: RidePricing?
    let requests: [RideRequest]?
    let createdAt: Date?
    let updatedAt: Date?

    var seatsLeft: Int { max(0, seats - seatsTaken) }

    /// A copy with a new seat count and the split recomputed the way the
    /// server does it (members = host + seats taken).
    func withSeatsTaken(_ taken: Int) -> Ride {
        let members = 1 + taken
        let total = pricing?.totalTripCost
        let newPricing = RidePricing(
            totalTripCost: total,
            memberCount: members,
            viewerPrice: total.map { ($0 / Double(members + 1)).rounded() },
            memberPrice: total.map { ($0 / Double(members)).rounded() }
        )
        return Ride(id: id, hostId: hostId, host: host, origin: origin, destination: destination, departureTime: departureTime,
                    vehicleType: vehicleType, vehicleModel: vehicleModel, vehicleNumber: vehicleNumber, ac: ac, driverName: driverName,
                    contactNumber: contactNumber, seats: seats, seatsTaken: taken, price: price, totalTripCost: totalTripCost,
                    genderPref: genderPref, notes: notes, status: status, originLat: originLat, originLng: originLng,
                    destLat: destLat, destLng: destLng, pricing: newPricing, requests: requests, createdAt: createdAt, updatedAt: updatedAt)
    }
    var isOpen: Bool { status == "OPEN" }
    var memberCount: Int { (pricing?.memberCount) ?? (1 + seatsTaken) }

    /// What a viewer pays if they join now (server-computed split).
    var viewerPrice: Double? { pricing?.viewerPrice }
    /// What a current member pays (server-computed split).
    var memberPrice: Double? { pricing?.memberPrice }

    /// One-line split explanation, mirroring the server's wording.
    var splitLine: String? {
        guard let total = pricing?.totalTripCost, total > 0 else { return nil }
        let perPerson = viewerPrice ?? memberPrice
        guard let perPerson, perPerson > 0 else { return nil }
        let splitBetween = memberCount + 1
        if splitBetween <= 1 {
            return "\(perPerson.rupees) per person · \(total.rupees) total — just the host so far"
        }
        return "\(perPerson.rupees) per person · \(total.rupees) total, split between \(splitBetween)"
    }
}

struct RideRequest: Codable, Hashable, Identifiable {
    let id: String
    let rideId: String?
    let requesterId: String?
    let status: String
    let seats: Int
    let userName: String?
    let otp: String?
    let isBoarded: Bool
    let createdAt: Date?
    let requester: Host?

    var isPending: Bool { status == "PENDING" }
    var isApproved: Bool { status == "APPROVED" }
}

struct MyRequest: Codable, Hashable, Identifiable {
    let id: String
    let rideId: String?
    let requesterId: String?
    let status: String
    let seats: Int
    let userName: String?
    let otp: String?
    let isBoarded: Bool
    let createdAt: Date?
    let ride: Ride

    var isPending: Bool { status == "PENDING" }
    var isApproved: Bool { status == "APPROVED" }
}

struct ProfileUser: Codable, Hashable, Identifiable {
    let id: String
    let email: String
    let name: String?
    let dept: String?
    let year: String?
    let phone: String?
    let gender: String?
    let registrationNumber: String?
    let isProfileComplete: Bool?
    let uniqueId: String?
    let trustScore: Int
    let role: String
    let avatarSeed: String?
    let isStudent: Bool?
    let isBanned: Bool?
    let ridesHosted: Int?
    let ridesJoined: Int?
    let createdAt: Date?

    var isAdmin: Bool { role == "ADMIN" || email.lowercased() == "admin@example.com" }
}

struct Conversation: Codable, Hashable, Identifiable {
    let id: String
    let type: String
    let name: String
    let otherUser: Host?
    let lastMessage: LastMessage?
    /// Null on the server for a conversation with no messages yet.
    let updatedAt: Date?
    let isUnread: Bool
    let unreadCount: Int
    /// Ride group chats: the ride, its departure, and everyone in it.
    var rideId: String? = nil
    var departureTime: Date? = nil
    var members: [Host]? = nil

    var isRideChat: Bool { rideId != nil || id.hasPrefix("ride-") }
}

struct LastMessage: Codable, Hashable {
    let content: String
    let senderId: String
    let createdAt: Date
}

struct ChatMessage: Codable, Hashable, Identifiable {
    let id: String
    let conversationId: String?
    let senderId: String
    let senderName: String?
    let content: String
    let readAt: Date?
    let createdAt: Date
    let sender: Host?
}

struct GeocodeResult: Decodable, Hashable, Identifiable {
    var id: String { "\(label)|\(lat),\(lng)" }
    let label: String
    let displayName: String
    let lat: Double
    let lng: Double
    let distanceKm: Double?
    let source: String?
}

struct AdminStats: Decodable, Hashable {
    let totalUsers: Int
    let bannedUsers: Int
    let activeRides: Int
    let completedRides: Int
    let totalReports: Int
    let totalMessages: Int
}

struct AppNotification: Decodable, Hashable, Identifiable {
    let id: String
    let type: String
    let message: String
    let createdAt: Date
}

enum ReportReason: String, CaseIterable, Identifiable {
    case fakeGender = "FAKE_GENDER", fakeProfile = "FAKE_PROFILE", unsafe = "UNSAFE_BEHAVIOUR"
    case harassment = "HARASSMENT", noShow = "NO_SHOW", payment = "PAYMENT_ISSUE", spam = "SPAM", other = "OTHER"
    var id: String { rawValue }
    var title: String {
        switch self {
        case .fakeGender: return "Fake gender"
        case .fakeProfile: return "Fake profile or identity"
        case .unsafe: return "Unsafe driving or behaviour"
        case .harassment: return "Harassment"
        case .noShow: return "Didn't show up"
        case .payment: return "Payment problem"
        case .spam: return "Spam or scam"
        case .other: return "Something else"
        }
    }
    var icon: String {
        switch self {
        case .fakeGender: return "person.crop.circle.badge.questionmark"
        case .fakeProfile: return "person.text.rectangle"
        case .unsafe: return "exclamationmark.triangle"
        case .harassment: return "hand.raised"
        case .noShow: return "clock.badge.xmark"
        case .payment: return "indianrupeesign.circle"
        case .spam: return "envelope.badge.shield.half.filled"
        case .other: return "ellipsis.bubble"
        }
    }
}

struct AdminReport: Decodable, Hashable, Identifiable {
    struct Person: Decodable, Hashable { let id: String; let name: String?; let email: String? }
    let id: String
    let reason: String
    let createdAt: Date
    let reporter: Person?
    let reportedUser: Person?
}

// MARK: - Request bodies

struct CreateRideInput: Encodable {
    var origin: String
    var destination: String
    var departureTime: Date
    var seats: Int
    var totalTripCost: Double
    var vehicleType: String
    var vehicleModel: String?
    var vehicleNumber: String?
    var ac: Bool
    var driverName: String?
    var contactNumber: String?
    var genderPref: String
    var notes: String?
    var originLat: Double
    var originLng: Double
    var destLat: Double
    var destLng: Double
}

/// The 15 test rides the Admin console can seed: realistic VIT
/// routes with real coordinates, spread over the next three days
/// (earliest first, so the home map's 10 earliest routes cover
/// them), varied times, prices and seats. Every one carries
/// notes "Test ride". Coordinates are real places, never invented.
struct TestRideSeed {
    static func inputs() -> [CreateRideInput] {
        let now = Date()
        let calendar = Calendar.current
        let tomorrow = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: now)) ?? now
        let dayAfter = calendar.date(byAdding: .day, value: 2, to: calendar.startOfDay(for: now)) ?? now
        let dayThree = calendar.date(byAdding: .day, value: 3, to: calendar.startOfDay(for: now)) ?? now
        func at(_ day: Date, _ hour: Int, _ minute: Int = 0) -> Date {
            calendar.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
        }
        // VIT Main Gate 12.9690, 79.1570 · Katpadi Station 12.9683, 79.1361
        // Vellore Fort 12.9205, 79.1282 · CMC Vellore 12.9250, 79.1359
        // Chennai Koyambedu 13.0703, 80.1948 · Chennai Central 13.0827, 80.2757
        // Chennai Airport 12.9941, 80.1709 · Chennai Anna Nagar 13.0850, 80.2101
        // Bengaluru Majestic 12.9767, 77.5713 · Tirupati 13.6288, 79.4192
        // Pondicherry 11.9416, 79.8083 · Chittoor 13.2172, 79.0931
        // Ranipet 12.9372, 79.3301 · Ambur 12.7866, 78.7167 · Vaniyambadi 12.6872, 78.6219
        let vit = (lat: 12.9690, lng: 79.1570)
        func ride(
            _ origin: String, _ oLat: Double, _ oLng: Double,
            _ dest: String, _ dLat: Double, _ dLng: Double,
            _ when: Date, _ seats: Int, _ cost: Double, _ vehicle: String
        ) -> CreateRideInput {
            CreateRideInput(
                origin: origin, destination: dest, departureTime: when,
                seats: seats, totalTripCost: cost, vehicleType: vehicle,
                vehicleModel: nil, vehicleNumber: nil, ac: true,
                driverName: nil, contactNumber: nil, genderPref: "ANY",
                notes: "Test ride",
                originLat: oLat, originLng: oLng, destLat: dLat, destLng: dLng
            )
        }
        return [
            ride("VIT Main Gate", vit.lat, vit.lng, "Katpadi Station", 12.9683, 79.1361, now.addingTimeInterval(3 * 3600), 3, 150, "AUTO"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Vellore Fort", 12.9205, 79.1282, now.addingTimeInterval(4 * 3600), 2, 120, "AUTO"),
            ride("VIT Main Gate", vit.lat, vit.lng, "CMC Vellore", 12.9250, 79.1359, now.addingTimeInterval(5 * 3600), 3, 100, "AUTO"),
            ride("Katpadi Station", 12.9683, 79.1361, "VIT Main Gate", vit.lat, vit.lng, now.addingTimeInterval(6 * 3600), 4, 120, "AUTO"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Chennai Koyambedu", 13.0703, 80.1948, at(tomorrow, 7), 3, 600, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Chennai Central", 13.0827, 80.2757, at(tomorrow, 8, 30), 4, 650, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Chennai Airport", 12.9941, 80.1709, at(tomorrow, 10), 3, 800, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Tirupati", 13.6288, 79.4192, at(tomorrow, 12), 3, 500, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Bengaluru Majestic", 12.9767, 77.5713, at(tomorrow, 14), 4, 900, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Pondicherry", 11.9416, 79.8083, at(dayAfter, 8), 3, 700, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Chittoor", 13.2172, 79.0931, at(dayAfter, 9, 30), 2, 300, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Ranipet", 12.9372, 79.3301, at(dayAfter, 11), 3, 250, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Ambur", 12.7866, 78.7167, at(dayAfter, 13), 3, 350, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Vaniyambadi", 12.6872, 78.6219, at(dayAfter, 15), 2, 400, "CAR"),
            ride("VIT Main Gate", vit.lat, vit.lng, "Chennai Anna Nagar", 13.0850, 80.2101, at(dayThree, 8), 4, 650, "CAR"),
        ]
    }
}

/// Profile update: only non-nil fields are sent (the server ignores the rest).
struct UpdateProfileInput: Encodable {
    var name: String?
    var dept: String?
    var year: String?
    var phone: String?
    var gender: String?
    var registrationNumber: String?
    var role: String?
    var avatarSeed: String?

    init(name: String? = nil, dept: String? = nil, year: String? = nil, phone: String? = nil,
         gender: String? = nil, registrationNumber: String? = nil, role: String? = nil, avatarSeed: String? = nil) {
        self.name = name; self.dept = dept; self.year = year; self.phone = phone
        self.gender = gender; self.registrationNumber = registrationNumber; self.role = role; self.avatarSeed = avatarSeed
    }

    private enum CodingKeys: String, CodingKey {
        case name, dept, year, phone, gender, registrationNumber, role, avatarSeed
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        if let name { try container.encode(name, forKey: .name) }
        if let dept { try container.encode(dept, forKey: .dept) }
        if let year { try container.encode(year, forKey: .year) }
        if let phone { try container.encode(phone, forKey: .phone) }
        if let gender { try container.encode(gender, forKey: .gender) }
        if let registrationNumber { try container.encode(registrationNumber, forKey: .registrationNumber) }
        if let role { try container.encode(role, forKey: .role) }
        if let avatarSeed { try container.encode(avatarSeed, forKey: .avatarSeed) }
    }
}

// MARK: - Response envelopes

private struct RidesResponse: Decodable { let rides: [Ride] }
private struct RideResponse: Decodable {
    let ride: Ride
    let isGuest: Bool?
    let requestsUnavailable: Bool?
}
private struct MyRidesResponse: Decodable {
    let hostedRides: [Ride]
    let myRequests: [MyRequest]
}
private struct MeResponse: Decodable { let user: ProfileUser? }
private struct ConversationsResponse: Decodable {
    let conversations: [Conversation]
    let unreadCount: Int
}
private struct MessagesResponse: Decodable { let messages: [ChatMessage] }
private struct MessageResponse: Decodable { let message: ChatMessage }
private struct GeocodeResponse: Decodable { let results: [GeocodeResult] }
private struct AdminStatsResponse: Decodable { let stats: AdminStats }
private struct ErrorResponse: Decodable { let error: String? }
private struct SuccessResponse: Decodable { let success: Bool? }

// MARK: - API client

/// Talks to the live Yellow Tag backend (Next.js API on drovanova.in).
/// Reads are public; writes carry a fresh Clerk session token as a
/// Bearer token, which the server's Clerk `auth()` accepts. Tokens
/// are minted on demand by ClerkAuthSession (below) — one fresh 60s
/// token per call, never stored.
final class YellowTagAPI {
    static let shared = YellowTagAPI()

    private let baseURL = URL(string: "https://www.drovanova.in")!
    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 40
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.httpMaximumConnectionsPerHost = 6
        return URLSession(configuration: config)
    }()

    private func sessionToken() async -> String? {
        await ClerkAuthSession.shared.sessionToken()
    }

    private func request<T: Decodable>(
        _ path: String,
        method: String = "GET",
        body: (any Encodable)? = nil,
        authed: Bool = false,
        queryItems: [URLQueryItem]? = nil,
        _ retried: Bool = false
    ) async throws -> T {
        var components = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        if let queryItems { components.queryItems = queryItems }
        var urlRequest = URLRequest(url: components.url!)
        urlRequest.httpMethod = method
        urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let body {
            urlRequest.httpBody = try JSONEncoder.ytEncoder().encode(body)
        }
        var sentToken = false
        if authed {
            guard let token = await sessionToken() else {
                // No live session token could be minted (offline, or
                // the sign-in lapsed). Say so plainly instead of
                // sending an unauthenticated call that 401s.
                if await ClerkAuthSession.shared.isSignedIn {
                    throw APIError.server("Couldn't confirm your sign-in. Check your connection and try again.")
                }
                throw APIError.unauthorized
            }
            urlRequest.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            sentToken = true
        }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: urlRequest)
        } catch {
            throw APIError.network(error)
        }
        guard let http = response as? HTTPURLResponse else { throw APIError.decoding }
        guard (200..<300).contains(http.statusCode) else {
            if http.statusCode == 401 {
                // The token may just have expired mid-use: mint one
                // fresh token and retry once. If the backend still
                // says no with a fresh token, the Clerk session
                // itself is dead — mark it expired so the app
                // routes to sign-in instead of failing silently.
                // (No token sent at all means minting failed, e.g.
                // offline — that is not proof the session is dead.)
                if authed, !retried {
                    await ClerkAuthSession.shared.invalidateCachedToken()
                    return try await request(path, method: method, body: body, authed: authed, queryItems: queryItems, true)
                }
                if authed, sentToken { await ClerkAuthSession.shared.markSessionExpired() }
                throw APIError.unauthorized
            }
            let message = (try? JSONDecoder().decode(ErrorResponse.self, from: data))?.error
            throw APIError.server(message ?? "Something went wrong (\(http.statusCode)).")
        }
        do {
            return try JSONDecoder.ytDecoder().decode(T.self, from: data)
        } catch {
            throw APIError.decoding
        }
    }

    // MARK: Rides

    func fetchRides() async throws -> [Ride] {
        let response: RidesResponse = try await request("/api/rides")
        return response.rides
    }

    func fetchRide(id: String) async throws -> (ride: Ride, isGuest: Bool) {
        let response: RideResponse = try await request("/api/rides/\(id)")
        return (response.ride, response.isGuest ?? true)
    }

    func createRide(_ input: CreateRideInput) async throws -> Ride {
        let response: RideResponse = try await request("/api/rides", method: "POST", body: input, authed: true)
        return response.ride
    }

    // MARK: Admin — seed test rides
    //
    // Posts 15 realistic VIT test rides through the normal
    // authenticated create-ride API (admin only, from the Profile
    // Admin console). Every ride is marked "Test ride" in its
    // notes so it is clearly a test ride and can be deleted from
    // Trips like any other hosted ride. Returns (created, failed)
    // — a partial failure is reported honestly, never hidden.
    func seedTestRides() async throws -> (created: Int, failed: Int) {
        var created = 0
        var failed = 0
        for input in TestRideSeed.inputs() {
            do {
                _ = try await createRide(input)
                created += 1
            } catch {
                failed += 1
            }
        }
        return (created, failed)
    }

    func updateRide(id: String, input: CreateRideInput) async throws -> Ride {
        let response: RideResponse = try await request("/api/rides/\(id)", method: "PUT", body: input, authed: true)
        return response.ride
    }

    func cancelRide(id: String) async throws {
        let _: SuccessResponse = try await request("/api/rides/\(id)", method: "DELETE", authed: true)
    }

    func joinRide(id: String, seats: Int) async throws {
        struct JoinBody: Encodable { let seats: Int }
        let _: SuccessResponse = try await request(
            "/api/rides/\(id)/join", method: "POST", body: JoinBody(seats: seats), authed: true
        )
    }

    // MARK: Requests

    func manageRequest(id: String, approve: Bool) async throws {
        struct StatusBody: Encodable { let status: String }
        let _: SuccessResponse = try await request(
            "/api/requests/\(id)", method: "POST",
            body: StatusBody(status: approve ? "APPROVED" : "REJECTED"), authed: true
        )
    }

    func cancelRequest(id: String) async throws {
        let _: SuccessResponse = try await request("/api/requests/\(id)", method: "DELETE", authed: true)
    }

    // MARK: My rides & profile

    func fetchMyRides() async throws -> (hosted: [Ride], requests: [MyRequest]) {
        let response: MyRidesResponse = try await request("/api/my-rides", authed: true)
        return (response.hostedRides, response.myRequests)
    }

    func fetchProfile() async throws -> ProfileUser? {
        let response: MeResponse = try await request("/api/user/me", authed: true)
        return response.user
    }

    func updateProfile(_ input: UpdateProfileInput) async throws -> ProfileUser {
        let response: MeResponse = try await request("/api/user/me", method: "PUT", body: input, authed: true)
        guard let user = response.user else { throw APIError.decoding }
        return user
    }

    // MARK: Places

    func geocode(query: String) async throws -> [GeocodeResult] {
        let response: GeocodeResponse = try await request(
            "/api/geocode", queryItems: [URLQueryItem(name: "q", value: query)]
        )
        return response.results
    }

    // MARK: Chat

    func fetchConversations() async throws -> (conversations: [Conversation], unread: Int) {
        let response: ConversationsResponse = try await request("/api/conversations", authed: true)
        return (response.conversations, response.unreadCount)
    }

    /// The server pages 50 messages at a time, oldest first — keep
    /// following the cursor so long chats show their newest messages.
    func fetchMessages(conversationId: String) async throws -> [ChatMessage] {
        var all: [ChatMessage] = []
        var cursor: String?
        for _ in 0..<20 {
            var items = [URLQueryItem(name: "conversationId", value: conversationId)]
            if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
            let response: MessagesResponse = try await request("/api/messages", authed: true, queryItems: items)
            all.append(contentsOf: response.messages)
            guard response.messages.count >= 50, let last = response.messages.last?.id else { break }
            cursor = last
        }
        return all
    }

    func sendMessage(conversationId: String, content: String) async throws -> ChatMessage {
        struct SendBody: Encodable { let conversationId: String; let content: String }
        let response: MessageResponse = try await request(
            "/api/messages", method: "POST",
            body: SendBody(conversationId: conversationId, content: content), authed: true
        )
        return response.message
    }

    func markRead(conversationId: String) async {
        struct Empty: Encodable {}
        let _: SuccessResponse? = try? await request(
            "/api/conversations/\(conversationId)/read", method: "POST", body: Empty(), authed: true
        )
    }

    // MARK: Account

    /// Permanently deletes the signed-in account (App Store requirement).
    func deleteAccount() async throws {
        let _: SuccessResponse = try await request("/api/user/delete", method: "DELETE", authed: true)
    }

    // MARK: Push devices

    func registerDevice(token: String) async throws {
        struct Body: Encodable { let token: String }
        let _: SuccessResponse = try await request("/api/devices", method: "POST", body: Body(token: token), authed: true)
    }

    func unregisterDevice(token: String) async throws {
        struct Body: Encodable { let token: String }
        let _: SuccessResponse = try await request("/api/devices", method: "DELETE", body: Body(token: token), authed: true)
    }

    // MARK: Ride group chat

    /// Opens (creating/syncing if needed) the group chat for a ride.
    func openRideChat(rideId: String) async throws -> String {
        struct Response: Decodable { let conversationId: String? }
        struct Empty: Encodable {}
        let response: Response = try await request("/api/rides/\(rideId)/chat", method: "POST", body: Empty(), authed: true)
        guard let id = response.conversationId else { throw APIError.server("Couldn't open the ride chat.") }
        return id
    }

    // MARK: Safety & reminders

    /// Remind the host about my pending request (server: 30 min cooldown, max 3).
    func pingHost(rideId: String) async throws -> Int? {
        struct PingResponse: Decodable { let success: Bool?; let remaining: Int? }
        struct Empty: Encodable {}
        let response: PingResponse = try await request("/api/rides/\(rideId)/ping", method: "POST", body: Empty(), authed: true)
        return response.remaining
    }

    /// Unread notifications, delivered once (server marks them read).
    func fetchNotifications() async throws -> [AppNotification] {
        struct Response: Decodable { let notifications: [AppNotification] }
        let response: Response = try await request("/api/notifications", authed: true)
        return response.notifications
    }

    func report(userId: String, reason: ReportReason, details: String, rideId: String?) async throws {
        struct Body: Encodable { let reportedUserId: String; let reason: String; let details: String; let rideId: String? }
        let _: SuccessResponse = try await request(
            "/api/reports", method: "POST",
            body: Body(reportedUserId: userId, reason: reason.rawValue, details: String(details.prefix(1000)), rideId: rideId),
            authed: true
        )
    }

    // MARK: Admin controls

    func fetchReports() async throws -> [AdminReport] {
        struct Response: Decodable { let reports: [AdminReport] }
        let response: Response = try await request("/api/admin/reports", authed: true)
        return response.reports
    }

    /// action: BAN (value true/false), FORCE_LOGOUT, VERIFY, RESET_FLAGS.
    func adminUserAction(userId: String, action: String, value: Bool? = nil) async throws {
        struct Body: Encodable { let action: String; let value: Bool? }
        let _: SuccessResponse = try await request(
            "/api/admin/users/\(userId)/actions", method: "POST", body: Body(action: action, value: value), authed: true
        )
    }

    func fetchSystemSettings() async throws -> [String: String] {
        struct Response: Decodable { let settings: [String: String] }
        let response: Response = try await request("/api/admin/system", authed: true)
        return response.settings
    }

    func setSystemSetting(key: String, value: Bool) async throws {
        struct Body: Encodable { let key: String; let value: String }
        let _: SuccessResponse = try await request(
            "/api/admin/system", method: "POST", body: Body(key: key, value: value ? "true" : "false"), authed: true
        )
    }

    // MARK: Admin

    func fetchAdminStats() async throws -> AdminStats {
        let response: AdminStatsResponse = try await request("/api/admin/stats", authed: true)
        return response.stats
    }
}

// MARK: - Native Clerk auth (Frontend API over URLSession)
//
// The Clerk Native API was disabled for this instance, so the
// Clerk iOS SDK could not sign anyone in: every SDK request
// carries `_is_native=true` and the server rejected it (this
// includes the SDK's own `load()`). The Clerk *Frontend* API
// (FAPI) has no such gate: raw URLSession calls never send
// `_is_native`, and the live probe (16 Nov 2026) confirmed GET
// /v1/client returns 200 with a fresh anonymous client, and POST
// /v1/client/sign_ins returns a real sign-in attempt with
// email_code + oauth_google factors.
//
// UPDATE (16 Nov 2026, ~04:00 IST): the Native API is now ENABLED
// on the Clerk dashboard (allowlist fix) and the Google OAuth flow
// NEEDS `_is_native=true` on its create + nonce-redeem calls.
// Without it Clerk treats the OAuth as a web flow and its callback
// fails with `oauth_callback.failed / authorization_invalid /
// no_valid_client` — the browser has no `__client` cookie, so
// Clerk cannot find the client. With `_is_native=true` Clerk
// resolves the native client from the OAuth state and redirects
// back with `rotating_token_nonce`, exactly like the Clerk iOS
// SDK's own `authenticateWithRedirect`. The email-code flow still
// never sends `_is_native`.
//
// How it works:
//  1. GET /v1/client mints (or restores) an anonymous client. The
//     client JWT arrives as the `Authorization` response header and
//     as the `__client` cookie; it is captured into the Keychain and
//     sent back as a raw `Authorization: <jwt>` header (NO "Bearer"
//     prefix) on every FAPI call, with the shared cookie jar as a
//     second channel. It identifies the *client*, not the user.
//  2. Email code: POST /v1/client/sign_ins (identifier) ->
//     POST .../prepare_first_factor (email_code) ->
//     POST .../attempt_first_factor (code) -> status "complete" +
//     created_session_id. The session id is stored in the Keychain.
//  3. Google: POST /v1/client/sign_ins (strategy=oauth_google,
//     redirect_url=com.abhishek.drovanova://callback) -> Clerk
//     issues a Google authorization URL -> opened in
//     ASWebAuthenticationSession (the *system* browser, so Google
//     shows the device's Gmail account chooser; a WKWebView would
//     be refused with disallowed_useragent) -> callback carries
//     rotating_token_nonce -> GET /v1/client/sign_ins/{id}?nonce ->
//     status "complete" + created_session_id. A brand-new Google
//     user comes back "transferable" and is finished through
//     POST /v1/client/sign_ups (transfer=true) + reload with the
//     same nonce.
//  4. Every backend call mints a FRESH session JWT via
//     POST /v1/client/sessions/{id}/tokens (60s expiry, cached in
//     memory only while under 50s old, never stored anywhere).
//  5. Restore on launch: GET /v1/client with the stored client JWT
//     -> last_active_session_id + an active session means signed
//     in. A stale client JWT (client_not_found) is discarded and a
//     fresh anonymous client is minted.
//
// Rules baked in, from the live probe: every call carries
// `?__clerk_api_version=2026-05-12`; every POST body is
// application/x-www-form-urlencoded, never JSON; `_is_native` is
// sent ONLY on the Google OAuth create + nonce-redeem calls (the
// Native API is enabled now; the email-code flow never sends it);
// no Origin header is sent. Rate limits (create 5/10s,
// attempt 3/10s) surface as honest errors with a retry time.
//
// Logging: status + Clerk error codes only. Tokens, OTP codes and
// JWTs are NEVER logged. Session ids are logged by their first 8
// characters only, for diagnosis.

// MARK: - Clerk log

/// Console log for the first on-phone runs. Status + error codes
/// only — never a token, never a code.
enum ClerkLog {
    static func log(_ message: String) {
        print("[Clerk] \(message)")
    }
}

// MARK: - Clerk auth errors

enum ClerkAuthError: LocalizedError, Equatable {
    /// A transport failure (timeout, offline). The payload is the
    /// system's localized description, never a token.
    case network(String)
    /// 429 from FAPI. Retry-After in seconds, when the server sent one.
    case rateLimited(retryAfter: TimeInterval?)
    /// form_code_incorrect (422): the OTP was wrong.
    case invalidCode
    /// form_identifier_not_found (422): no account for that email.
    case identifierNotFound
    /// native_api_disabled (400): `_is_native` was sent on a call
    /// that must not send it (email-code flow), or the Native API
    /// was switched off again on the dashboard. The Google OAuth
    /// flow sends it deliberately — see the header comment.
    case nativeAPIDisabled
    /// The stored client JWT no longer maps to a client on Clerk's
    /// side (stale). Handled internally by re-minting; never shown.
    case clientNotFound
    /// A 401 that means the Clerk session itself is gone.
    case sessionExpired
    /// The user cancelled the system Google sign-in sheet.
    /// Caught internally and mapped to a cancelled outcome;
    /// never shown to the user.
    case cancelled
    case server(String)

    var errorDescription: String? {
        switch self {
        case .network(let message):
            return message
        case .rateLimited(let retryAfter):
            if let retryAfter {
                return "Too many tries. Wait \(Int(retryAfter.rounded(.up))) seconds and try again."
            }
            return "Too many tries. Wait a few seconds and try again."
        case .invalidCode:
            return "That code isn't right. Check the email and try again."
        case .identifierNotFound:
            return "There's no Yellow Tag account for that email. Check it, or continue with Google."
        case .nativeAPIDisabled:
            return "Sign-in is misconfigured in the app. Use the email code for now."
        case .clientNotFound:
            return "Your sign-in session expired. Please sign in again."
        case .sessionExpired:
            return "Your session expired. Please sign in again."
        case .cancelled:
            return "Sign-in was cancelled."
        case .server(let message):
            return message
        }
    }
}

// MARK: - Keychain storage (raw Security framework)
//
// NOTE: SimpleKeychain is NOT linked in this project — the pbxproj
// lists only the Clerk package and there is no Package.resolved, so
// `import SimpleKeychain` would break the build. This tiny wrapper
// uses the system Security framework directly instead: same
// Keychain, no new package, no pbxproj edit. Only the client JWT
// (identifies the client) and the session id are stored. Session
// JWTs (60s) are never stored — they are minted per call.

enum ClerkKeychain {
    private static let service = "com.abhishek.drovanova.clerk"
    private static let clientJWTAccount = "client_jwt"
    private static let sessionIdAccount = "session_id"

    static func save(_ value: String, account: String) {
        guard let data = value.data(using: .utf8) else { return }
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(attributes as CFDictionary, nil)
    }

    static func load(account: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }

    static func saveClientJWT(_ jwt: String) { save(jwt, account: clientJWTAccount) }
    static func loadClientJWT() -> String? { load(account: clientJWTAccount) }
    static func deleteClientJWT() { delete(account: clientJWTAccount) }

    static func saveSessionId(_ id: String) { save(id, account: sessionIdAccount) }
    static func loadSessionId() -> String? { load(account: sessionIdAccount) }
    static func deleteSessionId() { delete(account: sessionIdAccount) }

    static func clearAll() {
        deleteClientJWT()
        deleteSessionId()
    }
}

// MARK: - FAPI plumbing

/// One FAPI round trip. `response` is the unwrapped resource inside
/// the {"response": ..., "client": ...} envelope; `client` is the
/// client object (top-level "client", or the response itself for
/// GET /v1/client, where the resource IS the client).
private struct FAPIResult {
    let status: Int
    let top: [String: Any]
    let retryAfter: TimeInterval?

    var response: [String: Any]? { top["response"] as? [String: Any] }
    var client: [String: Any]? {
        if let client = top["client"] as? [String: Any] { return client }
        if let response, response["sessions"] != nil { return response }
        return nil
    }
}

/// The email_code factor from a sign-in attempt's
/// supported_first_factors.
struct EmailCodeFactor {
    let signInAttemptId: String
    let emailAddressId: String
    let safeIdentifier: String?
}

/// Outcome of an OTP attempt.
enum CodeAttemptOutcome: Equatable {
    case complete
    case needsSecondFactor
}

/// Outcome of a Google sign-in round trip.
enum GoogleSignInOutcome: Equatable {
    case completed
    case cancelled
    /// The browser closed without returning a callback AND Clerk
    /// has no completed sign-in for this client (checked). The
    /// redirect back to the app was refused, an error page showed
    /// in the browser, or the user dismissed it. The UI must say
    /// so specifically instead of silently returning to sign-in.
    case cancelledAfterBrowser
    /// The callback arrived without rotating_token_nonce — the
    /// redirect URL is not allowlisted for this scheme on Clerk's
    /// dashboard, a setting only the app owner can change.
    case missingNonce
    case failed(ClerkAuthError)
}

// MARK: - Clerk auth session

@MainActor
@Observable
final class ClerkAuthSession {
    static let shared = ClerkAuthSession()

    // MARK: Published state

    /// True once a live session is confirmed (restore or sign-in).
    var isSignedIn = false
    /// True once the first restore check has run at app start.
    var isReady = false
    /// Set when a Google callback arrives outside the system-browser
    /// flow (App.onOpenURL safety net). SignInView observes it.
    var googleOutcome: GoogleSignInOutcome?

    /// True while a Google OAuth attempt is in flight.
    var isGoogleFlowInFlight: Bool { googleSignInAttemptId != nil && !isSignedIn }

    // MARK: FAPI constants (live-proven, 16 Nov 2026)

    /// Publishable key, live from the site's homepage HTML. NOTE: no
    /// trailing "==" — the key is used exactly as written here.
    private let publishableKey = "pk_live_REPLACE_WITH_YOUR_CLERK_PUBLISHABLE_KEY"
    private let fapiBaseString = "https://clerk.drovanova.in"
    private let apiVersion = "2026-05-12"
    private let redirectURL = "com.abhishek.drovanova://callback"
    private let callbackScheme = "com.abhishek.drovanova"

    private var fapiBaseURL: URL { URL(string: fapiBaseString)! }

    private let urlSession: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60
        config.httpShouldSetCookies = true
        config.httpCookieAcceptPolicy = .always
        return URLSession(configuration: config)
    }()

    // MARK: In-memory auth state (Keychain is the durable copy)

    private var clientJWT: String?
    private var sessionId: String?
    private var signInAttemptId: String?
    private var emailAddressId: String?
    private var googleSignInAttemptId: String?
    /// A minted session JWT + when it was minted. Memory only, and
    /// only reused while under 50s old (JWTs live 60s).
    private var cachedToken: (jwt: String, mintedAt: Date)?
    private var googleAuthSession: ASWebAuthenticationSession?
    private var googlePresentationProvider: AuthPresentationProvider?
    /// Nonces already exchanged, so a callback delivered twice
    /// (system browser + onOpenURL) never double-completes.
    private var handledCallbackNonces = Set<String>()

    private init() {
        self.clientJWT = ClerkKeychain.loadClientJWT()
        self.sessionId = ClerkKeychain.loadSessionId()
    }

    // MARK: Session restore (app start)

    /// GET /v1/client with the stored client JWT. An active session
    /// (last_active_session_id, or any active session) means signed
    /// in. A stale client JWT is discarded and a fresh anonymous
    /// client minted; a network failure just leaves the user signed
    /// out until the next launch check — never a crash, never a
    /// fake signed-in state.
    func restoreSession() async {
        do {
            // _is_native=true: mint/load the client as a native
            // client (like the Clerk iOS SDK), so a session made
            // by the native Google OAuth flow lands on this same
            // client instead of a separate web one.
            let result = try await fapi(path: "client", queryItems: [URLQueryItem(name: "_is_native", value: "true")])
            applyClientState(result.client)
        } catch ClerkAuthError.clientNotFound {
            ClerkLog.log("GET client -> client_not_found; discarding stored client JWT, minting a fresh anonymous client")
            clearClientCredentials()
            _ = try? await fapi(path: "client", queryItems: [URLQueryItem(name: "_is_native", value: "true")])
            isSignedIn = false
        } catch {
            ClerkLog.log("GET client -> failed: \(describe(error)); staying signed out")
            isSignedIn = false
        }
        isReady = true
    }

    private func applyClientState(_ client: [String: Any]?) {
        guard let client else {
            isSignedIn = false
            return
        }
        let sessions = client["sessions"] as? [[String: Any]] ?? []
        let active = sessions.filter { ($0["status"] as? String) == "active" }
        let lastId = client["last_active_session_id"] as? String
        if let lastId, active.contains(where: { ($0["id"] as? String) == lastId }) {
            setSessionId(lastId)
            ClerkLog.log("restore: active session \(lastId.prefix(8))… (last_active)")
        } else if let first = active.first, let id = first["id"] as? String {
            setSessionId(id)
            ClerkLog.log("restore: active session \(id.prefix(8))…")
        } else {
            sessionId = nil
            ClerkKeychain.deleteSessionId()
            isSignedIn = false
            ClerkLog.log("restore: no active session")
        }
    }

    private func setSessionId(_ id: String) {
        sessionId = id
        ClerkKeychain.saveSessionId(id)
        isSignedIn = true
    }

    // MARK: Email-code flow

    /// Step 1: create the sign-in attempt for this email and send
    /// the code straight away, so the user lands on the code screen
    /// with a code already on its way. Throws .identifierNotFound
    /// for an unknown email, .rateLimited at 5 creates / 10s.
    func startEmailSignIn(email: String) async throws -> EmailCodeFactor {
        let clean = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let result = try await fapi(
            path: "client/sign_ins", method: "POST",
            form: ["identifier": clean], retryOnTimeout: true
        )
        guard let attempt = result.response, let siaId = attempt["id"] as? String else {
            throw ClerkAuthError.server("The sign-in service sent an unexpected reply. Try again.")
        }
        signInAttemptId = siaId
        let factors = attempt["supported_first_factors"] as? [[String: Any]] ?? []
        if let emailFactor = factors.first(where: { ($0["strategy"] as? String) == "email_code" }),
           let addressId = emailFactor["email_address_id"] as? String {
            emailAddressId = addressId
            try await prepareEmailCode()
            return EmailCodeFactor(
                signInAttemptId: siaId,
                emailAddressId: addressId,
                safeIdentifier: emailFactor["safe_identifier"] as? String
            )
        }
        if factors.contains(where: { ($0["strategy"] as? String) == "oauth_google" }) {
            throw ClerkAuthError.server("This email can only sign in with Google. Use “Continue with Google” below.")
        }
        throw ClerkAuthError.server("This account has no email-code sign-in. Use “Continue with Google” below.")
    }

    /// (Re-)sends the OTP for the in-flight attempt. The UI cools
    /// this down for 30s; the server limit on attempts is 3 / 10s.
    func prepareEmailCode() async throws {
        guard let sia = signInAttemptId, let addressId = emailAddressId else {
            throw ClerkAuthError.server("Your sign-in expired. Start again from your email.")
        }
        _ = try await fapi(
            path: "client/sign_ins/\(sia)/prepare_first_factor", method: "POST",
            form: ["strategy": "email_code", "email_address_id": addressId],
            retryOnTimeout: true
        )
        ClerkLog.log("prepare_first_factor -> code sent for sia \(sia.prefix(8))…")
    }

    /// Step 2: verify the 6-digit code. Throws .invalidCode for a
    /// wrong code (the UI keeps the code screen alive) and
    /// .rateLimited at 3 attempts / 10s. A timeout here is
    /// ambiguous — the code may have been accepted — so the caller
    /// should call checkInFlightSignIn() before showing an error.
    func attemptEmailCode(_ code: String) async throws -> CodeAttemptOutcome {
        guard let sia = signInAttemptId else {
            throw ClerkAuthError.server("Your sign-in expired. Start again from your email.")
        }
        let result = try await fapi(
            path: "client/sign_ins/\(sia)/attempt_first_factor", method: "POST",
            form: ["strategy": "email_code", "code": code]
        )
        guard let attempt = result.response else {
            throw ClerkAuthError.server("The sign-in service sent an unexpected reply. Try again.")
        }
        let status = attempt["status"] as? String ?? ""
        ClerkLog.log("attempt_first_factor -> status=\(status)")
        switch status {
        case "complete":
            guard let sid = attempt["created_session_id"] as? String else {
                throw ClerkAuthError.server("Sign-in finished but no session came back. Try again.")
            }
            await finishSignIn(sessionId: sid)
            return .complete
        case "needs_second_factor":
            return .needsSecondFactor
        default:
            throw ClerkAuthError.server("Sign-in needs another step (\(status)). Try again.")
        }
    }

    /// After an ambiguous failure (e.g. a timeout on the OTP
    /// attempt): re-read the in-flight sign-in from GET /v1/client.
    /// If Clerk already completed it, finish locally and return
    /// true so the caller doesn't show a bogus error.
    func checkInFlightSignIn() async -> Bool {
        guard let result = try? await fapi(path: "client", queryItems: [URLQueryItem(name: "_is_native", value: "true")]),
              let signIn = result.client?["sign_in"] as? [String: Any],
              (signIn["status"] as? String) == "complete",
              let sid = signIn["created_session_id"] as? String else {
            return false
        }
        ClerkLog.log("in-flight sign-in already complete; finishing locally")
        await finishSignIn(sessionId: sid)
        return true
    }

    // MARK: Google flow (system browser)

    /// Full Google round trip: create the OAuth attempt, open
    /// Clerk's Google authorization URL in the system browser
    /// (ASWebAuthenticationSession — Google shows the device's
    /// Gmail account chooser; a WKWebView would be refused), then
    /// exchange the callback for a session. Returns .cancelled
    /// silently when the user dismisses the browser.
    func signInWithGoogle() async -> GoogleSignInOutcome {
        let authURL: URL
        do {
            let result = try await fapi(
                path: "client/sign_ins", method: "POST",
                form: ["strategy": "oauth_google", "redirect_url": redirectURL],
                // _is_native=true marks this a NATIVE OAuth flow.
                // Without it Clerk treats it as web OAuth and its
                // callback fails with no_valid_client (the browser
                // has no __client cookie). The Native API is
                // enabled on the dashboard, so this is accepted.
                queryItems: [URLQueryItem(name: "_is_native", value: "true")],
                retryOnTimeout: true
            )
            guard let attempt = result.response,
                  let sia = attempt["id"] as? String,
                  let verification = attempt["first_factor_verification"] as? [String: Any],
                  let urlString = verification["external_verification_redirect_url"] as? String,
                  let url = URL(string: urlString) else {
                ClerkLog.log("google create -> 200 but no external_verification_redirect_url")
                return .failed(.server("Google sign-in didn't start. The email code works right now."))
            }
            googleSignInAttemptId = sia
            signInAttemptId = sia
            authURL = url
            ClerkLog.log("google create -> redirect URL issued for sia \(sia.prefix(8))…")
        } catch let error as ClerkAuthError {
            return .failed(error)
        } catch {
            return .failed(.network(error.localizedDescription))
        }

        let callbackURL: URL
        do {
            callbackURL = try await presentGoogleAuth(url: authURL)
        } catch ClerkAuthError.cancelled {
            ClerkLog.log("google auth -> browser closed without a callback; checking whether Clerk finished the sign-in anyway")
            // The browser can close without a callback even when the
            // Google auth succeeded (e.g. the redirect back to the
            // app was refused). If Clerk completed the sign-in
            // server-side, the session is right there on this
            // client — finish it instead of failing.
            if await checkInFlightSignIn() {
                ClerkLog.log("google auth -> recovered completed sign-in after browser close")
                return .completed
            }
            ClerkLog.log("google auth -> no completed sign-in on Clerk; browser ended without a callback")
            googleSignInAttemptId = nil
            googleInFlightDone()
            return .cancelledAfterBrowser
        } catch {
            return .failed(.server("Google sign-in couldn't open. The email code works right now."))
        }
        googleInFlightDone()
        return await completeGoogleSignIn(callbackURL: callbackURL)
    }

    /// Opens the Google authorization URL in the system browser.
    /// `prefersEphemeralWebBrowserSession` stays false on purpose:
    /// a private session would hide the device's signed-in Gmail
    /// account and kill one-tap sign-in.
    private func presentGoogleAuth(url: URL) async throws -> URL {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<URL, Error>) in
            let provider = AuthPresentationProvider()
            let authSession = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { callbackURL, error in
                // Only the continuation is touched here — no
                // self access, so this stays safe whatever queue
                // the system calls it back on.
                if let error {
                    if let authError = error as? ASWebAuthenticationSessionError,
                       authError.code == .canceledLogin {
                        continuation.resume(throwing: ClerkAuthError.cancelled)
                    } else {
                        continuation.resume(throwing: error)
                    }
                    return
                }
                guard let callbackURL else {
                    continuation.resume(throwing: ClerkAuthError.server("Google didn't return to the app."))
                    return
                }
                continuation.resume(returning: callbackURL)
            }
            authSession.presentationContextProvider = provider
            authSession.prefersEphemeralWebBrowserSession = false
            self.googlePresentationProvider = provider
            self.googleAuthSession = authSession
            if !authSession.start() {
                continuation.resume(throwing: ClerkAuthError.server("Google sign-in couldn't open."))
            }
        }
    }

    /// Safety net for a callback that arrives via the app's
    /// onOpenURL instead of the system-browser session. Ignored
    /// unless a Google flow is actually in flight (and a nonce
    /// already exchanged is ignored, so a double delivery is a
    /// no-op). The outcome lands in `googleOutcome`, which
    /// SignInView observes.
    func handleCallbackURL(_ url: URL) async {
        guard url.scheme == callbackScheme, isGoogleFlowInFlight else { return }
        googleOutcome = await completeGoogleSignIn(callbackURL: url)
    }

    /// Exchanges a Google callback for a session. A callback
    /// WITHOUT rotating_token_nonce means the redirect URL isn't
    /// allowlisted for this scheme on Clerk's dashboard — a setting
    /// only the app owner can change — so it returns .missingNonce
    /// and the UI says so honestly instead of dying silently.
    func completeGoogleSignIn(callbackURL: URL) async -> GoogleSignInOutcome {
        let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)
        let queryKeys = components?.queryItems?.map { $0.name } ?? []
        ClerkLog.log("google callback -> keys=[\(queryKeys.joined(separator: ","))]")
        let nonce = components?.queryItems?.first(where: { $0.name == "rotating_token_nonce" })?.value
        guard let nonce, !nonce.isEmpty else {
            // No nonce: Clerk answered this OAuth flow the WEB way
            // (a __clerk_status redirect) instead of the native way.
            // clerk-js finishes exactly this way — reload the client
            // and pick up the session Clerk already created. Only
            // if there is no completed sign-in is the allowlist
            // the problem.
            let status = components?.queryItems?.first(where: { $0.name == "__clerk_status" })?.value ?? "none"
            ClerkLog.log("google callback -> no rotating_token_nonce; __clerk_status=\(status); reloading client to check for a completed sign-in")
            if await checkInFlightSignIn() {
                ClerkLog.log("google callback -> sign-in completed server-side; finished locally")
                return .completed
            }
            ClerkLog.log("google callback -> no completed sign-in on Clerk (dashboard allowlist gate)")
            return .missingNonce
        }
        guard handledCallbackNonces.insert(nonce).inserted else {
            ClerkLog.log("google callback -> duplicate nonce delivery, ignoring")
            return isSignedIn ? .completed : .failed(.server("Google sign-in already finished."))
        }
        guard let sia = googleSignInAttemptId ?? signInAttemptId else {
            return .failed(.server("Google sign-in expired. Try again."))
        }
        do {
            let result = try await fapi(
                path: "client/sign_ins/\(sia)",
                queryItems: [
                    URLQueryItem(name: "rotating_token_nonce", value: nonce),
                    // Same native marker as the create call, so the
                    // redeem runs on the native client Clerk made
                    // for this OAuth flow.
                    URLQueryItem(name: "_is_native", value: "true"),
                ]
            )
            guard let attempt = result.response else {
                throw ClerkAuthError.server("Google sign-in sent an unexpected reply.")
            }
            let status = attempt["status"] as? String ?? ""
            let verificationStatus = (attempt["first_factor_verification"] as? [String: Any])?["status"] as? String ?? ""
            // Diagnostic: does the redeem reply's own client object
            // already carry the new session? (session ids + counts
            // only — never tokens.) If it shows none, the session
            // lives on a different client than this JWT names.
            let clientSessions = (result.client?["sessions"] as? [[String: Any]] ?? [])
                .compactMap { $0["id"] as? String }.map { String($0.prefix(8)) }
            let clientLast = (result.client?["last_active_session_id"] as? String ?? "none")
            ClerkLog.log("google reload -> status=\(status) verification=\(verificationStatus) client_sessions=\(clientSessions) last_active=\(String(clientLast.prefix(8)))")
            if status == "complete", let sid = attempt["created_session_id"] as? String {
                await finishSignIn(sessionId: sid)
                return .completed
            }
            if verificationStatus == "transferable" {
                return await completeGoogleSignUp(nonce: nonce)
            }
            return .failed(.server("Google sign-in needs another step (\(status)). The email code works right now."))
        } catch let error as ClerkAuthError {
            return .failed(error)
        } catch {
            return .failed(.network(error.localizedDescription))
        }
    }

    /// A Google account that is new to Yellow Tag: Clerk hands the
    /// OAuth identity over to a fresh sign-up, which is then
    /// reloaded with the same nonce to complete it.
    private func completeGoogleSignUp(nonce: String) async -> GoogleSignInOutcome {
        do {
            let created = try await fapi(
                path: "client/sign_ups", method: "POST", form: ["transfer": "true"]
            )
            guard let signUp = created.response, let suaId = signUp["id"] as? String else {
                ClerkLog.log("google sign-up transfer -> no sign-up id")
                return .failed(.server("This Google account is new to Yellow Tag and the hand-off failed. Try the email code."))
            }
            let reloaded = try await fapi(
                path: "client/sign_ups/\(suaId)",
                queryItems: [URLQueryItem(name: "rotating_token_nonce", value: nonce)]
            )
            guard let attempt = reloaded.response,
                  (attempt["status"] as? String) == "complete",
                  let sid = attempt["created_session_id"] as? String else {
                ClerkLog.log("google sign-up reload -> status=\(reloaded.response?["status"] as? String ?? "?")")
                return .failed(.server("This Google account is new to Yellow Tag and the hand-off didn't finish. Try the email code."))
            }
            await finishSignIn(sessionId: sid)
            return .completed
        } catch let error as ClerkAuthError {
            return .failed(error)
        } catch {
            return .failed(.network(error.localizedDescription))
        }
    }

    private func googleInFlightDone() {
        googleAuthSession = nil
        googlePresentationProvider = nil
    }

    // MARK: Session tokens (backend calls)

    /// A fresh session JWT for one backend call. Cached in memory
    /// only while under 50s old (JWTs live 60s); never stored.
    /// Returns nil when there is no live session — the caller then
    /// treats the user as signed out, never as a silent dead end.
    func sessionToken() async -> String? {
        if let cached = cachedToken, Date().timeIntervalSince(cached.mintedAt) < 45 {
            return cached.jwt
        }
        // Single-flight: parallel API calls share ONE mint. Several
        // concurrent mints made Clerk rotate the client token under
        // each other and some came back signed_out — which surfaced
        // as random "session expired" / failed publishes.
        if let running = mintTask { return await running.value }
        let task = Task { @MainActor in await self.mintFreshToken() }
        mintTask = task
        let jwt = await task.value
        mintTask = nil
        return jwt
    }

    private var mintTask: Task<String?, Never>?

    private func mintFreshToken() async -> String? {
        guard let sid = sessionId else { return nil }
        if let jwt = await mintToken(sessionId: sid) { return jwt }
        // The mint failed. Clerk rotates the client token on
        // sign-in, so a mint can 401 with signed_out on a stale
        // client identity even when the session itself is fresh.
        // Re-sync the client once (fresh client JWT + true session
        // list) and retry a single time before giving up.
        ClerkLog.log("tokens -> mint failed; re-syncing client and retrying once")
        await resyncClient()
        guard let currentSid = sessionId else { return nil }
        return await mintToken(sessionId: currentSid)
    }

    /// One attempt to mint a session JWT. Returns nil on any
    /// failure (logged); the caller decides about retrying.
    private func mintToken(sessionId sid: String) async -> String? {
        do {
            let result = try await fapi(path: "client/sessions/\(sid)/tokens", method: "POST", form: [:])
            // The tokens endpoint returns the token BARE
            // ({"jwt": ...}) — the Clerk iOS SDK decodes it
            // directly as TokenResource, not as a
            // ClientResponse envelope. Accept the bare shape
            // first, then the enveloped one.
            let jwt = (result.top["jwt"] as? String)
                ?? (result.response?["jwt"] as? String)
            guard let jwt, !jwt.isEmpty else {
                ClerkLog.log("tokens -> 200 but no jwt in response")
                return nil
            }
            cachedToken = (jwt, Date())
            return jwt
        } catch ClerkAuthError.clientNotFound {
            ClerkLog.log("tokens -> client_not_found; clearing stored credentials")
            clearClientCredentials()
            isSignedIn = false
            return nil
        } catch {
            ClerkLog.log("tokens -> failed: \(describe(error))")
            return nil
        }
    }

    /// Re-read GET /v1/client to re-capture the live client JWT
    /// and the true session list (applyClientState keeps the
    /// session the client actually has, or clears it).
    private func resyncClient() async {
        do {
            let result = try await fapi(path: "client", queryItems: [URLQueryItem(name: "_is_native", value: "true")])
            applyClientState(result.client)
            ClerkLog.log("tokens -> client re-synced")
        } catch {
            ClerkLog.log("tokens -> client re-sync failed: \(describe(error))")
        }
    }

    /// Drop the in-memory token so the next backend call mints a
    /// fresh one (used after a backend 401, before a single retry).
    func invalidateCachedToken() {
        cachedToken = nil
    }

    /// The backend rejected a call even with a freshly minted token,
    /// so the Clerk session itself is dead. Clear it and route to
    /// sign-in. (Only called when a token WAS sent — a mint failure
    /// from being offline is not proof the session is dead.)
    func markSessionExpired() {
        cachedToken = nil
        sessionId = nil
        ClerkKeychain.deleteSessionId()
        isSignedIn = false
        ClerkLog.log("backend 401 with a fresh token; session marked expired, routing to sign-in")
    }

    // MARK: Sign-out

    /// Ends the Clerk session server-side, then deletes the Keychain
    /// items and every Clerk cookie, so no stale session lingers.
    /// The client JWT is cleared too — the next launch mints a
    /// fresh anonymous client.
    func signOut() async {
        if let sid = sessionId {
            _ = try? await fapi(path: "client/sessions/\(sid)/end", method: "POST", form: [:])
        }
        clearClientCredentials()
        clearClerkCookies()
        googleSignInAttemptId = nil
        signInAttemptId = nil
        emailAddressId = nil
        isSignedIn = false
        ClerkLog.log("signed out; Keychain + Clerk cookies cleared")
    }

    private func clearClientCredentials() {
        clientJWT = nil
        sessionId = nil
        cachedToken = nil
        ClerkKeychain.clearAll()
    }

    private func clearClerkCookies() {
        let storage = HTTPCookieStorage.shared
        for cookie in storage.cookies ?? [] where cookie.domain.contains("clerk.drovanova.in")
            || cookie.domain.contains("drovanova.in") {
            storage.deleteCookie(cookie)
        }
    }

    // MARK: Shared finish

    /// Common end of every successful sign-in: persist the session
    /// id, clear the in-flight attempt state, best-effort touch so
    /// the session is marked active, flip signed in.
    private func finishSignIn(sessionId sid: String) async {
        setSessionId(sid)
        cachedToken = nil
        signInAttemptId = nil
        emailAddressId = nil
        googleSignInAttemptId = nil
        googleInFlightDone()
        _ = try? await fapi(path: "client/sessions/\(sid)/touch", method: "POST", form: [:])
        ClerkLog.log("sign-in complete; session \(sid.prefix(8))… active")
    }

    // MARK: FAPI transport

    /// One FAPI call. Bodies are application/x-www-form-urlencoded,
    /// never JSON. Every call carries
    /// `?__clerk_api_version=2026-05-12`. `_is_native` is sent only
    /// where a caller passes it (Google OAuth create + redeem —
    /// the Native API is enabled now); no Origin header is sent.
    /// The client JWT travels as a raw `Authorization` header
    /// (no "Bearer " prefix) with the shared cookie jar as a
    /// second channel.
    private func fapi(
        path: String,
        method: String = "GET",
        form: [String: String]? = nil,
        queryItems: [URLQueryItem]? = nil,
        retryOnTimeout: Bool = false
    ) async throws -> FAPIResult {
        var components = URLComponents(string: "\(fapiBaseString)/v1/\(path)")!
        var items = [URLQueryItem(name: "__clerk_api_version", value: apiVersion)]
        if let queryItems { items.append(contentsOf: queryItems) }
        components.queryItems = items
        guard let url = components.url else {
            throw ClerkAuthError.server("Couldn't build the sign-in request.")
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let form {
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = form
                .map { "\(formEncode($0.key))=\(formEncode($0.value))" }
                .joined(separator: "&")
                .data(using: .utf8)
        }
        if let jwt = clientJWT, !jwt.isEmpty {
            request.setValue(jwt, forHTTPHeaderField: "Authorization")
            // The URLSession also attaches the shared jar's
            // __client cookie to this host. If that cookie holds
            // an older client JWT than the Authorization header,
            // Clerk can resolve the request to the stale client
            // (which has no session) and answer signed_out even
            // though the header names the right client. Keep the
            // cookie identical to the header so the two channels
            // can never disagree.
            syncClientCookie(jwt)
        }

        // One automatic retry on a transient timeout, for the calls
        // where re-issuing is safe (create / prepare / restore).
        // attempt_first_factor is never auto-retried: a timeout
        // there is ambiguous and the caller re-checks instead.
        let maxAttempts = retryOnTimeout ? 2 : 1
        var lastError: Error?
        for attempt in 1...maxAttempts {
            do {
                let (data, response) = try await urlSession.data(for: request)
                guard let http = response as? HTTPURLResponse else {
                    throw ClerkAuthError.server("No reply from the sign-in service.")
                }
                captureClientJWT(from: http)
                let top = (try? JSONSerialization.jsonObject(with: data) as? [String: Any]) ?? [:]
                let result = FAPIResult(
                    status: http.statusCode,
                    top: top,
                    retryAfter: parseRetryAfter(http)
                )
                ClerkLog.log("\(method) \(path) -> \(http.statusCode)")
                if http.statusCode == 429 {
                    throw ClerkAuthError.rateLimited(retryAfter: result.retryAfter)
                }
                guard (200..<300).contains(http.statusCode) else {
                    throw mapError(status: http.statusCode, top: top)
                }
                return result
            } catch let error as ClerkAuthError {
                throw error
            } catch {
                lastError = error
                let urlError = error as? URLError
                let retryable = urlError?.code == .timedOut || urlError?.code == .networkConnectionLost
                if retryable, attempt < maxAttempts {
                    ClerkLog.log("\(method) \(path) -> transient \(urlError?.code.rawValue ?? -1); retrying once")
                    try? await Task.sleep(nanoseconds: 1_000_000_000)
                    continue
                }
                throw ClerkAuthError.network(error.localizedDescription)
            }
        }
        throw ClerkAuthError.network(lastError?.localizedDescription ?? "The sign-in service didn't answer.")
    }

    /// Force the shared jar's __client cookie for the FAPI host to
    /// carry exactly `jwt` (replacing any stale value). Called
    /// before every FAPI request so the cookie channel can never
    /// name a different client than the Authorization header.
    private func syncClientCookie(_ jwt: String) {
        let jar = HTTPCookieStorage.shared
        if let existing = jar.cookies(for: fapiBaseURL) {
            for cookie in existing where cookie.name == "__client" {
                jar.deleteCookie(cookie)
            }
        }
        let props: [HTTPCookiePropertyKey: Any] = [
            .domain: fapiBaseURL.host ?? "",
            .path: "/",
            .name: "__client",
            .value: jwt,
        ]
        if let cookie = HTTPCookie(properties: props) {
            jar.setCookie(cookie)
        }
    }

    /// The client JWT arrives as the `Authorization` response header
    /// and as the `__client` cookie. Capture whichever shows up
    /// (header first), normalize off any "Bearer " prefix, and
    /// persist it to the Keychain.
    private func captureClientJWT(from http: HTTPURLResponse) {
        if let header = http.value(forHTTPHeaderField: "Authorization"), !header.isEmpty {
            storeClientJWT(header)
            return
        }
        if let cookie = HTTPCookieStorage.shared.cookies(for: fapiBaseURL)?
            .first(where: { $0.name == "__client" }), !cookie.value.isEmpty {
            storeClientJWT(cookie.value)
        }
    }

    private func storeClientJWT(_ jwt: String) {
        var clean = jwt
        if clean.hasPrefix("Bearer ") { clean = String(clean.dropFirst("Bearer ".count)) }
        guard !clean.isEmpty, clean != clientJWT else { return }
        clientJWT = clean
        ClerkKeychain.saveClientJWT(clean)
    }

    private func parseRetryAfter(_ http: HTTPURLResponse) -> TimeInterval? {
        guard let raw = http.value(forHTTPHeaderField: "Retry-After") else { return nil }
        return TimeInterval(raw)
    }

    /// Maps Clerk's {"errors": [{"code", "message"}]} envelope onto
    /// ClerkAuthError. Only the code + message are logged.
    private func mapError(status: Int, top: [String: Any]) -> ClerkAuthError {
        let first = (top["errors"] as? [[String: Any]])?.first
        let code = first?["code"] as? String ?? ""
        let message = first?["message"] as? String ?? first?["long_message"] as? String
        ClerkLog.log("error \(status) code=\(code.isEmpty ? "?" : code) message=\(message ?? "?")")
        switch code {
        case "form_code_incorrect": return .invalidCode
        case "form_identifier_not_found": return .identifierNotFound
        case "native_api_disabled": return .nativeAPIDisabled
        case "client_not_found": return .clientNotFound
        default:
            if status == 401 { return .sessionExpired }
            return .server(message ?? "The sign-in service returned \(status).")
        }
    }

    private func formEncode(_ value: String) -> String {
        var allowed = CharacterSet.alphanumerics
        allowed.insert(charactersIn: "-._~")
        return value.addingPercentEncoding(withAllowedCharacters: allowed) ?? value
    }

    private func describe(_ error: Error) -> String {
        (error as? ClerkAuthError)?.errorDescription ?? error.localizedDescription
    }
}

// MARK: - System-browser presentation anchor

/// Anchor for ASWebAuthenticationSession: the app's key window.
final class AuthPresentationProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        let scenes = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
        let windows = scenes.flatMap { $0.windows }
        if let key = windows.first(where: { $0.isKeyWindow }) { return key }
        if let any = windows.first { return any }
        // No window exists yet: build one on the active scene.
        // Sign-in only runs from a live UI, so a scene always exists here.
        let scene = scenes.first(where: { $0.activationState == .foregroundActive }) ?? scenes.first
        if let scene { return UIWindow(windowScene: scene) }
        preconditionFailure("ASWebAuthenticationSession presented with no window scene")
    }
}
