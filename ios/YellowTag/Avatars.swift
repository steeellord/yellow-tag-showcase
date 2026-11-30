import SwiftUI
import UIKit

// MARK: - Catalog
//
// 56 avatars in four collections, bundled at 256px (they used to be
// 1600px PNGs — ~10 MB each once decoded, ~100 MB on the profile
// screen). A chosen avatar is saved to the server as the user's
// avatarSeed ("yt:<asset>"), so everyone in the app sees it — not
// just this phone. Any other seed falls back to a clean initials
// avatar, so web users and new accounts always render.
//
// Artwork: People (DiceBear "Notionists", CC0), Characters (DiceBear
// "Micah" CC BY 4.0 and "Lorelei" CC0), Liquid (DiceBear "Glass",
// CC0), Signature (Yellow Tag originals).

enum AvatarCatalog {
    struct Collection: Identifiable {
        let id: String
        let title: String
        let assets: [String]
    }

    static let prefix = "yt:"

    static let collections: [Collection] = [
        Collection(id: "people", title: "People", assets: (1...13).map { String(format: "AvPeople%02d", $0) }),
        Collection(id: "characters", title: "Characters", assets: (1...23).map { String(format: "AvCharacters%02d", $0) }),
        Collection(id: "liquid", title: "Liquid", assets: (1...10).map { String(format: "AvLiquid%02d", $0) }),
        Collection(id: "host", title: "Host", assets: (1...18).map { String(format: "AvHost%02d", $0) }),
        Collection(id: "legend", title: "Legend", assets: (1...12).map { String(format: "AvLegend%02d", $0) }),
        Collection(id: "signature", title: "Signature", assets: (1...10).map { "Avatar\($0)" }),
    ]

    static let all: [String] = collections.flatMap(\.assets)
    private static let known = Set(all)

    /// Signature avatars are premium — reserved for admins.
    static let premium: Set<String> = Set(collections.first { $0.id == "signature" }?.assets ?? [])
    /// Host avatars unlock once you've hosted a ride.
    static let hostOnly: Set<String> = Set(collections.first { $0.id == "host" }?.assets ?? [])
    static let adminDefault = "Avatar4"
    /// The pool new users are given an avatar from.
    /// Perks: completed rides unlock collections. Admin unlocks everything.
    static let ridesNeeded: [String: Int] = ["liquid": 3, "legend": 10]
    static func collectionId(of asset: String) -> String? { collections.first { $0.assets.contains(asset) }?.id }

    private static let starterPool: [String] = collections.filter { ["people", "characters"].contains($0.id) }.flatMap(\.assets)

    /// Everyone gets an avatar from day one: a stable pick from their
    /// seed / id, identical on every phone, until they choose their own.
    static func defaultAsset(for key: String?) -> String? {
        guard let key, !key.isEmpty else { return nil }
        var hash: UInt64 = 1469598103934665603
        for byte in key.utf8 { hash = (hash ^ UInt64(byte)) &* 1099511628211 }
        return starterPool[Int(hash % UInt64(starterPool.count))]
    }

    /// The bundled asset a seed points at, if any.
    static func asset(for seed: String?) -> String? {
        guard let seed, seed.hasPrefix(prefix) else { return nil }
        let name = String(seed.dropFirst(prefix.count))
        return known.contains(name) ? name : nil
    }

    static func seed(for asset: String) -> String { prefix + asset }
}

// MARK: - Avatar view

/// A user's avatar: their chosen artwork when the seed names one,
/// otherwise initials on a soft colour derived from the seed.
struct AvatarView: View {
    var name: String?
    var seed: String?
    var size: CGFloat = 44

    var body: some View {
        Group {
            if let asset = AvatarCatalog.asset(for: seed) ?? AvatarCatalog.defaultAsset(for: seed ?? name) {
                Image(asset)
                    .resizable()
                    .interpolation(.high)
                    .scaledToFill()
            } else {
                InitialsAvatar(name: name, seed: seed, size: size)
            }
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .overlay(Circle().strokeBorder(Color.primary.opacity(0.08), lineWidth: 0.5))
        .accessibilityHidden(true)
    }
}

private struct InitialsAvatar: View {
    var name: String?
    var seed: String?
    var size: CGFloat

    private var initials: String {
        let parts = (name ?? "?").split(separator: " ")
        let first = parts.first?.first.map(String.init) ?? "?"
        let second = parts.dropFirst().first?.first.map(String.init) ?? ""
        return (first + second).uppercased()
    }

    private var hue: Double {
        let text = seed ?? name ?? "yellowtag"
        let hash = text.unicodeScalars.reduce(5381) { ($0 &* 33) &+ Int($1.value) }
        return Double(abs(hash) % 360) / 360.0
    }

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [
                    Color(hue: hue, saturation: 0.35, brightness: 0.95),
                    Color(hue: hue, saturation: 0.55, brightness: 0.78),
                ],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            Text(initials)
                .font(.system(size: size * 0.38, weight: .semibold, design: .rounded))
                .foregroundStyle(.white)
        }
    }
}

