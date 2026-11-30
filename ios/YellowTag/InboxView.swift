import SwiftUI
import UIKit

/// Messages: conversations with hosts and riders, iMessage style.
struct InboxView: View {
    @Environment(AppStore.self) private var store
    @State private var query = ""
    @State private var path: [Conversation] = []

    private var filtered: [Conversation] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        let visible = store.conversations.filter { conversation in
            guard let other = conversation.otherUser?.id else { return true }
            return !store.blockedUserIds.contains(other)
        }
        let sorted = visible.sorted {
            ($0.lastMessage?.createdAt ?? $0.updatedAt ?? .distantPast) > ($1.lastMessage?.createdAt ?? $1.updatedAt ?? .distantPast)
        }
        guard !q.isEmpty else { return sorted }
        return sorted.filter {
            ($0.otherUser?.name ?? $0.name).lowercased().contains(q)
                || ($0.lastMessage?.content.lowercased().contains(q) ?? false)
        }
    }

    var body: some View {
        NavigationStack(path: $path) {
            Group {
                if !store.isSignedIn {
                    ScrollView {
                        EmptyStateView(
                            icon: "bubble.left.and.bubble.right.fill",
                            title: "Messages live here",
                            message: "Sign in to chat with hosts and riders about your trips.",
                            actionLabel: "Sign In",
                            action: { store.showSignIn = true }
                        )
                        .padding(.top, 60)
                    }
                } else {
                    list
                }
            }
            .navigationTitle("Messages")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { ProfileButton(size: 34) }
            }
            .navigationDestination(for: Conversation.self) { conversation in
                ChatThreadView(conversation: conversation)
            }
        }
        .onChange(of: store.chatToOpen) { _, conversation in
            guard let conversation else { return }
            path = [conversation]
            store.chatToOpen = nil
        }
        .task {
            await store.loadConversations()
            if let pending = store.chatToOpen {
                path = [pending]
                store.chatToOpen = nil
            }
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("chat"), let first = store.conversations.first, path.isEmpty {
                path = [first]
            }
            #endif
        }
    }

    private var list: some View {
        List {
            if store.conversationsLoading && store.conversations.isEmpty {
                ForEach(0..<6, id: \.self) { _ in
                    ConversationSkeleton().listRowSeparator(.hidden)
                }
            } else if let error = store.conversationsError, store.conversations.isEmpty {
                ErrorStateView(message: error) { Task { await store.loadConversations() } }
                    .listRowSeparator(.hidden)
            } else if store.conversations.isEmpty {
                EmptyStateView(
                    icon: "bubble.left.and.bubble.right.fill",
                    title: "No messages yet",
                    message: "When you join or host a ride, you can chat with everyone on it here."
                )
                .listRowSeparator(.hidden)
            } else {
                ForEach(filtered) { conversation in
                    NavigationLink(value: conversation) {
                        ConversationRow(conversation: conversation, myId: store.myUserId)
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
                    .swipeActions(edge: .leading) {
                        if conversation.isUnread {
                            Button {
                                Task {
                                    await YellowTagAPI.shared.markRead(conversationId: conversation.id)
                                    await store.loadConversations()
                                }
                            } label: { Label("Read", systemImage: "envelope.open.fill") }
                            .tint(.blue)
                        }
                    }
                }
            }
        }
        .listStyle(.plain)
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search")
        .refreshable {
            Haptics.play(.refresh)
            await store.loadConversations()
        }
        .animation(DS.spring, value: filtered.map(\.id))
    }
}

private struct ConversationRow: View {
    var conversation: Conversation
    var myId: String?

