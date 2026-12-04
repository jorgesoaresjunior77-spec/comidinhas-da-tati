import { describe, expect, it } from 'vitest';
import { addressLine, EMPTY_PROFILE, firstName, formatCep, formatMobile, validateProfile, type CustomerProfile } from './customerProfile';

const ok: CustomerProfile = {
  ...EMPTY_PROFILE,
  name: 'Ana  Paula Souza',
  phone: '(51) 9 99798142',
  cep: '95900-000',
  street: 'Rua das Flores',
  number: '120',
  district: 'Centro',
  city: 'Lajeado',
  uf: 'rs',
};

describe('cadastro do cliente', () => {
  it('formata o celular como (51) 9 99798142', () => {
    expect(formatMobile('51999798142')).toBe('(51) 9 99798142');
    expect(formatMobile('519')).toBe('(51) 9');
    expect(formatMobile('5')).toBe('(5');
    expect(formatMobile('')).toBe('');
  });

  it('formata o CEP', () => {
    expect(formatCep('95900000')).toBe('95900-000');
    expect(formatCep('959')).toBe('959');
  });

  it('aceita um cadastro completo', () => {
    expect(validateProfile(ok)).toEqual({});
  });

  it('pede nome completo, celular com 9, CEP e endereço', () => {
    const e = validateProfile({ ...EMPTY_PROFILE, name: 'Ana', phone: '(51) 3333-4444', cep: '123' });
    expect(Object.keys(e).sort()).toEqual(['cep', 'city', 'district', 'name', 'number', 'phone', 'street', 'uf'].sort());
  });

  it('monta o endereço numa linha e o primeiro nome', () => {
    expect(addressLine({ ...ok, complement: 'apto 2' })).toBe('Rua das Flores, 120, apto 2 — Centro, Lajeado/RS — CEP 95900-000');
    expect(firstName(ok)).toBe('Ana');
  });
});
