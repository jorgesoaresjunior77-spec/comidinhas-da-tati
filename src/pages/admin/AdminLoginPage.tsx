import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { EmptyState } from '../../components/EmptyState';
import { useAuth } from '../../features/auth/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';

/** Login administrativo via Supabase Auth (e-mail e senha). */
export function AdminLoginPage() {
  const { loading, session, isAdmin, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!isSupabaseConfigured) {
    return (
      <EmptyState icon="🔐" title="Painel da equipe" level={1}>
        <p>Configure o Supabase para habilitar o login de administradores.</p>
      </EmptyState>
    );
  }

  const from = (location.state as { from?: string } | null)?.from ?? '/admin';
  if (!loading && session && isAdmin) return <Navigate to={from} replace />;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const res = await signIn(email, password);
    setSubmitting(false);
    if (res.error) setError(res.error);
  };

  return (
    <section className="card auth-card" aria-labelledby="login-title">
      <h1 id="login-title">Painel da equipe</h1>
      {session && !loading && !isAdmin && (
        <p className="notice" role="alert">
          Esta conta não tem permissão de administrador.
        </p>
      )}
      <form onSubmit={onSubmit} noValidate={false}>
        <label className="field">
          <span>E-mail</span>
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Senha</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-block" disabled={submitting}>
          {submitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </section>
  );
}
