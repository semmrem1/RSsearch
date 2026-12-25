import SwiftUI

struct LoginAnsicht: View {
    @Environment(AppModell.self) private var modell
    @State private var email = ""
    @State private var passwort = ""
    @State private var fehler: String?
    @State private var laeuft = false
    @FocusState private var fokus: Feld?
    enum Feld { case email, passwort }

    var body: some View {
        ScrollView {
            VStack(spacing: 28) {
                VStack(spacing: 14) {
                    Image(systemName: "house.fill")
                        .font(.system(size: 40, weight: .semibold))
                        .foregroundStyle(Farbe.akzent)
                        .frame(width: 96, height: 96)
                        .glassEffect(.regular, in: .rect(cornerRadius: 28))
                        .accessibilityHidden(true)
                    Text("PRimmo").font(.largeTitle.bold())
                    Text("Eure Eigenheimsuche").foregroundStyle(Farbe.text2)
                }
                .padding(.top, 72)

                VStack(spacing: 12) {
                    TextField("E-Mail", text: $email)
                        .textContentType(.username).keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($fokus, equals: .email).submitLabel(.next)
                        .onSubmit { fokus = .passwort }
                        .modifier(Eingabefeld())
                    SecureField("Passwort", text: $passwort)
                        .textContentType(.password)
                        .focused($fokus, equals: .passwort).submitLabel(.go)
                        .onSubmit(anmelden)
                        .modifier(Eingabefeld())
                    if let fehler {
                        Label(fehler, systemImage: "exclamationmark.triangle.fill")
                            .font(.subheadline).foregroundStyle(Farbe.warm)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }

                Button(action: anmelden) {
                    Group { if laeuft { ProgressView() } else { Text("Anmelden").fontWeight(.semibold) } }
                        .frame(maxWidth: .infinity, minHeight: 34)
                }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
                .disabled(laeuft || email.isEmpty || passwort.isEmpty)

                Text("Gleiches Konto wie in der Web-App.").font(.footnote).foregroundStyle(Farbe.text2)
            }
            .padding(.horizontal, 28)
        }
        .scrollBounceBehavior(.basedOnSize)
        .background { Hintergrund() }
    }

    private func anmelden() {
        guard !laeuft, !email.isEmpty, !passwort.isEmpty else { return }
        laeuft = true
        fehler = nil
        Task {
            do { try await modell.anmelden(email: email.trimmingCharacters(in: .whitespaces), passwort: passwort) } catch { fehler = error.localizedDescription }
            laeuft = false
        }
    }
}

private struct Eingabefeld: ViewModifier {
    func body(content: Content) -> some View {
        content.padding(.horizontal, 18).frame(minHeight: 54)
            .background(Farbe.karte, in: .rect(cornerRadius: 18))
            .overlay { RoundedRectangle(cornerRadius: 18).strokeBorder(Farbe.linie) }
    }
}
