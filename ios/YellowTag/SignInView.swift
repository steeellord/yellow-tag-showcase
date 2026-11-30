import SwiftUI
import UIKit

/// Native sign-in: email code + Google, straight against Clerk's
/// Frontend API over URLSession (see ClerkAuthSession in
/// YellowTagAPI.swift). No Clerk SDK (its requests carry `_is_native`
/// and this instance rejects them), no WebView of any kind, and no
/// Clerk branding anywhere on screen.
///
/// - Email code: email -> code sent -> 6-digit code -> session.
///   The code field takes SMS autofill (.oneTimeCode) and paste.
/// - Google: "Continue with Google" opens the system browser
///   (ASWebAuthenticationSession), so Google shows the device's
///   Gmail account chooser for one-tap sign-in. If the callback
///   ever arrives without rotating_token_nonce, the screen says so
///   honestly — that needs a dashboard setting only the owner can
///   change — and offers the email code instead of dying silently.
struct SignInView: View {
    @Environment(AppStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    private var auth: ClerkAuthSession { store.auth }

    private enum Step { case email, code }

    @State private var step: Step = .email
    @State private var email = ""
    @State private var code = ""
    @State private var previousCodeCount = 0
    @State private var safeIdentifier: String?
    @State private var isBusy = false
    @State private var googleBusy = false
    @State private var errorMessage: String?
    @State private var infoMessage: String?
    @State private var needsSecondFactor = false
    @State private var googleNeedsSetting = false
    @State private var resendAvailableAt: Date?
    @State private var lastHandledGoogleOutcome: GoogleSignInOutcome?
    @State private var legalDoc: LegalView.Document?
    @FocusState private var emailFocused: Bool
    @FocusState private var codeFocused: Bool

    private var isValidEmail: Bool {
        let parts = email.split(separator: "@")
        guard parts.count == 2, !parts[0].isEmpty, parts[1].contains(".") else { return false }
        return !email.contains(" ")
    }

    private var resendRemaining: Int {
        guard let until = resendAvailableAt else { return 0 }
        return max(0, Int(until.timeIntervalSinceNow.rounded(.up)))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 24) {
                    headerView
                        .padding(.top, 24)

                    if let errorMessage {
                        banner(message: errorMessage, systemImage: "exclamationmark.circle.fill", color: .red)
                    }
                    if let infoMessage {
                        banner(message: infoMessage, systemImage: "checkmark.circle.fill", color: .green)
                    }

                    if googleNeedsSetting {
                        googleSettingBanner
                    }

                    if needsSecondFactor {
                        secondFactorBanner
                    } else {
                        switch step {
                        case .email:
                            emailStepView
                        case .code:
                            codeStepView
                        }
                    }
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
            .navigationTitle("Sign in")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        Keyboard.dismiss()
                        dismiss()
                    } label: { Image(systemName: "xmark") }
                    .accessibilityLabel("Close")
                }
            }
            .onChange(of: store.isSignedIn) { _, signedIn in
                if signedIn {
                    Feedback.success()
                    Keyboard.dismiss()
                    Task {
                        await store.refreshAfterAuth()
                        _ = await NotificationManager.requestPermission()
                    }
                    dismiss()
                }
            }
            .sheet(item: $legalDoc) { doc in
                NavigationStack { LegalView(document: doc) }
            }
            .onChange(of: auth.googleOutcome) { _, outcome in
                // The onOpenURL safety-net path: a callback that
                // arrived outside the system-browser flow.
                if let outcome { applyGoogleOutcome(outcome) }
            }
            .task {
                // Let the screen draw first, then raise the keyboard.
                try? await Task.sleep(for: .milliseconds(450))
                if step == .email { emailFocused = true }
            }
            .scrollDismissesKeyboard(.interactively)
            .dismissesKeyboardFocus($emailFocused)
            .dismissesKeyboardFocus($codeFocused)
        }
    }

    // MARK: Header

    private var headerView: some View {
        VStack(spacing: 14) {
            Image("Logo")
                .resizable()
                .frame(width: 92, height: 92)
                .clipShape(.rect(cornerRadius: 22, style: .continuous))
                .shadow(color: .black.opacity(0.18), radius: 18, y: 10)
            Text(step == .code ? "Check your email" : "Welcome to Yellow Tag")
                .font(.system(.title, design: .rounded).weight(.bold))
            Text(step == .code
                 ? "Enter the 6-digit code sent to \(safeIdentifier ?? email)."
                 : "Share rides with fellow VITians and split the fare fairly.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
        }
    }

    // MARK: Email step

    private var emailStepView: some View {
        VStack(spacing: 16) {
            TextField("Email address", text: $email)
                .keyboardType(.emailAddress)
                .textContentType(.emailAddress)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .focused($emailFocused)
                .padding(.horizontal, 18)
                .frame(height: 54)
                .background(Color(.secondarySystemBackground), in: .capsule)
                .submitLabel(.continue)
                .onSubmit { Task { await continueWithEmail() } }

            Button {
                Task { await continueWithEmail() }
            } label: {
                if isBusy {
                    ProgressView().tint(Color.onBrand)
                } else {
                    Text("Continue")
                }
            }
            .buttonStyle(.primary)
            .disabled(!isValidEmail || isBusy || googleBusy)

            orDivider

            Button {
                Task { await continueWithGoogle() }
            } label: {
                HStack(spacing: 10) {
                    if googleBusy {
                        ProgressView()
                    } else {
                        Text("G")
                            .font(.system(size: 20, weight: .bold))
                            .foregroundStyle(Color(red: 0.26, green: 0.52, blue: 0.96))
                        Text("Continue with Google")
                    }
                }
            }
            .buttonStyle(SecondaryButtonStyle(height: 54))
            .disabled(isBusy || googleBusy)

            termsLine
                .padding(.top, 4)
        }
    }

    private var termsLine: some View {
        VStack(spacing: 4) {
            Text("By continuing you agree to Yellow Tag's")
                .font(.footnote)
                .foregroundStyle(.secondary)
            HStack(spacing: 4) {
                Button("Terms of Service") { legalDoc = .terms }
                Text("and").foregroundStyle(.secondary)
                Button("Privacy Policy") { legalDoc = .privacy }
            }
            .font(.footnote.weight(.semibold))
            .tint(Color.brand)
        }
        .multilineTextAlignment(.center)
    }

    private var orDivider: some View {
        HStack(spacing: 12) {
            Rectangle().fill(Color(.separator)).frame(height: 1)
            Text("or")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Rectangle().fill(Color(.separator)).frame(height: 1)
        }
    }

    // MARK: Code step

    private var codeStepView: some View {
        VStack(spacing: 20) {
            codeEntryView

            Button("Paste code") {
                Haptics.play(.tap)
                if let pasted = UIPasteboard.general.string {
                    let digits = pasted.filter { $0.isNumber }
                    if !digits.isEmpty {
                        code = String(digits.prefix(6))
                    }
                }
            }
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Color.brand)
            .disabled(code.count == 6 || isBusy)

            Button {
                Task { await verifyCode() }
            } label: {
                Text("Verify")
            }
            .buttonStyle(.primary)
            .disabled(code.count != 6 || isBusy)

            TimelineView(.periodic(from: .now, by: 1)) { _ in
                Button {
                    Task { await resendCode() }
                } label: {
                    Text(resendRemaining > 0
                         ? "Resend code in 0:\(String(format: "%02d", resendRemaining))"
                         : "Resend code")
                        .font(.subheadline.weight(.semibold))
                }
                .disabled(resendRemaining > 0 || isBusy)
                .foregroundStyle(resendRemaining > 0 ? .secondary : Color.brand)
            }

            Button("Use a different email") {
                Haptics.play(.tap)
                withAnimation(DS.spring) {
                    step = .email
                    code = ""
                    previousCodeCount = 0
                    errorMessage = nil
                    infoMessage = nil
                }
                emailFocused = true
            }
            .font(.subheadline)
            .foregroundStyle(.secondary)

            if isBusy {
                ProgressView("Checking code…")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
    }

    /// Six boxes over one invisible field: the field takes SMS
    /// autofill (.oneTimeCode) and typing, the boxes just render
    /// it. Tapping a box focuses the field.
    private var codeEntryView: some View {
        ZStack {
            HStack(spacing: 10) {
                ForEach(0..<6, id: \.self) { index in
                    digitBox(index: index)
                }
            }
            TextField("", text: $code)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
                .focused($codeFocused)
                .opacity(0.01)
                .frame(width: 1, height: 1)
                .onChange(of: code) { _, newValue in
                    let digits = newValue.filter { $0.isNumber }
                    if digits.count > 6 {
                        code = String(digits.prefix(6))
                    } else if digits != newValue {
                        code = digits
                    }
                    if digits.count > previousCodeCount {
                        Haptics.selection()
                    }
                    previousCodeCount = digits.count
                    if digits.count == 6 {
                        Task { await verifyCode() }
                    }
                }
        }
        .contentShape(.rect)
        .onTapGesture { codeFocused = true }
        .onAppear { codeFocused = true }
    }

    private func digitBox(index: Int) -> some View {
        let char = code.count > index
            ? String(code[code.index(code.startIndex, offsetBy: index)])
            : ""
        let isActive = codeFocused && code.count == index
        return ZStack {
            RoundedRectangle(cornerRadius: DS.radiusSmall)
                .fill(Color(.secondarySystemBackground))
                .frame(width: 48, height: 56)
                .overlay(
                    RoundedRectangle(cornerRadius: DS.radiusSmall)
                        .stroke(isActive ? Color.brandFill : Color(.separator), lineWidth: isActive ? 2.5 : 1)
                )
            Text(char)
                .font(.system(size: 24, weight: .semibold, design: .rounded))
        }
    }

    // MARK: Banners

    private func banner(message: String, systemImage: String, color: Color) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: systemImage)
                .foregroundStyle(color)
            Text(message)
                .font(.subheadline)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(color.opacity(0.1), in: .rect(cornerRadius: DS.radiusMedium))
    }

    private var googleSettingBanner: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(.orange)
                Text("Google sign-in needs a dashboard setting")
                    .font(.headline)
            }
            Text("Google sign-in needs a setting on Yellow Tag's Clerk dashboard that only the owner can change. Email code works right now.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button("Use email code instead") {
                Haptics.play(.tap)
                googleNeedsSetting = false
                errorMessage = nil
                withAnimation(DS.spring) { step = .email }
                emailFocused = true
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
            .tint(Color.brand)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.orange.opacity(0.1), in: .rect(cornerRadius: DS.radiusMedium))
    }

    private var secondFactorBanner: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "lock.fill")
                    .foregroundStyle(.orange)
                Text("A second step is turned on")
                    .font(.headline)
            }
            Text("That code was right, but this account asks for a second verification step the app doesn't support yet. Use a different account, or sign in on the website.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button("Start over") {
                Haptics.play(.tap)
                needsSecondFactor = false
                code = ""
                previousCodeCount = 0
                errorMessage = nil
                withAnimation(DS.spring) { step = .email }
                emailFocused = true
            }
            .buttonStyle(.bordered)
            .controlSize(.small)
            .tint(Color.brand)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.orange.opacity(0.1), in: .rect(cornerRadius: DS.radiusMedium))
    }

    // MARK: Actions

    private func continueWithEmail() async {
        guard isValidEmail, !isBusy else { return }
        Haptics.play(.tap)
        isBusy = true
        errorMessage = nil
        infoMessage = nil
        do {
            let factor = try await auth.startEmailSignIn(email: email)
            safeIdentifier = factor.safeIdentifier
            resendAvailableAt = Date().addingTimeInterval(30)
            code = ""
            previousCodeCount = 0
            withAnimation(DS.spring) { step = .code }
        } catch let error as ClerkAuthError {
            errorMessage = error.errorDescription
            Haptics.error()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
        isBusy = false
    }

    private func verifyCode() async {
        guard code.count == 6, !isBusy else { return }
        Haptics.play(.tap)
        isBusy = true
        errorMessage = nil
        infoMessage = nil
        do {
            let outcome = try await auth.attemptEmailCode(code)
            switch outcome {
            case .complete:
                break // isSignedIn flips; its onChange dismisses.
            case .needsSecondFactor:
                needsSecondFactor = true
                Haptics.error()
            }
        } catch let error as ClerkAuthError {
            switch error {
            case .invalidCode:
                errorMessage = error.errorDescription
                code = ""
                previousCodeCount = 0
                Haptics.error()
            case .network:
                // Ambiguous: the code may have been accepted despite
                // the timeout. Check before showing a bogus error.
                if await auth.checkInFlightSignIn() {
                    isBusy = false
                    return
                }
                errorMessage = "The request timed out. Tap Verify to try again, or request a new code."
                Haptics.error()
            default:
                errorMessage = error.errorDescription
                Haptics.error()
            }
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
        isBusy = false
    }

    private func resendCode() async {
        guard resendRemaining == 0, !isBusy else { return }
        Haptics.play(.tap)
        isBusy = true
        errorMessage = nil
        do {
            try await auth.prepareEmailCode()
            resendAvailableAt = Date().addingTimeInterval(30)
            infoMessage = "A new code is on its way to \(safeIdentifier ?? email)."
            code = ""
            previousCodeCount = 0
        } catch let error as ClerkAuthError {
            errorMessage = error.errorDescription
            Haptics.error()
        } catch {
            errorMessage = error.localizedDescription
            Haptics.error()
        }
        isBusy = false
    }

    private func continueWithGoogle() async {
        guard !googleBusy else { return }
        Haptics.play(.tap)
        googleBusy = true
        errorMessage = nil
        googleNeedsSetting = false
        lastHandledGoogleOutcome = nil
        let outcome = await auth.signInWithGoogle()
        googleBusy = false
        applyGoogleOutcome(outcome)
    }

    /// Applies a Google outcome once (the direct return value and
    /// the observed `googleOutcome` can both fire for the same
    /// round trip — the guard keeps the haptic + message single).
    private func applyGoogleOutcome(_ outcome: GoogleSignInOutcome) {
        guard outcome != lastHandledGoogleOutcome else { return }
        lastHandledGoogleOutcome = outcome
        switch outcome {
        case .completed:
            break // isSignedIn flips; its onChange dismisses.
        case .cancelled:
            break // Silent return to the sign-in screen.
        case .missingNonce:
            googleNeedsSetting = true
            Haptics.error()
        case .cancelledAfterBrowser:
            errorMessage = "Google sign-in didn't finish — the browser closed before the app got the sign-in back. If an error page showed there, the app's Google redirect still needs a setting. The email code works right now."
            Haptics.error()
        case .failed(let error):
            errorMessage = error.errorDescription
            Haptics.error()
        }
    }
}