    var body: some View {
        HStack(spacing: 12) {
            Group {
                if conversation.isRideChat {
                    GroupAvatar(members: conversation.members ?? [], size: 52)
                } else {
                    AvatarView(name: conversation.otherUser?.name ?? conversation.name, seed: conversation.otherUser?.avatarSeed, size: 52)
                }
            }
                .overlay(alignment: .topLeading) {
                    if conversation.isUnread {
                        Circle()
                            .fill(Color.blue)
                            .frame(width: 11, height: 11)
                            .offset(x: -8, y: 20)
                    }
                }
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .firstTextBaseline) {
                    if conversation.isRideChat {
                        Image(systemName: "car.2.fill").font(.caption).foregroundStyle(Color.brand)
                    }
                    Text(conversation.otherUser?.name ?? conversation.name)
                        .font(.body.weight(conversation.isUnread ? .bold : .semibold))
                        .lineLimit(1)
                    Spacer()
                    if let last = conversation.lastMessage {
                        Text(timeText(last.createdAt))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
                HStack(alignment: .top) {
                    Text(preview)
                        .font(.subheadline)
                        .foregroundStyle(conversation.isUnread ? .primary : .secondary)
                        .lineLimit(2)
                    Spacer(minLength: 8)
                    if conversation.unreadCount > 0 {
                        Text("\(min(conversation.unreadCount, 99))")
                            .font(.caption2.weight(.bold).monospacedDigit())
                            .foregroundStyle(.white)
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(Color.blue, in: .capsule)
                    }
                }
            }
        }
        .padding(.vertical, 2)
    }

    private var preview: String {
        guard let last = conversation.lastMessage else {
            return conversation.isRideChat ? "Ride chat · \((conversation.members ?? []).count) people" : "No messages yet"
        }
        if last.senderId == myId { return "You: " + last.content }
        if conversation.isRideChat, let sender = conversation.members?.first(where: { $0.id == last.senderId })?.name {
            return sender.components(separatedBy: " ")[0] + ": " + last.content
        }
        return last.content
    }

    private func timeText(_ date: Date) -> String {
        let calendar = Calendar.current
        if calendar.isDateInToday(date) { return date.timeLabel }
        if calendar.isDateInYesterday(date) { return "Yesterday" }
        if let days = calendar.dateComponents([.day], from: date, to: Date()).day, days < 7 {
            return Fmt.weekday.string(from: date)
        }
        return Fmt.day.string(from: date)
    }
}

// MARK: - Chat thread

struct ChatThreadView: View {
    var conversation: Conversation

    @Environment(AppStore.self) private var store

    @State private var messages: [ChatMessage] = []
    @State private var loading = true
    @State private var loadError: String?
    @State private var draft = ""
    @State private var pending: [PendingMessage] = []
    @FocusState private var inputFocused: Bool

    struct PendingMessage: Identifiable, Equatable {
        let id = UUID()
        let content: String
        var failed = false
    }

