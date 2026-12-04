import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { HouseholdSetup } from './components/HouseholdSetup.tsx'
import { Login } from './components/Login.tsx'
import { ShoppingList } from './components/ShoppingList.tsx'
import { describeError, supabase } from './lib/supabase.ts'

type HouseholdState =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'ready'; id: string }
  | { status: 'error'; message: string }

function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  // Ergebnis gehört zu einem bestimmten Nutzer; für einen anderen Nutzer gilt es als „lädt“.
  const [lookup, setLookup] = useState<{ userId: string; state: HouseholdState } | null>(null)

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const household: HouseholdState = lookup && lookup.userId === userId ? lookup.state : { status: 'loading' }
  const setHousehold = (state: HouseholdState) => userId && setLookup({ userId, state })

  // Haushalt des Nutzers suchen (MVP: der zuerst beigetretene).
  useEffect(() => {
    if (!userId) return
    void supabase
      .from('household_members')
      .select('household_id')
      .eq('user_id', userId)
      .order('joined_at')
      .limit(1)
      .then(({ data, error }) => {
        const state: HouseholdState = error
          ? { status: 'error', message: describeError(error) }
          : data[0]
            ? { status: 'ready', id: data[0].household_id }
            : { status: 'none' }
        setLookup({ userId, state })
      })
  }, [userId])

  if (session === undefined) return null
  if (!session || !userId) return <Login />
  if (household.status === 'loading') return <p className="hint center">Lade …</p>
  if (household.status === 'error') return <p className="error center">{household.message}</p>
  if (household.status === 'none') return <HouseholdSetup onReady={(id) => setHousehold({ status: 'ready', id })} />
  return <ShoppingList householdId={household.id} userId={userId} />
}

export default App
