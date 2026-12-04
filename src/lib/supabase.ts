import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types.ts'

export const supabase = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

/** Fehlermeldungen von Supabase in verständliches Deutsch übersetzen (die häufigsten Fälle). */
export function describeError(error: { message: string } | null | undefined): string {
  const message = error?.message ?? 'Unbekannter Fehler'
  if (/rate limit/i.test(message)) return 'Zu viele Versuche. Bitte in ein paar Minuten erneut probieren.'
  if (/token has expired|invalid/i.test(message) && /otp|token/i.test(message))
    return 'Der Code ist falsch oder abgelaufen.'
  if (/invalid or expired invite/i.test(message)) return 'Der Einladungscode ist ungültig oder abgelaufen.'
  if (/failed to fetch|network/i.test(message)) return 'Keine Verbindung zum Server.'
  return message
}
