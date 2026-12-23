// Edge Function "erinnerung": verschickt fällige Erinnerungen als Web-Push.
// Wird nur von der Datenbank aufgerufen (run_reminders) und prüft deren Geheimnis.
// In Supabase muss für diese Funktion "Verify JWT" ausgeschaltet sein.
const env = (k: string) => Deno.env.get(k) ?? ''
const APP = 'https://c9dmgzjrmn-afk.github.io/tvo-la-trainingsplan/'
const te = new TextEncoder()
type Bytes = Uint8Array<ArrayBuffer>
interface Due { endpoint: string; p256dh: string; auth: string; title: string; body: string }

const b64 = (b: ArrayBuffer | Bytes) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string): Bytes => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const join = (...p: Bytes[]): Bytes => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length } return o }
const EC = { name: 'ECDH', namedCurve: 'P-256' }, DSA = { name: 'ECDSA', namedCurve: 'P-256' }

async function hkdf(secret: Bytes, salt: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

/** Verschlüsselt nach RFC 8291 (aes128gcm) */
export async function encrypt(text: string, p256dh: string, auth: string): Promise<Bytes> {
  const theirs = unb64(p256dh), salt = crypto.getRandomValues(new Uint8Array(16))
  const mine = await crypto.subtle.generateKey(EC, true, ['deriveBits']) as CryptoKeyPair
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, mine.privateKey, 256))
  const ikm = await hkdf(shared, unb64(auth), join(te.encode('WebPush: info\0'), theirs, pub), 32)
  const cek = await crypto.subtle.importKey('raw', await hkdf(ikm, salt, te.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const nonce = await hkdf(ikm, salt, te.encode('Content-Encoding: nonce\0'), 12)
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cek, join(te.encode(text), new Uint8Array([2]))))
  return join(salt, new Uint8Array([0, 0, 16, 0, pub.length]), pub, body)
}

/** Ausweis des Servers gegenüber dem Push-Dienst (VAPID) */
export async function vapid(endpoint: string, publicKey: string, privateKey: JsonWebKey): Promise<string> {
  const part = (x: unknown) => b64(te.encode(JSON.stringify(x)))
  const data = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: APP })}`
  const key = await crypto.subtle.importKey('jwk', privateKey, DSA, false, ['sign'])
  return `vapid t=${data}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(data)))}, k=${publicKey}`
}

async function rpc(name: string, args: unknown) {
  let secret = ''
  try { secret = JSON.parse(env('SUPABASE_SECRET_KEYS')).default ?? '' } catch { /* ältere Projekte haben nur den service_role-Schlüssel */ }
  const legacy = env('SUPABASE_SERVICE_ROLE_KEY')
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(secret ? { apikey: secret } : { apikey: legacy, Authorization: `Bearer ${legacy}` }) }
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) })
  if (!r.ok) throw new Error(`${name}: ${r.status} ${await r.text()}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

export async function handler(req: Request): Promise<Response> {
  const secret = (await req.json().catch(() => null))?.secret
  if (typeof secret !== 'string' || secret.length < 32) return new Response('Kein Zugriff', { status: 401 })
  try {
    let c = await rpc('claim_reminders', { p_secret: secret })
    if (c.needKey) {
      const k = await crypto.subtle.generateKey(DSA, true, ['sign', 'verify']) as CryptoKeyPair
      const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', k.privateKey)
      await rpc('store_push_keys', { p_secret: secret, p_public: b64(await crypto.subtle.exportKey('raw', k.publicKey)), p_private: { kty, crv, x, y, d } })
      c = await rpc('claim_reminders', { p_secret: secret })
    }
    const gone: string[] = []
    const status = await Promise.all((c.due as Due[]).map(async (s) => {
      try {
        const r = await fetch(s.endpoint, {
          method: 'POST', body: await encrypt(JSON.stringify({ title: s.title, body: s.body }), s.p256dh, s.auth),
          headers: { Authorization: await vapid(s.endpoint, c.publicKey, c.privateKey), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '14400', Urgency: 'high' },
        })
        if (r.status === 404 || r.status === 410) gone.push(s.endpoint)
        else if (!r.ok) console.error('Push abgelehnt', r.status, await r.text())
        return r.status
      } catch (e) { console.error('Push fehlgeschlagen', e); return 0 }
    }))
    if (gone.length) await rpc('forget_push', { p_secret: secret, p_endpoints: gone })
    return Response.json({ status })
  } catch (e) {
    console.error(e)
    return new Response('Fehler', { status: 500 })
  }
}
Deno.serve(handler)
