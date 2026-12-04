import { useState, type FormEvent } from 'react'
import { describeError, supabase } from '../lib/supabase.ts'

/**
 * Anmeldung per Einmal-Code aus der E-Mail.
 * Bewusst kein Link: Auf dem iPhone öffnet ein Link Safari statt der App vom Home-Bildschirm,
 * die eine eigene Anmeldung hat. Den Code tippt man direkt in der App ein.
 */
export function Login() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function sendCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim() })
    setBusy(false)
    if (error) setError(describeError(error))
    else setCodeSent(true)
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
    setBusy(false)
    if (error) setError(describeError(error))
  }

  return (
    <main className="center">
      <h1>SupermarketMate</h1>
      <p className="hint">Deine Einkaufsliste, sortiert nach dem Weg durch deinen Supermarkt.</p>

      {!codeSent ? (
        <form onSubmit={sendCode} className="stack">
          <label>
            E-Mail
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? 'Sende …' : 'Code per E-Mail schicken'}
          </button>
        </form>
      ) : (
        <form onSubmit={verifyCode} className="stack">
          <p>
            Wir haben einen Code an <strong>{email}</strong> geschickt.
          </p>
          <label>
            Code
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <button type="submit" disabled={busy}>
            {busy ? 'Prüfe …' : 'Anmelden'}
          </button>
          <button type="button" className="link" onClick={() => setCodeSent(false)}>
            Andere E-Mail-Adresse
          </button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
    </main>
  )
}
