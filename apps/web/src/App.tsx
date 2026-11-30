import type { ApprovalCandidateView, HistoryItemView, PlanView } from '@madplan/contracts';
import { HistoryScreen, PlanScreen } from '@madplan/ui';
import { useCallback, useEffect, useState } from 'react';
import { api, token } from './api.ts';

type Tab = 'plan' | 'history' | 'approvals';

function Approvals() {
  const [candidates, setCandidates] = useState<ApprovalCandidateView[] | undefined>();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | undefined>();

  const load = useCallback(async () => {
    const list = await api.approvalCandidates();
    setCandidates(list);
    setPicked(new Set());
  }, []);

  useEffect(() => {
    load().catch((e) => setMessage((e as Error).message));
  }, [load]);

  if (!candidates) return <main className="mp"><p className="mp-sub">Henter jeres tidligere køb…</p></main>;

  return (
    <main className="mp">
      <h1 className="mp-week">Glutenfri varer</h1>
      <p className="mp-sub">
        Varer fra jeres tidligere ordrer, som ikke er godkendt endnu. Sæt kun flueben ved varer, I ved er glutenfri.
        Planen bruger kun godkendte varer.
      </p>
      {candidates.length === 0 && <p>Alle varer fra jeres seneste ordrer er gennemgået.</p>}
      <ul className="mp-approvals" style={{ listStyle: 'none', padding: 0, marginTop: 20 }}>
        {candidates.map((c) => (
          <li key={c.productNumber}>
            <input
              type="checkbox"
              id={`c-${c.productNumber}`}
              checked={picked.has(c.productNumber)}
              onChange={() => {
                const next = new Set(picked);
                if (next.has(c.productNumber)) next.delete(c.productNumber);
                else next.add(c.productNumber);
                setPicked(next);
              }}
            />
            <label htmlFor={`c-${c.productNumber}`}>
              {c.name} <span className="mp-dish-meta">købt {c.timesBought} gange</span>
            </label>
          </li>
        ))}
      </ul>
      {message && <p className="mp-sub">{message}</p>}
      <div className="mp-actions">
        <button
          className="mp-btn mp-btn-primary"
          disabled={picked.size === 0}
          onClick={async () => {
            const { approved } = await api.approveProducts([...picked], 'order-history');
            setMessage(`${approved} varer godkendt som glutenfri.`);
            await load();
          }}
        >
          Godkend {picked.size || ''} som glutenfri
        </button>
      </div>
    </main>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('plan');
  const [plan, setPlan] = useState<PlanView | null | undefined>();
  const [history, setHistory] = useState<HistoryItemView[]>([]);
  const [error, setError] = useState<string | undefined>();

  const refresh = useCallback(async () => {
    try {
      await api.syncOrders().catch(() => undefined); // best effort: links new orders to plans
      const [p, h] = await Promise.all([api.latestPlan(), api.history()]);
      setPlan(p);
      setHistory(h);
      setError(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!token()) {
    return (
      <main className="mp">
        <h1 className="mp-week">Madplan</h1>
        <p>Åbn det personlige link, du har fået, for at logge ind.</p>
      </main>
    );
  }

  return (
    <>
      <nav className="mp" style={{ paddingBottom: 0, display: 'flex', gap: 18 }} aria-label="Sider">
        {(
          [
            ['plan', 'Ugens plan'],
            ['history', 'Historik'],
            ['approvals', 'Glutenfri varer'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className="mp-link" aria-current={tab === id ? 'page' : undefined} style={{ textDecoration: tab === id ? 'underline' : 'none', color: tab === id ? 'var(--beet)' : 'var(--ink)' }} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>

      {error && (
        <main className="mp">
          <p className="mp-error">{error}</p>
        </main>
      )}

      {tab === 'plan' &&
        (plan === undefined ? (
          <main className="mp">
            <p className="mp-sub">Henter ugens plan…</p>
          </main>
        ) : plan === null ? (
          <main className="mp">
            <h1 className="mp-week">Ingen plan endnu</h1>
            <p>Bed Claude om at lave ugens plan, så dukker den op her.</p>
          </main>
        ) : (
          <PlanScreen
            plan={plan}
            onChanged={refresh}
            actions={{
              approveProducts: async (n) => void (await api.approveProducts(n)),
              approvePlan: async (id) => void (await api.approvePlan(id)),
              fillCart: async (id) => void (await api.fillCart(id)),
            }}
          />
        ))}

      {tab === 'history' && <HistoryScreen items={history} onChanged={refresh} actions={{ loadDetail: api.historyDetail, rate: api.rate }} />}

      {tab === 'approvals' && <Approvals />}
    </>
  );
}
