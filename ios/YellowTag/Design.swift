import SwiftUI
import CoreLocation
import UIKit

// MARK: - Brand
//
// Yellow Tag: taxi yellow on calm system surfaces. Yellow is a FILL
// colour (buttons, the tag, selection) with near-black text on it;
// for tinted text and icons on plain backgrounds we use `brand`, a
// deeper amber in light mode so it stays readable on white.

extension Color {
    /// Tinted text, icons and strokes on normal backgrounds.
    /// Light: deep amber (readable on white). Dark: taxi yellow.
    static let brand = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 1.0, green: 0.839, blue: 0.039, alpha: 1)
            : UIColor(red: 0.70, green: 0.47, blue: 0.0, alpha: 1)
    })
    /// Taxi yellow — buttons, selection, the tag itself.
    static let brandFill = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 1.0, green: 0.839, blue: 0.039, alpha: 1)
            : UIColor(red: 1.0, green: 0.784, blue: 0.0, alpha: 1)
    })
    /// Text and icons placed ON brandFill.
    static let onBrand = Color(red: 0.08, green: 0.08, blue: 0.09)
    /// A soft yellow wash for selected rows and chips.
    static let brandWash = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 1.0, green: 0.839, blue: 0.039, alpha: 0.16)
            : UIColor(red: 1.0, green: 0.784, blue: 0.0, alpha: 0.18)
    })
}

/// Design tokens: 4pt grid, a few springs, one touch target.
enum DS {
    static let radiusSmall: CGFloat = 12
    static let radiusMedium: CGFloat = 18
    static let radiusLarge: CGFloat = 24
    static let radiusSheet: CGFloat = 32

    static let spring = Animation.spring(response: 0.36, dampingFraction: 0.84)
    static let snappy = Animation.spring(response: 0.26, dampingFraction: 0.82)
    static let bouncy = Animation.spring(response: 0.42, dampingFraction: 0.68)

    static let touchTarget: CGFloat = 44
}

// MARK: - Cached formatters
//
// DateFormatter / NumberFormatter are expensive to create. The old
// code built a new one for every price and date on every render of
// every row — a real CPU cost in long lists. One of each, shared.

enum Fmt {
    static let rupees: NumberFormatter = {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.currencySymbol = "₹"
        f.maximumFractionDigits = 0
        f.locale = Locale(identifier: "en_IN")
        return f
    }()
    static let dayTime: DateFormatter = make("EEE, d MMM · h:mm a")
    static let day: DateFormatter = make("EEE, d MMM")
    static let time: DateFormatter = make("h:mm a")
    static let weekday: DateFormatter = make("EEE")
    static let dayNumber: DateFormatter = make("d")
    static let month: DateFormatter = make("MMM")
    static let relative: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .abbreviated
        return f
    }()

    private static func make(_ format: String) -> DateFormatter {
        let f = DateFormatter()
        f.dateFormat = format
        f.locale = Locale(identifier: "en_IN")
        return f
    }
}

extension Double {
    /// ₹1,234 with Indian digit grouping, rounded to the nearest rupee.
    var rupees: String {
        Fmt.rupees.string(from: NSNumber(value: self)) ?? "₹\(Int(self))"
    }
}

extension Date {
    var shortDayTime: String { Fmt.dayTime.string(from: self) }
    var dayLabel: String {
        let calendar = Calendar.current
        if calendar.isDateInToday(self) { return "Today" }
        if calendar.isDateInTomorrow(self) { return "Tomorrow" }
        return Fmt.day.string(from: self)
    }
    var timeLabel: String { Fmt.time.string(from: self) }
    var relativeLabel: String { Fmt.relative.localizedString(for: self, relativeTo: Date()) }
    /// "in 2 hr", "in 25 min", or nil when it already left.
    var countdownLabel: String? {
        let seconds = timeIntervalSinceNow
        guard seconds > 0 else { return nil }
        if seconds < 3600 { return "in \(max(1, Int(seconds / 60))) min" }
        if seconds < 86_400 { return "in \(Int(seconds / 3600)) hr" }
        return nil
    }
}