    private var myId: String? { store.myUserId }
    private var title: String { conversation.otherUser?.name ?? conversation.name }
    private var canSend: Bool { !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 2) {
                    if conversation.isRideChat {
                        RideChatHeader(conversation: conversation)
                            .padding(.bottom, 10)
                    }
                    if loading && messages.isEmpty {
                        VStack(spacing: 12) {
                            SkeletonBubble(isMine: false)
                            SkeletonBubble(isMine: true)
                            SkeletonBubble(isMine: false)
                            SkeletonBubble(isMine: true)
                        }
                        .padding(.top, 20)
                    } else if let loadError, messages.isEmpty {
                        ErrorStateView(message: loadError) { Task { await load() } }
                    } else if messages.isEmpty && pending.isEmpty {
                        VStack(spacing: 10) {
                            AvatarView(name: title, seed: conversation.otherUser?.avatarSeed, size: 72)
                            Text(title).font(.title3.weight(.bold))
                            Text("Say hi — sort out the pickup spot and timing here.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                        }
                        .padding(.top, 60)
                        .padding(.horizontal, 40)
                    }

                    ForEach(Array(messages.enumerated()), id: \.element.id) { index, message in
                        if showsTimestamp(at: index) {
                            Text(stamp(message.createdAt))
                                .font(.caption2.weight(.medium))
                                .foregroundStyle(.secondary)
                                .padding(.top, 14)
                                .padding(.bottom, 6)
                        }
                        if message.content.hasPrefix("ℹ️") {
                            Text(message.content.replacingOccurrences(of: "ℹ️ ", with: ""))
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(Color(.tertiarySystemFill), in: .capsule)
                                .padding(.vertical, 6)
                                .frame(maxWidth: .infinity)
                                .id(message.id)
                        } else {
                        MessageBubble(
                            text: message.content,
                            isMine: message.senderId == myId,
                            groupedAbove: isGrouped(index, with: index - 1),
                            groupedBelow: isGrouped(index, with: index + 1),
                            status: statusText(for: index),
                            sender: conversation.isRideChat && message.senderId != myId ? sender(for: message) : nil
                        )
                        .id(message.id)
                        }
                    }
                    ForEach(pending) { item in
                        MessageBubble(text: item.content, isMine: true, groupedAbove: false, groupedBelow: false,
                                      status: item.failed ? nil : "Sending…", failed: item.failed)
                            .id(item.id)
                            .onTapGesture { if item.failed { Task { await retry(item) } } }
                    }
                    Color.clear.frame(height: 1).id("bottom")
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }
            .defaultScrollAnchor(.bottom)
            .scrollDismissesKeyboard(.interactively)
            .refreshable { await load() }
            .onChange(of: messages.count) { _, _ in
                withAnimation(DS.spring) { proxy.scrollTo("bottom", anchor: .bottom) }
            }
            .onChange(of: pending.count) { _, _ in
                withAnimation(DS.spring) { proxy.scrollTo("bottom", anchor: .bottom) }
            }
            .onChange(of: inputFocused) { _, focused in
                if focused {
                    Task {
                        try? await Task.sleep(for: .milliseconds(250))
                        withAnimation(DS.spring) { proxy.scrollTo("bottom", anchor: .bottom) }
                    }
                }
            }
        }
        .safeAreaInset(edge: .bottom) { inputBar }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 2) {
                    if conversation.isRideChat {
                        GroupAvatar(members: conversation.members ?? [], size: 30)
                    } else {
                        AvatarView(name: title, seed: conversation.otherUser?.avatarSeed, size: 30)
                    }
                    Text(title).font(.caption.weight(.semibold)).lineLimit(1)
                }
            }
        }
        .toolbar(.hidden, for: .tabBar)
        .task {
            store.openConversationId = conversation.id
            await load()
            await markRead()
            // Live: new messages land within a few seconds.
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                guard !Task.isCancelled else { break }
                await load(silent: true)
            }
        }
        #if DEBUG
        .onChange(of: store.demoMessages[conversation.id]?.count ?? 0) { _, _ in
            Task { await load(silent: true) }
        }
        .onChange(of: store.tourCue) { _, cue in
            guard let cue, cue.name == "chatType", let text = cue.arg else { return }
            Task {
                inputFocused = true
                try? await Task.sleep(for: .milliseconds(700))
                for character in text {
                    draft.append(character)
                    try? await Task.sleep(for: .milliseconds(character == " " ? 95 : 70))
                }
                try? await Task.sleep(for: .milliseconds(450))
                await send()
                try? await Task.sleep(for: .milliseconds(500))
                inputFocused = false
            }
        }
        #endif
        .onDisappear {
            store.openConversationId = nil
            Keyboard.dismiss()
            Task { await store.loadConversations() }
        }
        .dismissesKeyboardFocus($inputFocused)
    }

    // MARK: Input

    private var inputBar: some View {
        HStack(alignment: .bottom, spacing: 8) {
            TextField("Message", text: $draft, axis: .vertical)
                .focused($inputFocused)
                .lineLimit(1...5)
                .padding(.horizontal, 16)
                .padding(.vertical, 11)
                .frame(minHeight: 44)
                .glassEffect(.regular.interactive(), in: .rect(cornerRadius: 22, style: .continuous))
            if canSend {
                Button { Task { await send() } } label: {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 17, weight: .bold))
                        .foregroundStyle(Color.onBrand)
                        .frame(width: 44, height: 44)
                        .background(Color.brandFill, in: .circle)
                }
                .buttonStyle(PressableStyle(scale: 0.85, haptic: nil, shape: AnyShape(Circle())))
                .transition(.scale.combined(with: .opacity))
                .accessibilityLabel("Send")
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
        .animation(DS.bouncy, value: canSend)
    }

    // MARK: Grouping

    private func sender(for message: ChatMessage) -> Host? {
        message.sender ?? conversation.members?.first(where: { $0.id == message.senderId })
            ?? Host(id: message.senderId, name: message.senderName, trustScore: nil, gender: nil, avatarSeed: nil,
                    dept: nil, year: nil, uniqueId: nil, role: nil, isStudent: nil, registrationNumber: nil)
    }

    private func isGrouped(_ index: Int, with other: Int) -> Bool {
        guard messages.indices.contains(other) else { return false }
        let a = messages[index], b = messages[other]
        return a.senderId == b.senderId && abs(a.createdAt.timeIntervalSince(b.createdAt)) < 120
            && !(other > index ? showsTimestamp(at: other) : showsTimestamp(at: index))
    }

    private func showsTimestamp(at index: Int) -> Bool {
        index == 0 || messages[index].createdAt.timeIntervalSince(messages[index - 1].createdAt) > 900
    }

    private func stamp(_ date: Date) -> String {
        let calendar = Calendar.current
        if calendar.isDateInToday(date) { return "Today \(date.timeLabel)" }
        if calendar.isDateInYesterday(date) { return "Yesterday \(date.timeLabel)" }
        return date.shortDayTime
    }

    private func statusText(for index: Int) -> String? {
        guard pending.isEmpty, let lastMine = messages.lastIndex(where: { $0.senderId == myId }), lastMine == index else { return nil }
        return messages[index].readAt != nil ? "Read" : "Delivered"
    }

    // MARK: Data

    private func load(silent: Bool = false) async {
        if store.demoMode {
            let fresh = DemoData.messages(for: conversation.id, store: store)
            if fresh != messages {
                let incoming = fresh.dropFirst(messages.count).contains { $0.senderId != myId && !$0.content.hasPrefix("ℹ️") }
                if !messages.isEmpty && incoming { Feedback.received() }
                withAnimation(DS.spring) { messages = fresh }
            }
            #if DEBUG
            DemoData.markSeen(store: store)
            #endif
            loading = false
            return
        }
        if !silent && messages.isEmpty { loading = true }
        do {
            let fetched = try await YellowTagAPI.shared.fetchMessages(conversationId: conversation.id)
            let known = Set(messages.map(\.id))
            let incoming = fetched.filter { !known.contains($0.id) && $0.senderId != myId }
            if !messages.isEmpty && !incoming.isEmpty {
                Feedback.received()
                await markRead()
            }
            if fetched != messages {
                withAnimation(DS.spring) { messages = fetched }
            }
            loadError = nil
        } catch {
            if messages.isEmpty && !silent { loadError = AppStore.message(for: error) }
        }
        loading = false
    }

    private func markRead() async {
        guard !store.demoMode else { return }
        await YellowTagAPI.shared.markRead(conversationId: conversation.id)
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        draft = ""
        let item = PendingMessage(content: text)
        withAnimation(DS.spring) { pending.append(item) }
        await deliver(item)
    }

    private func retry(_ item: PendingMessage) async {
        guard let index = pending.firstIndex(of: item) else { return }
        pending[index].failed = false
        await deliver(pending[index])
    }

    private func deliver(_ item: PendingMessage) async {
        if store.demoMode {
            try? await Task.sleep(for: .milliseconds(400))
            Feedback.sent()
            withAnimation(DS.spring) {
                pending.removeAll { $0.id == item.id }
                let message = ChatMessage(id: UUID().uuidString, conversationId: conversation.id, senderId: myId ?? "", senderName: nil,
                                          content: item.content, readAt: nil, createdAt: Date(), sender: nil)
                store.demoMessages[conversation.id, default: []].append(message)
                messages.append(message)
            }
            return
        }
        do {
            let sent = try await YellowTagAPI.shared.sendMessage(conversationId: conversation.id, content: item.content)
            Feedback.sent()
            withAnimation(DS.spring) {
                pending.removeAll { $0.id == item.id }
                if !messages.contains(where: { $0.id == sent.id }) { messages.append(sent) }
            }
        } catch {
            if let index = pending.firstIndex(where: { $0.id == item.id }) { pending[index].failed = true }
            Feedback.failed()
        }
    }
}

