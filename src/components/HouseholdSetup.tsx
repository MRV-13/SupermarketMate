import { useState, type FormEvent } from 'react'
import { describeError, supabase } from '../lib/supabase.ts'

/** Erster Schritt nach der Anmeldung: Haushalt anlegen oder per Einladungscode beitreten. */
export function HouseholdSetup({ onReady }: { onReady: (householdId: string) => void }) {
  const [memberName, setMemberName] = useState('')
  const [householdName, setHouseholdName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(request: PromiseLike<{ data: string | null; error: { message: string } | null }>) {
    setBusy(true)
    setError(null)
    const { data, error } = await request
    setBusy(false)
    if (error || !data) setError(describeError(error))
    else onReady(data)
  }

  const name = memberName.trim() || undefined

  function create(event: FormEvent) {
    event.preventDefault()
    void run(supabase.rpc('create_household', { household_name: householdName.trim(), member_name: name }))
  }

  function join(event: FormEvent) {
    event.preventDefault()
    void run(supabase.rpc('join_household', { invite_code: inviteCode.trim().toLowerCase(), member_name: name }))
  }

  return (
    <main className="center">
      <h1>Willkommen</h1>
      <label>
        Dein Name (für die anderen im Haushalt)
        <input value={memberName} onChange={(e) => setMemberName(e.target.value)} autoComplete="given-name" />
      </label>

      <form onSubmit={create} className="stack card">
        <h2>Neuen Haushalt anlegen</h2>
        <label>
          Name des Haushalts
          <input required value={householdName} onChange={(e) => setHouseholdName(e.target.value)} placeholder="z. B. Zuhause" />
        </label>
        <button type="submit" disabled={busy}>
          Anlegen
        </button>
      </form>

      <form onSubmit={join} className="stack card">
        <h2>Einem Haushalt beitreten</h2>
        <label>
          Einladungscode
          <input
            required
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        <button type="submit" disabled={busy}>
          Beitreten
        </button>
      </form>

      {error && <p className="error">{error}</p>}
      <button className="link" onClick={() => void supabase.auth.signOut()}>
        Abmelden
      </button>
    </main>
  )
}
