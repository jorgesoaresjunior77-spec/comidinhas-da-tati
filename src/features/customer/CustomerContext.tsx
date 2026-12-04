import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { clearProfile, loadProfile, saveProfile, type CustomerProfile } from './customerProfile';

interface CustomerValue {
  profile: CustomerProfile | null;
  save: (p: CustomerProfile) => void;
  forget: () => void;
}

const Ctx = createContext<CustomerValue | null>(null);

/** Dados do cliente lembrados neste aparelho (sem login). */
export function CustomerProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<CustomerProfile | null>(loadProfile);
  const save = useCallback((p: CustomerProfile) => {
    saveProfile(p);
    setProfile(loadProfile() ?? p);
  }, []);
  const forget = useCallback(() => {
    clearProfile();
    setProfile(null);
  }, []);
  const value = useMemo(() => ({ profile, save, forget }), [profile, save, forget]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCustomer(): CustomerValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCustomer fora do CustomerProvider');
  return v;
}