// MARK: - Bubble

private struct MessageBubble: View {
    var text: String
    var isMine: Bool
    var groupedAbove: Bool
    var groupedBelow: Bool
    var status: String?
    var failed = false
    /// Group chats: who sent it (shown on others' messages).
    var sender: Host? = nil

    var body: some View {
        VStack(alignment: isMine ? .trailing : .leading, spacing: 3) {
            if let sender, !groupedAbove {
                Text(sender.name?.components(separatedBy: " ").first ?? "Rider")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .padding(.leading, 46)
            }
            HStack(alignment: .bottom, spacing: 6) {
                if isMine { Spacer(minLength: 56) }
                if let sender {
                    Group {
                        if groupedBelow { Color.clear } else { AvatarView(name: sender.name, seed: sender.avatarSeed, size: 30) }
                    }
                    .frame(width: 30, height: 30)
                }
                if failed {
                    Image(systemName: "exclamationmark.circle.fill").foregroundStyle(.red)
                }
                Text(text)
                    .font(.body)
                    .foregroundStyle(isMine ? Color.onBrand : Color.primary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(isMine ? Color.brandFill.opacity(failed ? 0.5 : 1) : Color(.secondarySystemFill), in: shape)
                    .textSelection(.enabled)
                if !isMine { Spacer(minLength: 56) }
            }
            if failed {
                Text("Not delivered — tap to retry").font(.caption2).foregroundStyle(.red)
            } else if let status {
                Text(status).font(.caption2).foregroundStyle(.secondary).padding(.horizontal, 4)
            }
        }
        .padding(.top, groupedAbove ? 1 : 6)
        .transition(.asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity), removal: .opacity))
    }

    private var shape: UnevenRoundedRectangle {
        let big: CGFloat = 19, small: CGFloat = 6
        return isMine
            ? UnevenRoundedRectangle(topLeadingRadius: big, bottomLeadingRadius: big,
                                     bottomTrailingRadius: groupedBelow ? small : big, topTrailingRadius: groupedAbove ? small : big,
                                     style: .continuous)
            : UnevenRoundedRectangle(topLeadingRadius: groupedAbove ? small : big, bottomLeadingRadius: groupedBelow ? small : big,
                                     bottomTrailingRadius: big, topTrailingRadius: big,
                                     style: .continuous)
    }
}

