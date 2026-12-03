import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';

interface AuthState {
  /** true enquanto a sessão salva e o papel de admin estão sendo verificados. */
  loading: boolean;
  session: Session | null;
  /** Resultado de public.is_admin() no banco. A tela só usa isso para navegação;
   *  quem protege os dados é o RLS. */
  isAdmin: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

async function checkAdmin(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_admin');
  return !error && data === true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(Boolean(supabase));
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    const apply = async (next: Session | null) => {
      const admin = next ? await checkAdmin() : false;
      if (!active) return;
      setSession(next);
      setIsAdmin(admin);
      setLoading(false);
    };

    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      // A sessão inicial já é tratada por getSession() acima.
      if (event === 'INITIAL_SESSION') return;
      // Evita chamar o banco dentro do callback (recomendação do supabase-js).
      if (event === 'TOKEN_REFRESHED') {
        setSession(next);
        return;
      }
      setTimeout(() => void apply(next), 0);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn: AuthState['signIn'] = async (email, password) => {
    if (!supabase) return { error: 'O banco de dados ainda não está configurado.' };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      return {
        error:
          error.message === 'Invalid login credentials'
            ? 'E-mail ou senha incorretos.'
            : 'Não foi possível entrar agora. Tente novamente.',
      };
    }
    return { error: null };
  };

  const signOut = async () => {
    await supabase?.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ loading, session, isAdmin, signIn, signOut }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth precisa estar dentro de <AuthProvider>.');
  return ctx;
}
