import { createClient } from '@supabase/supabase-js'

// Publishable key is intended for browser use. Table access is restricted by RLS.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://vmftqpkwgrneuujvxfaq.supabase.co'
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_aDmV8mwpGykab2h7tTNDAw_tIrDdzA_'

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey)
  : null
