import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente Supabase do navegador. Usa SOMENTE a URL e a chave pública
 * (anon/publishable), protegidas por RLS. A service_role key nunca entra aqui.
 *
 * Enquanto as variáveis não estiverem configuradas, `supabase` é null e as
 * telas mostram um aviso em vez de dados inventados.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, anonKey!, { auth: { persistSession: true } })
  : null;