// MARK: - Group chat pieces

/// Up to three member avatars, overlapped.
struct GroupAvatar: View {
    var members: [Host]
    var size: CGFloat

    var body: some View {
        let shown = Array(members.prefix(3))
        ZStack {
            if shown.isEmpty {
                Image(systemName: "person.3.fill")
                    .font(.system(size: size * 0.38, weight: .semibold))
                    .foregroundStyle(Color.onBrand)
                    .frame(width: size, height: size)
                    .background(Color.brandFill, in: .circle)
            } else {
                ForEach(Array(shown.enumerated()), id: \.element.id) { index, member in
                    AvatarView(name: member.name, seed: member.avatarSeed, size: size * 0.62)
                        .overlay(Circle().strokeBorder(Color(.systemBackground), lineWidth: 2))
                        .offset(x: offsets(shown.count)[index].x * size, y: offsets(shown.count)[index].y * size)
                }
            }
        }
        .frame(width: size, height: size)
    }

    private func offsets(_ count: Int) -> [CGPoint] {
        switch count {
        case 1: return [.zero]
        case 2: return [CGPoint(x: -0.17, y: -0.12), CGPoint(x: 0.17, y: 0.12)]
        default: return [CGPoint(x: -0.17, y: -0.15), CGPoint(x: 0.19, y: -0.08), CGPoint(x: 0, y: 0.18)]
        }
    }
}

/// The top of a ride chat: who's in it and when it closes.
private struct RideChatHeader: View {
    var conversation: Conversation

    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: -10) {
                ForEach((conversation.members ?? []).prefix(6), id: \.id) { member in
                    AvatarView(name: member.name, seed: member.avatarSeed, size: 36)
                        .overlay(Circle().strokeBorder(Color(.systemBackground), lineWidth: 2))
                }
            }
            Text((conversation.members ?? []).compactMap { $0.name?.components(separatedBy: " ").first }.joined(separator: ", "))
                .font(.footnote.weight(.semibold))
                .multilineTextAlignment(.center)
            if let departure = conversation.departureTime {
                Text("Ride \(departure.dayLabel), \(departure.timeLabel). This chat closes a day after the ride.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity)
        .background(Color(.secondarySystemFill).opacity(0.5), in: .rect(cornerRadius: 18, style: .continuous))
        .padding(.top, 8)
    }
}