// MARK: - Geography

/// Straight-line distance between two real coordinates, in km.
func straightLineKm(from: CLLocationCoordinate2D, to: CLLocationCoordinate2D) -> Double {
    CLLocation(latitude: from.latitude, longitude: from.longitude)
        .distance(from: CLLocation(latitude: to.latitude, longitude: to.longitude)) / 1000
}

// MARK: - Press styles
//
// Every tappable element in the app uses one of these. Two rules fix
// the "you have to hit the exact text" problem:
//  1. The whole label (padding and background included) is the hit
//     area — callers put padding/background INSIDE the label, and the
//     style adds a contentShape over all of it.
//  2. The haptic fires on touch-DOWN, the instant the finger lands,
//     like the system controls — not on release, which feels late.

/// The default press: a quick shrink + dim, a crisp haptic on touch-down.
struct PressableStyle: ButtonStyle {
    var scale: CGFloat = 0.95
    var haptic: HapticKind? = .tap
    var shape: AnyShape = AnyShape(Rectangle())

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(shape)
            .scaleEffect(configuration.isPressed ? scale : 1)
            .opacity(configuration.isPressed ? 0.82 : 1)
            .animation(.spring(response: 0.22, dampingFraction: 0.62), value: configuration.isPressed)
            .onChange(of: configuration.isPressed) { _, pressed in
                if pressed, let haptic { Haptics.play(haptic) }
            }
    }
}

extension ButtonStyle where Self == PressableStyle {
    static var pressable: PressableStyle { PressableStyle() }
    static func pressable(scale: CGFloat = 0.95, haptic: HapticKind? = .tap) -> PressableStyle {
        PressableStyle(scale: scale, haptic: haptic)
    }
}

/// The primary call to action: a yellow Liquid Glass capsule with
/// near-black text, full width. Greys out cleanly when disabled.
struct PrimaryButtonStyle: ButtonStyle {
    var tint: Color = .brandFill
    var foreground: Color = .onBrand
    var height: CGFloat = 54

    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(isEnabled ? foreground : Color.secondary)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(isEnabled ? tint : Color(.systemFill), in: .capsule)
            .glassEffect(.regular.tint(isEnabled ? tint.opacity(0.35) : .clear).interactive(), in: .capsule)
            .contentShape(.capsule)
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.24, dampingFraction: 0.6), value: configuration.isPressed)
            .onChange(of: configuration.isPressed) { _, pressed in
                if pressed { Haptics.play(.rigid) }
            }
    }
}

/// Secondary action: a neutral glass capsule.
struct SecondaryButtonStyle: ButtonStyle {
    var tint: Color = .primary
    var height: CGFloat = 50

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(tint)
            .frame(maxWidth: .infinity, minHeight: height)
            .glassEffect(.regular.interactive(), in: .capsule)
            .contentShape(.capsule)
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.24, dampingFraction: 0.6), value: configuration.isPressed)
            .onChange(of: configuration.isPressed) { _, pressed in
                if pressed { Haptics.play(.tap) }
            }
    }
}

extension ButtonStyle where Self == PrimaryButtonStyle {
    static var primary: PrimaryButtonStyle { PrimaryButtonStyle() }
}

extension ButtonStyle where Self == SecondaryButtonStyle {
    static var secondary: SecondaryButtonStyle { SecondaryButtonStyle() }
}

// MARK: - Surfaces

extension View {
    /// Content card — plain grouped surface, continuous corners.
    func surfaceCard(cornerRadius: CGFloat = DS.radiusLarge) -> some View {
        background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: cornerRadius, style: .continuous))
    }

    /// A chip: capsule fill, yellow when selected.
    func chip(selected: Bool) -> some View {
        self
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(selected ? Color.onBrand : Color.primary)
            .padding(.horizontal, 14)
            .frame(minHeight: 36)
            .background(selected ? Color.brandFill : Color(.tertiarySystemFill), in: .capsule)
            .contentShape(.capsule)
    }
}