// MARK: - Picker

/// The avatar gallery: collections in a grid, the current one ringed
/// in yellow. Choosing saves locally at once and syncs to the server.
struct AvatarPickerView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    @State private var pending: String?

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 14), count: 4)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                HStack {
                    Spacer()
                    AvatarView(name: store.profile?.name, seed: currentSeed, size: 112)
                        .shadow(color: .black.opacity(0.12), radius: 16, y: 8)
                        .contentTransition(.opacity)
                        .animation(DS.snappy, value: currentSeed)
                    Spacer()
                }
                .padding(.top, 8)

                ForEach(AvatarCatalog.collections) { collection in
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 6) {
                            Text(collection.title).font(.title3.weight(.bold))
                            if let need = AvatarCatalog.ridesNeeded[collection.id], !store.isAdmin {
                                let done = store.completedRides
                                Label(done >= need ? "Unlocked" : "\(need - done) more ride\(need - done == 1 ? "" : "s") to unlock",
                                      systemImage: done >= need ? "sparkles" : "lock.fill")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(done >= need ? Color.onBrand : Color.secondary)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(done >= need ? Color.brandFill : Color(.tertiarySystemFill), in: .capsule)
                            }
                            if collection.id == "host" {
                                Label(store.isHost ? "Unlocked" : "Host a ride to unlock", systemImage: store.isHost ? "steeringwheel" : "lock.fill")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(store.isHost ? Color.onBrand : Color.secondary)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(store.isHost ? Color.brandFill : Color(.tertiarySystemFill), in: .capsule)
                            }
                            if collection.id == "signature" {
                                Label("Admin", systemImage: "crown.fill")
                                    .font(.caption.weight(.bold))
                                    .foregroundStyle(Color.onBrand)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Color.brandFill, in: .capsule)
                            }
                        }
                        LazyVGrid(columns: columns, spacing: 14) {
                            ForEach(collection.assets, id: \.self) { asset in
                                cell(asset)
                            }
                        }
                    }
                }

                Text("Your avatar shows on your rides, in chats and on your profile for everyone in Yellow Tag.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .multilineTextAlignment(.center)
                    .padding(.bottom, 24)
            }
            .padding(.horizontal, 20)
        }
        .background(Color(.systemGroupedBackground))
        #if DEBUG
        .onChange(of: store.tourCue) { _, cue in
            guard let cue, cue.name == "avatarPick", let asset = cue.arg else { return }
            Haptics.play(.rigid)
            Task { await store.setAvatar(asset) }
        }
        #endif
        .navigationTitle("Choose Avatar")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if store.avatarChoice != nil {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Use Initials") {
                        Haptics.play(.soft)
                        Task { await store.setAvatar(nil) }
                    }
                }
            }
        }
    }

    private var currentSeed: String? { store.myAvatarSeed }

    private func cell(_ asset: String) -> some View {
        let selected = AvatarCatalog.asset(for: currentSeed) == asset
        let tier = AvatarCatalog.collectionId(of: asset) ?? ""
        let locked = !store.isAdmin && (
            AvatarCatalog.premium.contains(asset)
            || (AvatarCatalog.hostOnly.contains(asset) && !store.isHost)
            || store.completedRides < (AvatarCatalog.ridesNeeded[tier] ?? 0))
        return Button {
            guard !locked else { Haptics.play(.warning); return }
            Haptics.play(.rigid)
            Task { await store.setAvatar(asset) }
        } label: {
            Image(asset)
                .resizable()
                .scaledToFill()
                .aspectRatio(1, contentMode: .fit)
                .clipShape(.circle)
                .overlay(Circle().strokeBorder(selected ? Color.brandFill : Color.primary.opacity(0.06), lineWidth: selected ? 3.5 : 0.5))
                .overlay(alignment: .bottomTrailing) {
                    if selected {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 22, weight: .semibold))
                            .symbolRenderingMode(.palette)
                            .foregroundStyle(Color.onBrand, Color.brandFill)
                            .background(Circle().fill(Color(.systemBackground)).padding(2))
                            .transition(.scale.combined(with: .opacity))
                    }
                }
                .padding(2)
                .overlay {
                    if locked {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 14, weight: .bold))
                            .foregroundStyle(.white)
                            .frame(width: 30, height: 30)
                            .background(.black.opacity(0.55), in: .circle)
                    }
                }
                .opacity(locked ? 0.55 : 1)
        }
        .buttonStyle(PressableStyle(scale: 0.9, haptic: nil, shape: AnyShape(Circle())))
        .animation(DS.bouncy, value: selected)
        .accessibilityLabel(selected ? "Selected avatar" : "Avatar")
    }
}
