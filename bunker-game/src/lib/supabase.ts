import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = !!SUPABASE_URL && !!SUPABASE_ANON_KEY

if (!isSupabaseConfigured) {
    console.error('Supabase не налаштовано: заповни VITE_SUPABASE_URL і VITE_SUPABASE_ANON_KEY у bunker-game/.env.local і перезапусти npm run dev')
}

const supabase = createClient(
    SUPABASE_URL || 'https://not-configured.supabase.co',
    SUPABASE_ANON_KEY || 'not-configured',
)

export default supabase
