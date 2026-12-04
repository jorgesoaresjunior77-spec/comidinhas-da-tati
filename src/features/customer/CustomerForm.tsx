import { useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { useCustomer } from './CustomerContext';
import {
  EMPTY_PROFILE,
  formatCep,
  formatMobile,
  lookupCep,
  validateProfile,
  type CustomerProfile,
  type ProfileErrors,
} from './customerProfile';

type Key = keyof CustomerProfile;

/** Formulário de cadastro: nome completo, celular, CEP e endereço. Sem senha. */
export function CustomerForm({ submitLabel, onSaved, footer }: { submitLabel: string; onSaved?: () => void; footer?: ReactNode }) {
  const { profile, save } = useCustomer();
  const [form, setForm] = useState<CustomerProfile>(() =>
    profile ? { ...profile, phone: formatMobile(profile.phone), cep: formatCep(profile.cep) } : EMPTY_PROFILE,
  );
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [cepStatus, setCepStatus] = useState<'idle' | 'loading' | 'found' | 'missing'>('idle');
  const lastCep = useRef(profile?.cep ?? '');
  const numberRef = useRef<HTMLInputElement>(null);

  const set = (k: Key, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const onCep = (value: string) => {
    const formatted = formatCep(value);
    set('cep', formatted);
    const d = formatted.replace(/\D/g, '');
    if (d.length !== 8 || d === lastCep.current) return;
    lastCep.current = d;
    setCepStatus('loading');
    void lookupCep(d).then((found) => {
      if (lastCep.current !== d) return;
      if (!found) {
        setCepStatus('missing');
        return;
      }
      setCepStatus('found');
      setForm((f) => ({
        ...f,
        street: found.street || f.street,
        district: found.district || f.district,
        city: found.city || f.city,
        uf: found.uf || f.uf,
      }));
      setErrors((e) => ({ ...e, street: undefined, district: undefined, city: undefined, uf: undefined }));
      if (found.street) numberRef.current?.focus();
    });
  };

  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const errs = validateProfile(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      window.setTimeout(() => document.querySelector<HTMLElement>('.customer-form [aria-invalid="true"]')?.focus(), 0);
      return;
    }
    save(form);
    onSaved?.();
  };

  const field = (
    k: Key,
    label: string,
    props: InputHTMLAttributes<HTMLInputElement> & { inputRef?: Ref<HTMLInputElement> } = {},
  ) => {
    const { inputRef, ...rest } = props;
    return (
      <label className="field">
        <span>{label}</span>
        <input
          ref={inputRef}
          value={form[k]}
          aria-invalid={errors[k] ? true : undefined}
          aria-describedby={errors[k] ? `err-c-${k}` : undefined}
          onChange={(e) => set(k, e.target.value)}
          {...rest}
        />
        {errors[k] && (
          <small id={`err-c-${k}`} className="field-error">
            {errors[k]}
          </small>
        )}
      </label>
    );
  };

  return (
    <form className="customer-form" onSubmit={onSubmit} noValidate>
      {field('name', 'Nome completo', { autoComplete: 'name', maxLength: 80, placeholder: 'Ex.: Ana Paula Souza' })}
      {field('phone', 'Celular / WhatsApp', {
        type: 'tel',
        inputMode: 'tel',
        autoComplete: 'tel-national',
        placeholder: '(51) 9 99999999',
        onChange: (e) => set('phone', formatMobile(e.target.value)),
      })}
      {field('cep', 'CEP', {
        inputMode: 'numeric',
        autoComplete: 'postal-code',
        placeholder: '00000-000',
        onChange: (e) => onCep(e.target.value),
      })}
      {cepStatus === 'loading' && <p className="form-hint">Buscando o endereço…</p>}
      {cepStatus === 'missing' && <p className="form-hint">Não achamos esse CEP. Preencha o endereço abaixo.</p>}
      {field('street', 'Rua', { autoComplete: 'address-line1', maxLength: 120 })}
      <div className="field-row customer-row">
        {field('number', 'Número', { inputMode: 'text', maxLength: 10, inputRef: numberRef })}
        {field('complement', 'Complemento (opcional)', { autoComplete: 'address-line2', maxLength: 60, placeholder: 'Apto, bloco…' })}
      </div>
      {field('district', 'Bairro', { maxLength: 80 })}
      <div className="field-row customer-row">
        {field('city', 'Cidade', { autoComplete: 'address-level2', maxLength: 80 })}
        {field('uf', 'UF', { autoComplete: 'address-level1', maxLength: 2, className: 'uf-input' })}
      </div>
      <button type="submit" className="btn btn-block">
        {submitLabel}
      </button>
      {footer}
    </form>
  );
}
