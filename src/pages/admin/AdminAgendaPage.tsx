import { useState, type FormEvent } from 'react';
import { LoadError, Loading } from '../../components/LoadError';
import {
  createClosure,
  createWindow,
  deleteClosure,
  deleteWindow,
  getSettings,
  listClosures,
  listWindows,
  updateSettings,
  updateWindowCapacity,
  type StoreSettings,
} from '../../features/admin/adminApi';
import { adminErrorMessage, localISODate, validateWindow, WEEKDAYS } from '../../features/admin/adminLogic';
import { formatDayLong } from '../../features/checkout/checkoutLogic';
import { useAsync } from '../../lib/useAsync';

const load = () => Promise.all([listWindows(), listClosures(), getSettings()]);
const SLOT_OPTIONS = [15, 20, 30, 45, 60, 90, 120];

export function AdminAgendaPage() {
  const res = useAsync(load, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  if (res.status === 'loading') return <Loading />;
  if (res.status === 'error') return <LoadError onRetry={res.reload} what="a agenda" />;
  const [windows, closures, settings] = res.data;

  const act = async (fn: () => Promise<void>, ok?: string) => {
    if (busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      if (ok) setMsg({ kind: 'ok', text: ok });
      res.reload();
    } catch (err) {
      setMsg({ kind: 'error', text: adminErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1>Agenda de retirada</h1>
      {msg && (
        <p className={`notice ${msg.kind === 'ok' ? 'notice-success' : 'notice-error'}`} role="status">
          {msg.text}
        </p>
      )}
      <SlotSettings settings={settings} busy={busy} onSave={(s) => act(() => updateSettings(s), 'Regras salvas.')} />

      <section className="card admin-section" aria-labelledby="janelas">
        <h2 id="janelas">Horários de retirada por dia da semana</h2>
        <p className="form-hint">
          Cada faixa é dividida em horários de {settings.slot_minutes} min. A capacidade é o número máximo de pedidos por
          horário.
        </p>
        {windows.length === 0 && <p className="notice">Nenhum horário cadastrado: os clientes ainda não conseguem agendar.</p>}
        <ul className="admin-list">
          {WEEKDAYS.map((day, wd) => {
            const list = windows.filter((w) => w.weekday === wd);
            if (list.length === 0) return null;
            return list.map((w) => (
              <li key={w.id}>
                <div className="admin-list-main">
                  <strong>{day}</strong>
                  <small>
                    {w.start_time.slice(0, 5)} às {w.end_time.slice(0, 5)} · até {w.capacity_per_slot} pedido(s) por horário
                  </small>
                </div>
                <div className="admin-list-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const v = Number(window.prompt('Pedidos por horário (1 a 100)', String(w.capacity_per_slot)));
                      if (Number.isInteger(v) && v >= 1 && v <= 100 && v !== w.capacity_per_slot)
                        void act(() => updateWindowCapacity(w.id, v));
                    }}
                  >
                    Capacidade
                  </button>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm(`Remover ${day} ${w.start_time.slice(0, 5)}–${w.end_time.slice(0, 5)}? Pedidos já feitos continuam valendo.`))
                        void act(() => deleteWindow(w.id));
                    }}
                  >
                    Remover
                  </button>
                </div>
              </li>
            ));
          })}
        </ul>
        <WindowForm
          busy={busy}
          onAdd={(list) => act(async () => void (await Promise.all(list.map(createWindow))), 'Horário adicionado.')}
        />
      </section>

      <section className="card admin-section" aria-labelledby="fechados">
        <h2 id="fechados">Dias sem retirada</h2>
        <p className="form-hint">Feriados e folgas. Nesses dias nenhum horário aparece para o cliente.</p>
        <ul className="admin-list">
          {closures.map((c) => (
            <li key={c.closed_date}>
              <div className="admin-list-main">
                <strong>{formatDayLong(c.closed_date)}</strong>
                {c.reason && <small>{c.reason}</small>}
              </div>
              <div className="admin-list-actions">
                <button type="button" className="danger" disabled={busy} onClick={() => void act(() => deleteClosure(c.closed_date))}>
                  Reabrir
                </button>
              </div>
            </li>
          ))}
        </ul>
        <ClosureForm busy={busy} onAdd={(date, reason) => act(() => createClosure({ closed_date: date, reason }), 'Dia fechado.')} />
      </section>
    </>
  );
}

