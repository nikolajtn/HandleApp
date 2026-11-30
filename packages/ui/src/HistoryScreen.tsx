import type { HistoryDetailView, HistoryItemView } from '@madplan/contracts';
import { useState } from 'react';
import { formatDate, formatKr, weekLabel } from './format.ts';

export type HistoryActions = {
  loadDetail?: (planId: string) => Promise<HistoryDetailView>;
  rate?: (input: { planId: string; dishId?: string; score: number; comment?: string }) => Promise<void>;
  webViewUrl?: string;
};

function ScoreInput({ value, onChange, label }: { value: number | undefined; onChange: (n: number) => void; label: string }) {
  return (
    <div className="mp-score" role="group" aria-label={label}>
      {Array.from({ length: 11 }, (_, n) => (
        <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

function RateWeek({ detail, rate, onSaved }: { detail: HistoryDetailView; rate: NonNullable<HistoryActions['rate']>; onSaved: () => void }) {
  const [score, setScore] = useState<number | undefined>(detail.weekScore);
  const [comment, setComment] = useState('');
  const [dishScores, setDishScores] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      if (score !== undefined) await rate({ planId: detail.planId, score, ...(comment ? { comment } : {}) });
      for (const [dishId, s] of Object.entries(dishScores)) await rate({ planId: detail.planId, dishId, score: s });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <h2 className="mp-h2">Hvor godt fungerede ugen?</h2>
      <p className="mp-sub">0 er slet ikke, 10 er perfekt.</p>
      <ScoreInput value={score} onChange={setScore} label="Bedømmelse af ugen" />
      <label className="mp-sub" htmlFor="week-comment">
        Hvad skal vi gøre anderledes?
      </label>
      <textarea id="week-comment" className="mp-textarea" value={comment} onChange={(e) => setComment(e.target.value)} />

      {detail.dishes.map((d) => (
        <div key={d.id}>
          <h3 className="mp-dish-name" style={{ marginTop: 20 }}>
            {d.name}
          </h3>
          <ScoreInput value={dishScores[d.id]} onChange={(n) => setDishScores({ ...dishScores, [d.id]: n })} label={`Bedømmelse af ${d.name}`} />
        </div>
      ))}

      <div className="mp-actions">
        <button className="mp-btn mp-btn-primary" disabled={saving || (score === undefined && Object.keys(dishScores).length === 0)} onClick={save}>
          Gem bedømmelse
        </button>
      </div>
    </section>
  );
}

function Detail({ detail, actions, onBack, onSaved }: { detail: HistoryDetailView; actions: HistoryActions; onBack: () => void; onSaved: () => void }) {
  return (
    <main className="mp">
      <button className="mp-link mp-back" onClick={onBack}>
        Tilbage til historik
      </button>
      <h1 className="mp-week">{weekLabel(detail.weekStart)}</h1>
      <p className="mp-sub">
        Bestilt {detail.placedAt ? formatDate(detail.placedAt) : ''}
        {detail.orderNumber && <>, ordre {detail.orderNumber}</>}
      </p>

      <section className="mp-receipt" aria-label="Planlagt og betalt">
        <div className="mp-receipt-row">
          <span>Planlagt</span>
          <span>{formatKr(detail.plannedTotalDkk)}</span>
        </div>
        <div className="mp-receipt-row mp-receipt-total">
          <span>Betalt</span>
          <span>{detail.orderTotalDkk !== undefined ? `${formatKr(detail.orderTotalDkk)} kr.` : 'ukendt'}</span>
        </div>
        {detail.diff && (
          <div className="mp-receipt-foot">
            {detail.diff.added.length} varer tilføjet i kurven
            <br />
            {detail.diff.removed.length} planlagte varer fjernet
          </div>
        )}
      </section>

      <h2 className="mp-h2">Retter</h2>
      <ul className="mp-ingredients">
        {detail.dishes.map((d) => (
          <li key={d.id}>{d.name}</li>
        ))}
      </ul>

      {detail.ratings.filter((r) => r.comment).length > 0 && (
        <>
          <h2 className="mp-h2">Kommentarer</h2>
          {detail.ratings
            .filter((r) => r.comment)
            .map((r) => (
              <p key={r.createdAt}>
                {r.score}/10: {r.comment}
              </p>
            ))}
        </>
      )}

      {actions.rate ? (
        <RateWeek detail={detail} rate={actions.rate} onSaved={onSaved} />
      ) : (
        <p className="mp-sub">Fortæl Claude, hvordan ugen gik, så gemmer den bedømmelsen.</p>
      )}
    </main>
  );
}

export function HistoryScreen({ items, actions, onChanged }: { items: HistoryItemView[]; actions: HistoryActions; onChanged: () => void }) {
  const [detail, setDetail] = useState<HistoryDetailView | undefined>();
  const [error, setError] = useState<string | undefined>();

  if (detail) {
    return (
      <Detail
        detail={detail}
        actions={actions}
        onBack={() => setDetail(undefined)}
        onSaved={async () => {
          onChanged();
          if (actions.loadDetail) setDetail(await actions.loadDetail(detail.planId));
        }}
      />
    );
  }

  return (
    <main className="mp">
      <h1 className="mp-week">Tidligere uger</h1>
      {items.length === 0 && (
        <p className="mp-sub">Her kommer jeres bestilte uger. Når en kurv er betalt på nemlig.com, dukker den op her.</p>
      )}
      {error && <p className="mp-error">{error}</p>}
      <div style={{ borderTop: '1px solid var(--line)', marginTop: 20 }}>
        {items.map((i) => (
          <button
            key={i.planId}
            className="mp-history-row"
            onClick={async () => {
              if (!actions.loadDetail) return;
              try {
                setDetail(await actions.loadDetail(i.planId));
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <span className="mp-dish-name">{weekLabel(i.weekStart)}</span>
            <span className="mp-history-total">{formatKr(i.orderTotalDkk ?? i.plannedTotalDkk)} kr.</span>
            <span className="mp-history-dishes">
              {i.dishes.map((d) => d.name).join(', ')}
              {i.weekScore !== undefined ? `. Bedømt ${i.weekScore}/10` : '. Ikke bedømt endnu'}
            </span>
          </button>
        ))}
      </div>
    </main>
  );
}
