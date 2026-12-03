import { useId, useState, type ChangeEvent } from 'react';
import { formatBRL } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { PIX_KEY_TYPE_LABEL, type PixKeyType } from '../../types/domain';
import { attachReceipt, fetchCheckoutInfo, reportPixPaid, type PublicOrder } from '../checkout/checkoutApi';

/** Cópia com alternativa para navegadores sem Clipboard API (ou que nunca respondem). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard) throw new Error('no clipboard');
    await Promise.race([
      navigator.clipboard.writeText(text),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
    ]);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      ta.remove();
    }
  }
}

/**
 * Pagamento por chave Pix copiável. Não há QR Code dinâmico, cobrança nem
 * confirmação automática: "Já fiz o Pix" só avisa a equipe, que confere.
 */
export function PixPaymentBox({ order, token, onChanged }: { order: PublicOrder; token: string; onChanged: () => void }) {
  const info = useAsync(fetchCheckoutInfo, []);
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (order.payment_method !== 'pix_key' || order.status === 'cancelled') return null;

  if (order.payment_status === 'confirmed') {
    return (
      <p className="notice notice-success" role="status">
        <strong>Pagamento confirmado pela equipe.</strong> Obrigado!
      </p>
    );
  }

  if (order.payment_status === 'customer_reports_paid') {
    return (
      <section className="card pix-box" aria-labelledby="pix-title">
        <h2 id="pix-title">Pagamento por Pix</h2>
        <p className="notice" role="status">
          <strong>Aguardando conferência do pagamento.</strong> Recebemos seu aviso. A equipe vai conferir o Pix e
          atualizar esta página.
        </p>
        <ReceiptUpload order={order} token={token} onChanged={onChanged} />
      </section>
    );
  }

  const onReport = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      await reportPixPaid(order.code, token);
      onChanged();
    } catch {
      setError('Não foi possível registrar o aviso. Tente novamente.');
      setSending(false);
    }
  };

  const key = info.status === 'success' ? info.data.pix_key : null;
  const keyType = info.status === 'success' ? (info.data.pix_key_type as PixKeyType | null) : null;

  return (
    <section className="card pix-box" aria-labelledby="pix-title">
      <h2 id="pix-title">Pagamento por Pix</h2>
      {order.payment_status === 'not_identified' && (
        <p className="notice notice-error" role="alert">
          A equipe ainda não identificou seu Pix. Confira o valor e a chave abaixo ou fale com a loja.
        </p>
      )}
      <p>
        Faça um Pix de <strong>{formatBRL(order.total_cents)}</strong> para a chave abaixo, no app do seu banco.
      </p>
      {info.status === 'loading' && <p role="status">Carregando chave…</p>}
      {info.status === 'error' && (
        <p className="field-error">
          Não foi possível carregar a chave Pix.{' '}
          <button type="button" className="link-button" onClick={info.reload}>
            Tentar novamente
          </button>
        </p>
      )}
      {info.status === 'success' && !key && (
        <p className="notice">A chave Pix não está disponível no momento. Fale com a loja.</p>
      )}
      {key && (
        <>
          <div className="pix-key">
            <span className="pix-key-type">{keyType ? PIX_KEY_TYPE_LABEL[keyType] : 'Chave'}</span>
            <code>{key}</code>
            {info.status === 'success' && info.data.pix_receiver_name && (
              <span className="pix-receiver">Favorecido: {info.data.pix_receiver_name}</span>
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={async () => setCopied((await copyText(key)) ? 'ok' : 'fail')}
          >
            {copied === 'ok' ? 'Chave copiada ✓' : 'Copiar chave Pix'}
          </button>
          {copied === 'fail' && <p className="form-hint">Não foi possível copiar. Selecione a chave acima e copie.</p>}
          <span className="sr-only" aria-live="polite">
            {copied === 'ok' ? 'Chave copiada' : ''}
          </span>
          <button type="button" className="btn btn-block" style={{ marginTop: 10 }} onClick={onReport} disabled={sending}>
            {sending ? 'Enviando…' : 'Já fiz o Pix'}
          </button>
          <p className="form-hint">
            Ao tocar em “Já fiz o Pix” você só avisa a equipe. O pagamento é confirmado depois da conferência.
          </p>
          <ReceiptUpload order={order} token={token} onChanged={onChanged} />
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Foto/print do comprovante do Pix: vai direto para a Tati, no pedido. */
function ReceiptUpload({ order, token, onChanged }: { order: PublicOrder; token: string; onChanged: () => void }) {
  const cameraId = useId();
  const fileId = useId();
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setState('error');
      setError('Envie uma imagem (foto ou print do comprovante).');
      return;
    }
    setState('sending');
    setError(null);
    try {
      await attachReceipt(order.code, token, file);
      setState('sent');
      onChanged();
    } catch (err) {
      const hint = (err as { hint?: string } | null)?.hint;
      setState('error');
      setError(hint || 'Não foi possível enviar o comprovante. Tente novamente.');
    }
  };

  const sent = state === 'sent' || order.has_receipt;
  return (
    <div className="receipt-upload">
      <h3 className="h-small">Comprovante do Pix</h3>
      {sent ? (
        <p className="notice notice-success" role="status">
          Comprovante enviado ✓ A Tati vai conferir junto com o extrato.
        </p>
      ) : (
        <p className="form-hint">Anexe o comprovante: tire uma foto agora ou escolha o print/arquivo de imagem.</p>
      )}
      <input id={cameraId} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPick} disabled={state === 'sending'} />
      <input id={fileId} type="file" accept="image/*" className="sr-only" onChange={onPick} disabled={state === 'sending'} />
      {state === 'sending' ? (
        <p className="form-hint" role="status">
          Enviando comprovante…
        </p>
      ) : (
        <div className="receipt-buttons">
          <label htmlFor={cameraId} className="btn btn-secondary">
            📷 Tirar foto
          </label>
          <label htmlFor={fileId} className="btn btn-secondary">
            📎 {sent ? 'Enviar outro' : 'Escolher arquivo'}
          </label>
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