// MARK: - Live dot
//
// A status dot. The old version ran a repeat-forever SwiftUI
// animation in every row that showed it — a constant redraw that kept
// the CPU busy. This uses an SF Symbol effect, which the system runs
// efficiently, and only pulses where `pulsing` is asked for.

struct LiveDot: View {
    var color: Color = .green
    var pulsing = false

    var body: some View {
        Image(systemName: "circle.fill")
            .font(.system(size: 8))
            .foregroundStyle(color)
            .symbolEffect(.pulse, options: .repeating, isActive: pulsing)
            .accessibilityHidden(true)
    }
}

// MARK: - Journey strip

/// Origin → destination with a route line — the visual signature.
struct JourneyStrip: View {
    var origin: String
    var destination: String
    var lineColor: Color = .brand
    var font: Font = .subheadline.weight(.semibold)

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(spacing: 0) {
                Circle()
                    .strokeBorder(lineColor, lineWidth: 2.5)
                    .frame(width: 10, height: 10)
                Rectangle()
                    .fill(lineColor.opacity(0.35))
                    .frame(width: 2, height: 20)
                Circle()
                    .fill(lineColor)
                    .frame(width: 10, height: 10)
            }
            .padding(.top, 5)
            VStack(alignment: .leading, spacing: 10) {
                Text(origin).font(font).lineLimit(1)
                Text(destination).font(font).lineLimit(1)
            }
        }
    }
}

// MARK: - Seats

struct SeatDots: View {
    var total: Int
    var taken: Int

    var body: some View {
        HStack(spacing: 3) {
            ForEach(0..<max(1, min(total, 6)), id: \.self) { index in
                Image(systemName: index < taken ? "person.fill" : "person")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(index < taken ? Color.secondary : Color.brand)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(max(0, total - taken)) of \(total) seats left")
    }
}

// MARK: - Badge

struct RideBadge: View {
    var text: String
    var tint: Color

    var body: some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .foregroundStyle(tint)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(tint.opacity(0.14), in: .capsule)
            .lineLimit(1)
            .fixedSize()
    }
}

struct StatusPill: View {
    var text: String
    var color: Color

    var body: some View {
        Text(text)
            .font(.caption2.weight(.bold))
            .foregroundStyle(color)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(color.opacity(0.14), in: .capsule)
            .lineLimit(1)
            .fixedSize()
    }
}

// MARK: - Trust

/// Circular trust-score indicator (0–100).
struct TrustRing: View {
    var score: Int
    var size: CGFloat = 52

    private var color: Color { score >= 80 ? .green : score >= 50 ? .orange : .red }

