import { useState, type FormEvent } from 'react';
import { LoadError, Loading } from '../../components/LoadError';
import { getSettings, updateSettings, type StoreSettings } from '../../features/admin/adminApi';
import { adminErrorMessage, normalizePixKey } from '../../features/admin/adminLogic';
import { useAsync } from '../../lib/useAsync';
import { PIX_KEY_TYPES, PIX_KEY_TYPE_LABEL, type PixKeyType } from '../../types/domain';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

export function AdminPixPage() {
  const res = useAsync(getSettings, []);
  // Fica aqui (e não no formulário) para a mensagem continuar visível depois que o formulário recarrega.
  const [msg, setMsg] = useState<Msg>(null);
  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="as configurações" />;
  return <PixForm key={res.data.pix_key ?? 'vazio'} settings={res.data} onSaved={res.reload} msg={msg} setMsg={setMsg} />;
}

function PixForm({
  settings,
  onSaved,
  msg,
  setMsg,
}: {
  settings: StoreSettings;
  onSaved: () => void;
  msg: Msg;
  setMsg: (m: Msg) => void;
}) {
  const [type, setType] = useState<PixKeyType>(settings.pix_key_type ?? 'random');
  const [key, setKey] = useState(settings.pix_key ?? '');
  const [receiver, setReceiver] = useState(settings.pix_receiver_name ?? '');
  const [busy, setBusy] = useState(false);

  const save = async (patch: Partial<StoreSettings>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await updateSettings(patch);
      setMsg({ kind: 'ok', text: ok });
      onSaved();
    } catch (err) {
      setMsg({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const n = normalizePixKey(type, key);
    if ('error' in n) return setMsg({ kind: 'error', text: n.error });
    void save(
      { pix_key_type: type, pix_key: n.value, pix_receiver_name: receiver.trim() || null },
      'Chave Pix salva. Os clientes já podem escolher Pix.',
    );
  };

  return (
    <>
      <h1>Pix</h1>
      <div className="notice">
        O cliente vê a chave abaixo para copiar e pagar no app do banco. <strong>Não há confirmação automática</strong>: a
        equipe confere o extrato e confirma cada pagamento no pedido.
      </div>
      <form className="card admin-section" onSubmit={onSubmit} noValidate>
        <h2>Chave Pix da loja</h2>
        <label className="field">
          <span>Tipo de chave</span>
          <select value={type} onChange={(e) => setType(e.target.value as PixKeyType)}>
            {PIX_KEY_TYPES.map((t) => (
              <option key={t} value={t}>
                {PIX_KEY_TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Chave</span>
          <input value={key} maxLength={140} autoComplete="off" onChange={(e) => setKey(e.target.value)} />
        </label>
        <label className="field">
          <span>Nome do favorecido (como aparece no banco)</span>
          <input value={receiver} maxLength={100} onChange={(e) => setReceiver(e.target.value)} />
        </label>
        {msg && (
          <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
            {msg.text}
          </p>
        )}
        <button type="submit" className="btn" disabled={busy || !key.trim()}>
          Salvar chave
        </button>
        {settings.pix_key && (
          <button
            type="button"
            className="btn btn-small btn-danger-outline"
            style={{ marginLeft: 8 }}
            disabled={busy}
            onClick={() => {
              if (window.confirm('Remover a chave Pix? Novos pedidos só poderão pagar na retirada.'))
                void save({ pix_key_type: null, pix_key: null, pix_receiver_name: null }, 'Chave removida.');
            }}
          >
            Remover chave
          </button>
        )}
        <p className="form-hint">
          Pedidos com Pix já feitos mostram a chave atual. Se trocar a chave, confira os Pix pendentes.
        </p>
      </form>
    </>
  );
}
