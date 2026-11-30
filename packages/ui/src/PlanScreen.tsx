import type { DishView, LineView, PlanView } from '@madplan/contracts';
import { useState } from 'react';
import { DishIcon } from './DishIcon.tsx';
import { DishDetail } from './DishDetail.tsx';
import { formatDate, formatKr, statusLabel, weekLabel } from './format.ts';

export type PlanActions = {
  /** Present only where human actions are allowed (web view, or MCP with app-only tools). */
  approveProducts?: (productNumbers: string[]) => Promise<void>;
  approvePlan?: (planId: string) => Promise<void>;
  fillCart?: (planId: string) => Promise<void>;
  /** Where to send people when the action isn't available here. */
  webViewUrl?: string;
};

function Receipt({ plan }: { plan: PlanView }) {
  const s = plan.summary;
  return (
    <section className="mp-receipt" aria-label="Pris for ugen">
      <div className="mp-receipt-row">
        <span>Aftensmad</span>
        <span>{formatKr(s.perLayerDkk.dinners)}</span>
      </div>
      <div className="mp-receipt-row">
        <span>Basisvarer</span>
        <span>{formatKr(s.perLayerDkk.staples)}</span>
      </div>
      <div className="mp-receipt-row">
        <span>Ekstra</span>
        <span>{formatKr(s.perLayerDkk.extras)}</span>
      </div>
      <div className="mp-receipt-row mp-receipt-total">
        <span>I alt</span>
        <span>{formatKr(s.totalDkk)} kr.</span>
      </div>
      <div className="mp-receipt-foot">
        {s.products} varer fra {s.store === 'nemlig' ? 'Nemlig' : s.store}
        <br />
        {Math.round(s.organicShare * 100)} % økologisk
      </div>
    </section>
  );
}

function WaitingBanner({ lines, actions, onDone }: { lines: LineView[]; actions: PlanActions; onDone: () => void }) {
  const waiting = lines.filter((l) => l.gluten === 'waiting');
  const blocked = lines.filter((l) => l.gluten === 'blocked-by-label');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  if (waiting.length === 0 && blocked.length === 0) return null;

  const toggle = (n: string) => {
    const next = new Set(picked);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    setPicked(next);
  };

  return (
    <section className="mp-banner" role="status">
      <div>
        {blocked.length > 0 && (
          <p>
            <strong>{blocked.length} varer er mærket med gluten</strong> og kan ikke komme i kurven. Bed Claude om et alternativ.
          </p>
        )}
        {waiting.length > 0 && (
          <>
            <p>
              <strong>{waiting.length} varer venter på jeres godkendelse.</strong> Tjek varedeklarationen, før I godkender
              dem som glutenfri.
            </p>
            {actions.approveProducts ? (
              <>
                <ul className="mp-approvals" style={{ listStyle: 'none', padding: 0 }}>
                  {waiting.map((l) => (
                    <li key={l.productNumber}>
                      <input
                        type="checkbox"
                        id={`ap-${l.productNumber}`}
                        checked={picked.has(l.productNumber)}
                        onChange={() => toggle(l.productNumber)}
                      />
                      <label htmlFor={`ap-${l.productNumber}`}>{l.name}</label>
                    </li>
                  ))}
                </ul>
                <button
                  className="mp-btn"
                  disabled={picked.size === 0 || busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await actions.approveProducts?.([...picked]);
                      setPicked(new Set());
                      onDone();
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Godkend {picked.size || ''} som glutenfri
                </button>
              </>
            ) : (
              actions.webViewUrl && (
                <a className="mp-link" href={actions.webViewUrl} target="_blank" rel="noreferrer">
                  Godkend varerne i webvisningen
                </a>
              )
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function PlanScreen({ plan, actions, onChanged }: { plan: PlanView; actions: PlanActions; onChanged: () => void }) {
  const [openDish, setOpenDish] = useState<DishView | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  if (openDish) {
    return <DishDetail dish={openDish} onBack={() => setOpenDish(undefined)} />;
  }

  const act = async (fn: (() => Promise<void>) | undefined) => {
    if (!fn) return;
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const s = plan.summary;
  const glutenOk = s.gluten.waiting === 0;

  return (
    <main className="mp">
      <h1 className="mp-week">{weekLabel(plan.weekStart)}</h1>
      <p className="mp-sub">
        {s.dishes} retter, mad til {s.daysCovered} dage. Handles {formatDate(plan.weekStart)}.
      </p>
      <span className="mp-status">{statusLabel[plan.status] ?? plan.status}</span>

      <Receipt plan={plan} />
      <WaitingBanner lines={plan.lines} actions={actions} onDone={onChanged} />

      <h2 className="mp-h2">Retter</h2>
      <ul className="mp-dishes">
        {plan.dishes.map((d) => (
          <li key={d.id}>
            <button className="mp-dish" onClick={() => setOpenDish(d)}>
              <DishIcon icon={d.icon} />
              <span>
                <span className="mp-dish-name">{d.name}</span>
                <br />
                <span className="mp-dish-meta">
                  {d.servings} portioner, {d.minutes} min
                </span>
              </span>
              <span className="mp-dish-meta" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>

      {error && <p className="mp-error">{error}</p>}

      <div className="mp-actions">
        {plan.status === 'draft' && actions.approvePlan && (
          <button className="mp-btn mp-btn-primary" disabled={!glutenOk || busy} onClick={() => act(() => actions.approvePlan!(plan.id))}>
            Godkend planen
          </button>
        )}
        {plan.status === 'approved' && actions.fillCart && (
          <button className="mp-btn mp-btn-primary" disabled={busy} onClick={() => act(() => actions.fillCart!(plan.id))}>
            Fyld kurven hos Nemlig
          </button>
        )}
        {plan.status === 'in_cart' && (
          <p className="mp-sub">Kurven er fyldt. Tjek den på nemlig.com, vælg leveringstid og betal.</p>
        )}
        {!actions.approvePlan && plan.status === 'draft' && actions.webViewUrl && (
          <a className="mp-link" href={actions.webViewUrl} target="_blank" rel="noreferrer">
            Godkend planen i webvisningen
          </a>
        )}
      </div>
      {plan.status === 'draft' && !glutenOk && (
        <p className="mp-sub">Planen kan godkendes, når alle varer er godkendt som glutenfri.</p>
      )}
    </main>
  );
}