    var body: some View {
        ZStack {
            Circle().stroke(Color(.tertiarySystemFill), lineWidth: 3.5)
            Circle()
                .trim(from: 0, to: CGFloat(max(0, min(100, score))) / 100)
                .stroke(color, style: StrokeStyle(lineWidth: 3.5, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text("\(score)")
                .font(.system(size: size * 0.3, weight: .bold, design: .rounded))
                .monospacedDigit()
        }
        .frame(width: size, height: size)
        .accessibilityLabel("Trust score \(score)")
    }
}

/// Host line: avatar, name, verified seal, trust. Never a fake rating.
struct TrustLine: View {
    var host: Host?
    var size: CGFloat = 26

    var body: some View {
        HStack(spacing: 6) {
            AvatarView(name: host?.name, seed: host?.avatarSeed, size: size)
            Text(host?.name ?? "Host")
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
            if host?.isStudent == true {
                Image(systemName: "checkmark.seal.fill")
                    .foregroundStyle(Color.brand)
                    .font(.caption)
            }
            if let score = host?.trustScore {
                Text("· \(score)")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(.secondary)
                    .monospacedDigit()
            }
        }
        .lineLimit(1)
    }
}

// MARK: - States

struct EmptyStateView: View {
    var icon: String
    var title: String
    var message: String
    var actionLabel: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: icon)
                .font(.system(size: 30, weight: .semibold))
                .foregroundStyle(Color.brand)
                .frame(width: 76, height: 76)
                .background(Color.brandWash, in: .circle)
            VStack(spacing: 6) {
                Text(title)
                    .font(.title3.weight(.bold))
                    .multilineTextAlignment(.center)
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 24)
            if let actionLabel, let action {
                Button(actionLabel, action: action)
                    .buttonStyle(PrimaryButtonStyle(height: 48))
                    .frame(maxWidth: 240)
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 32)
    }
}

struct ErrorStateView: View {
    var message: String
    var retry: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.exclamationmark")
                .font(.system(size: 26, weight: .semibold))
                .foregroundStyle(.secondary)
                .frame(width: 64, height: 64)
                .background(Color(.tertiarySystemFill), in: .circle)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            Button("Try again", action: retry)
                .buttonStyle(SecondaryButtonStyle(height: 44))
                .frame(maxWidth: 180)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

// MARK: - Skeletons
//
// The old shimmer slid a gradient across each card on a repeating
// offset animation and clipped it with a mismatched radius — which
// is what "the skeleton breaks" looked like (and it flashed white in
// dark mode). Skeletons now use a gentle opacity pulse: no geometry
// changes at all, so nothing can jump, and they look right in both
// appearances. Every skeleton matches its real row's height.

private struct PulseModifier: ViewModifier {
    @State private var dim = false

    func body(content: Content) -> some View {
        content
            .opacity(dim ? 0.45 : 1)
            .onAppear {
                withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) { dim = true }
            }
            .accessibilityLabel("Loading")
    }
}

extension View {
    func skeletonPulse() -> some View { modifier(PulseModifier()) }
}

struct SkeletonBlock: View {
    var width: CGFloat? = nil
    var height: CGFloat
    var radius: CGFloat = 6

    var body: some View {
        RoundedRectangle(cornerRadius: radius, style: .continuous)
            .fill(Color(.systemFill))
            .frame(width: width, height: height)
    }
}

/// Shaped like RideRowView: journey on the left, price on the right,
/// divider, host + time underneath.
struct RideCardSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 12) {
                    SkeletonBlock(width: 160, height: 14)
                    SkeletonBlock(width: 120, height: 14)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 6) {
                    SkeletonBlock(width: 60, height: 22)
                    SkeletonBlock(width: 44, height: 10)
                }
            }
            Divider()
            HStack(spacing: 8) {
                Circle().fill(Color(.systemFill)).frame(width: 26, height: 26)
                SkeletonBlock(width: 96, height: 12)
                Spacer()
                SkeletonBlock(width: 84, height: 12)
            }
        }
        .padding(16)
        .surfaceCard()
        .skeletonPulse()
    }
}

struct ConversationSkeleton: View {
    var body: some View {
        HStack(spacing: 12) {
            Circle().fill(Color(.systemFill)).frame(width: 52, height: 52)
            VStack(alignment: .leading, spacing: 8) {
                SkeletonBlock(width: 140, height: 14)
                SkeletonBlock(width: 200, height: 12)
            }
            Spacer()
        }
        .padding(.vertical, 6)
        .skeletonPulse()
    }
}

struct SkeletonBubble: View {
    var isMine: Bool

    var body: some View {
        HStack {
            if isMine { Spacer(minLength: 60) }
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(Color(.systemFill))
                .frame(width: isMine ? 180 : 150, height: 38)
            if !isMine { Spacer(minLength: 60) }
        }
        .skeletonPulse()
    }
}