function SlotSettings({
  settings,
  busy,
  onSave,
}: {
  settings: StoreSettings;
  busy: boolean;
  onSave: (s: Partial<StoreSettings>) => void;
}) {
  const [slot, setSlot] = useState(settings.slot_minutes);
  const [lead, setLead] = useState(String(settings.min_lead_minutes));
  const [days, setDays] = useState(String(settings.max_days_ahead));
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const l = Number(lead);
    const d = Number(days);
    if (!Number.isInteger(l) || l < 0 || l > 10080) return setError('Antecedência: de 0 a 10080 minutos.');
    if (!Number.isInteger(d) || d < 1 || d > 90) return setError('Agendamento: de 1 a 90 dias.');
    setError(null);
    onSave({ slot_minutes: slot, min_lead_minutes: l, max_days_ahead: d });
  };

  return (
    <form className="card admin-section" onSubmit={onSubmit} aria-labelledby="regras">
      <h2 id="regras">Regras</h2>
      <div className="field-row">
        <label className="field">
          <span>Duração de cada horário</span>
          <select value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
            {SLOT_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Antecedência mínima (min)</span>
          <input type="number" min={0} step={15} value={lead} onChange={(e) => setLead(e.target.value)} />
        </label>
        <label className="field">
          <span>Agendar até (dias à frente)</span>
          <input type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
      </div>
      {slot !== settings.slot_minutes && (
        <p className="form-hint">
          Mudar a duração altera a grade de horários. Pedidos já feitos continuam com o horário escolhido.
        </p>
      )}
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-small" disabled={busy}>
        Salvar regras
      </button>
    </form>
  );
}

function WindowForm({
  busy,
  onAdd,
}: {
  busy: boolean;
  onAdd: (list: { weekday: number; start_time: string; end_time: string; capacity_per_slot: number }[]) => void;
}) {
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [cap, setCap] = useState('1');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const capacity = Number(cap);
    const err = days.length === 0 ? 'Escolha ao menos um dia.' : validateWindow(start, end, capacity);
    setError(err);
    if (err) return;
    onAdd(days.map((weekday) => ({ weekday, start_time: start, end_time: end, capacity_per_slot: capacity })));
    setDays([]);
  };

  return (
    <form className="sub-form" onSubmit={onSubmit}>
      <h3 className="h-small">Adicionar faixa de horário</h3>
      <fieldset className="plain-fieldset">
        <legend className="field-label">Dias</legend>
        <div className="chips wrap">
          {WEEKDAYS.map((d, i) => (
            <button
              key={d}
              type="button"
              className="chip"
              aria-pressed={days.includes(i)}
              onClick={() => setDays((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]))}
            >
              {d.slice(0, 3)}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="field-row">
        <label className="field">
          <span>Início</span>
          <input type="time" step={900} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span>Fim</span>
          <input type="time" step={900} value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
        <label className="field">
          <span>Pedidos por horário</span>
          <input type="number" min={1} max={100} value={cap} onChange={(e) => setCap(e.target.value)} />
        </label>
      </div>
      {error && <p className="field-error">{error}</p>}
      <button type="submit" className="btn btn-small" disabled={busy}>
        Adicionar
      </button>
    </form>
  );
}

function ClosureForm({ busy, onAdd }: { busy: boolean; onAdd: (date: string, reason: string | null) => void }) {
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  return (
    <form
      className="sub-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!date) return;
        onAdd(date, reason.trim() || null);
        setDate('');
        setReason('');
      }}
    >
      <div className="field-row">
        <label className="field">
          <span>Data</span>
          <input type="date" min={localISODate()} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Motivo (opcional)</span>
          <input maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
      </div>
      <button type="submit" className="btn btn-small" disabled={busy || !date}>
        Fechar este dia
      </button>
    </form>
  );
}
