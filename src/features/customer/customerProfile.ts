/**
 * Cadastro do cliente, sem login nem senha. Fica guardado neste aparelho e
 * preenche sozinho o pedido e a reserva da próxima vez.
 *
 * Por que só no aparelho: buscar os dados no servidor pelo telefone deixaria
 * qualquer pessoa que digitasse um número ver o nome e o endereço de outro
 * cliente. O endereço vai para a Tati junto com cada pedido.
 */

export interface CustomerProfile {
  name: string;
  /** Só números: DDD + 9 + 8 dígitos. */
  phone: string;
  /** Só números, 8 dígitos. */
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  uf: string;
}

export type ProfileErrors = Partial<Record<keyof CustomerProfile, string>>;

export const EMPTY_PROFILE: CustomerProfile = {
  name: '',
  phone: '',
  cep: '',
  street: '',
  number: '',
  complement: '',
  district: '',
  city: '',
  uf: '',
};

const STORAGE_KEY = 'cdt.customer.v1';
const digits = (s: string) => s.replace(/\D/g, '');

/** Celular no padrão "(51) 9 99798142", formatando enquanto a pessoa digita. */
export function formatMobile(input: string): string {
  const d = digits(input).slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const first = d.slice(2, 3);
  const rest = d.slice(3);
  return rest ? `(${ddd}) ${first} ${rest}` : `(${ddd}) ${first}`;
}

/** CEP no padrão "95000-000". */
export function formatCep(input: string): string {
  const d = digits(input).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

export function normalizeProfile(p: CustomerProfile): CustomerProfile {
  const t = (s: string) => s.replace(/\s+/g, ' ').trim();
  return {
    name: t(p.name),
    phone: digits(p.phone),
    cep: digits(p.cep),
    street: t(p.street),
    number: t(p.number),
    complement: t(p.complement),
    district: t(p.district),
    city: t(p.city),
    uf: t(p.uf).toUpperCase(),
  };
}

export function validateProfile(raw: CustomerProfile): ProfileErrors {
  const p = normalizeProfile(raw);
  const e: ProfileErrors = {};
  const words = p.name.split(' ').filter((w) => w.length >= 2);
  if (p.name.length > 80) e.name = 'Use no máximo 80 caracteres.';
  else if (words.length < 2) e.name = 'Informe seu nome completo (nome e sobrenome).';
  if (!/^[1-9][0-9]9[0-9]{8}$/.test(p.phone)) e.phone = 'Informe o celular com DDD, assim: (51) 9 99999999.';
  if (!/^[0-9]{8}$/.test(p.cep)) e.cep = 'Informe o CEP com 8 números.';
  if (p.street.length < 3) e.street = 'Informe a rua.';
  if (!p.number) e.number = 'Informe o número (ou "s/n").';
  if (p.district.length < 2) e.district = 'Informe o bairro.';
  if (p.city.length < 2) e.city = 'Informe a cidade.';
  if (!/^[A-Z]{2}$/.test(p.uf)) e.uf = 'UF com 2 letras.';
  if (p.complement.length > 60) e.complement = 'Use no máximo 60 caracteres.';
  return e;
}

/** Endereço numa linha, como vai para a Tati no pedido. */
export function addressLine(p: CustomerProfile): string {
  const n = normalizeProfile(p);
  const street = [n.street, n.number, n.complement].filter(Boolean).join(', ');
  return `${street} — ${n.district}, ${n.city}/${n.uf} — CEP ${formatCep(n.cep)}`;
}

export const firstName = (p: CustomerProfile) => normalizeProfile(p).name.split(' ')[0] ?? '';

export function loadProfile(): CustomerProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = { ...EMPTY_PROFILE, ...(JSON.parse(raw) as Partial<CustomerProfile>) };
    return Object.keys(validateProfile(parsed)).length === 0 ? normalizeProfile(parsed) : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: CustomerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeProfile(p)));
  } catch {
    /* armazenamento bloqueado: o cadastro vale só nesta visita */
  }
}

export function clearProfile(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nada a fazer */
  }
}

/** Busca rua, bairro e cidade pelo CEP (ViaCEP, serviço público). Null se não achar. */
export async function lookupCep(cep: string): Promise<Pick<CustomerProfile, 'street' | 'district' | 'city' | 'uf'> | null> {
  const d = digits(cep);
  if (d.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    if (!res.ok) return null;
    const j = (await res.json()) as { erro?: unknown; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
    if (j.erro) return null;
    return { street: j.logradouro ?? '', district: j.bairro ?? '', city: j.localidade ?? '', uf: j.uf ?? '' };
  } catch {
    return null;
  }
}
