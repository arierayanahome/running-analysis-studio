import { b64url, unb64url, userVerified } from '../../modules/lock'

/** Sensor sidik jari/wajah HP bisa dipakai lewat WebAuthn? */
export async function biometricAvailable(): Promise<boolean> {
  try {
    return typeof PublicKeyCredential !== 'undefined' && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
  } catch {
    return false
  }
}

const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n))

/** Daftarkan sidik jari (kredensial di sensor HP ini). Hasil: rawId base64url, atau null bila batal/gagal. */
export async function registerBiometric(): Promise<string | null> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: rand(32),
        rp: { name: 'Road To 40', id: location.hostname },
        user: { id: rand(16), name: 'Road To 40', displayName: 'Road To 40' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null
    return cred ? b64url(cred.rawId) : null
  } catch {
    return null
  }
}

/** Minta sidik jari. true = sistem HP memverifikasi pemiliknya. */
export async function verifyBiometric(credId: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.get({
      publicKey: {
        challenge: rand(32),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: unb64url(credId) }],
        userVerification: 'required',
        timeout: 60_000,
      },
      signal,
    })) as PublicKeyCredential | null
    if (!cred || b64url(cred.rawId) !== credId) return false
    return userVerified((cred.response as AuthenticatorAssertionResponse).authenticatorData)
  } catch {
    return false
  }
}
