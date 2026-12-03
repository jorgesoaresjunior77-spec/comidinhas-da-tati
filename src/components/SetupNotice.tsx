import { isSupabaseConfigured } from '../lib/supabase';

/** Aviso exibido enquanto o Supabase não está configurado (ambiente de desenvolvimento). */
export function SetupNotice() {
  if (isSupabaseConfigured) return null;
  return (
    <p className="notice" role="status">
      <strong>Configuração pendente:</strong> o banco de dados ainda não está conectado, então o cardápio
      aparece vazio. Veja “Configurar o Supabase” no README.
    </p>
  );
}