struct SkeletonProfileHeader: View {
    var body: some View {
        VStack(spacing: 12) {
            Circle().fill(Color(.systemFill)).frame(width: 96, height: 96)
            SkeletonBlock(width: 160, height: 20)
            SkeletonBlock(width: 200, height: 12)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 20)
        .skeletonPulse()
    }
}

// MARK: - Route palette

/// One colour per route on the home map — 10 distinct colours that
/// read on both the light and dark map.
enum RoutePalette {
    static let colors: [Color] = [
        Color(red: 1.00, green: 0.72, blue: 0.00),  // taxi yellow
        Color(red: 0.20, green: 0.60, blue: 1.00),  // blue
        Color(red: 1.00, green: 0.30, blue: 0.40),  // coral
        Color(red: 0.20, green: 0.78, blue: 0.55),  // green
        Color(red: 0.62, green: 0.40, blue: 1.00),  // violet
        Color(red: 1.00, green: 0.50, blue: 0.10),  // orange
        Color(red: 0.10, green: 0.75, blue: 0.85),  // cyan
        Color(red: 0.95, green: 0.35, blue: 0.75),  // pink
        Color(red: 0.55, green: 0.80, blue: 0.15),  // lime
        Color(red: 0.40, green: 0.45, blue: 0.95),  // indigo
    ]
}

// MARK: - In-app banner (toast)

/// A glass banner that drops in from the top for live events — new
/// message, request approved, ride published. Shown by ContentView.
struct ToastBanner: View {
    var toast: Toast

    var body: some View {
        HStack(spacing: 12) {
            if toast.avatarName != nil || toast.avatarSeed != nil {
                AvatarView(name: toast.avatarName, seed: toast.avatarSeed, size: 38)
            } else {
                Image(systemName: toast.icon)
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(Color.onBrand)
                    .frame(width: 34, height: 34)
                    .background(Color.brandFill, in: .circle)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(toast.title)
                    .font(.subheadline.weight(.semibold))
                    .lineLimit(1)
                if let subtitle = toast.subtitle {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .glassEffect(.regular, in: .rect(cornerRadius: 22, style: .continuous))
        .padding(.horizontal, 16)
    }
}

/// One scripted step of the DEBUG video tour (see `AppStore.cue`).
struct TourCue: Equatable {
    let id = UUID()
    var name: String
    var arg: String?
}

struct Toast: Identifiable, Equatable {
    let id = UUID()
    var icon: String
    var title: String
    var subtitle: String?
    /// Message banners: who sent it, and the chat to open on tap.
    var avatarName: String? = nil
    var avatarSeed: String? = nil
    var conversation: Conversation? = nil

    static func == (a: Toast, b: Toast) -> Bool { a.id == b.id }
}

// MARK: - Sharing

enum RideShare {
    static func text(for ride: Ride) -> String {
        var parts = ["🚕 \(ride.origin) → \(ride.destination)", "\(ride.departureTime.dayLabel), \(ride.departureTime.timeLabel)"]
        if let price = ride.viewerPrice { parts.append("\(price.rupees) per seat · \(ride.seatsLeft) seat\(ride.seatsLeft == 1 ? "" : "s") left") }
        parts.append("Find it on Yellow Tag 🚕")
        return parts.joined(separator: "\n")
    }
}

// MARK: - Vehicle glyph

/// The vehicle icon: SF Symbols for car and bike, and a custom
/// auto-rickshaw (there is no system symbol for one).
struct VehicleGlyph: View {
    var type: String
    var size: CGFloat = 18

    var body: some View {
        switch type.uppercased() {
        case "AUTO":
            Image("AutoRickshaw")
                .renderingMode(.template)
                .resizable()
                .scaledToFit()
                .frame(width: size * 1.35, height: size * 1.12)
        case "BIKE":
            Image(systemName: "scooter").font(.system(size: size, weight: .semibold))
        default:
            Image(systemName: "car.fill").font(.system(size: size, weight: .semibold))
        }
    }
}
