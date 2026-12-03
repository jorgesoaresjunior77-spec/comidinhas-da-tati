import { useState } from 'react';
import { dayState, monthGrid, monthLabel, WEEKDAY_SHORT, DAY_STATE_LABEL, type EventDate } from './eventsLogic';

const MONTHS_AHEAD = 12;

/**
 * Calendário do espaço: verde = livre, vermelho = reservado; dias em que o
 * espaço não abre (e os que já passaram) ficam apagados. Tocar num dia chama onSelect.
 */
export function EventCalendar({
  today,
  openWeekdays,
  dates,
  selected,
  onSelect,
  allowClosed = false,
}: {
  today: string;
  openWeekdays: readonly number[];
  dates: ReadonlyMap<string, EventDate>;
  selected: string | null;
  onSelect: (iso: string) => void;
  /** No painel, dias fechados também podem ser tocados (para abrir como exceção). */
  allowClosed?: boolean;
}) {
  const [y0, m0] = today.split('-').map(Number) as [number, number];
  const [offset, setOffset] = useState(0);
  const year = y0 + Math.floor((m0 - 1 + offset) / 12);
  const month = (m0 - 1 + offset) % 12;

  return (
    <div className="event-cal">
      <div className="event-cal-head">
        <button type="button" className="event-cal-nav" onClick={() => setOffset((o) => o - 1)} disabled={offset === 0} aria-label="Mês anterior">
          ‹
        </button>
        <strong aria-live="polite">{monthLabel(year, month)}</strong>
        <button
          type="button"
          className="event-cal-nav"
          onClick={() => setOffset((o) => o + 1)}
          disabled={offset >= MONTHS_AHEAD}
          aria-label="Próximo mês"
        >
          ›
        </button>
      </div>
      <div className="event-cal-grid" role="grid">
        {WEEKDAY_SHORT.map((w) => (
          <span key={w} className="event-cal-wd" aria-hidden="true">
            {w}
          </span>
        ))}
        {monthGrid(year, month).map((iso, i) => {
          if (!iso) return <span key={`e${i}`} />;
          const state = dayState(iso, today, openWeekdays, dates);
          const clickable = state === 'free' || state === 'reserved' || (allowClosed && state === 'closed');
          const day = Number(iso.slice(8));
          return (
            <button
              key={iso}
              type="button"
              className={`event-cal-day is-${state}${selected === iso ? ' is-selected' : ''}${iso === today ? ' is-today' : ''}`}
              disabled={!clickable}
              aria-pressed={selected === iso}
              aria-label={`${day}: ${DAY_STATE_LABEL[state]}`}
              onClick={() => onSelect(iso)}
            >
              {day}
            </button>
          );
        })}
      </div>
      <ul className="event-cal-legend">
        <li>
          <span className="dot is-free" /> Livre
        </li>
        <li>
          <span className="dot is-reserved" /> Reservado
        </li>
        <li>
          <span className="dot is-closed" /> Fechado
        </li>
      </ul>
    </div>
  );
}
