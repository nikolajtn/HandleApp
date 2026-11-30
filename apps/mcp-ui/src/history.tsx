import '@madplan/ui/styles.css';
import type { HistoryDetailView, HistoryItemView } from '@madplan/contracts';
import { HistoryScreen, type HistoryActions } from '@madplan/ui';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { callTool, connect, onToolResult } from './bridge.ts';

const WEB_VIEW_URL = import.meta.env.VITE_WEB_BASE_URL ?? 'https://plan.vektor.social';
const HUMAN_ACTIONS_IN_APP = import.meta.env.VITE_APP_ONLY_TOOLS === 'true';

function HistoryApp() {
  const [items, setItems] = useState<HistoryItemView[] | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    onToolResult<{ items: HistoryItemView[] }>((d) => setItems(d.items));
    connect().catch((e) => setError((e as Error).message));
  }, []);

  const actions: HistoryActions = {
    // Rating through the model-visible `rate` tool is fine: it records what the person tapped.
    rate: async (input) => void (await callTool('rate', input)),
    ...(HUMAN_ACTIONS_IN_APP
      ? { loadDetail: (planId: string) => callTool<HistoryDetailView>('get_history_detail', { planId }) }
      : { webViewUrl: WEB_VIEW_URL }),
  };

  if (error) return <p className="mp-error mp">{error}</p>;
  if (!items) return <p className="mp-sub mp">Henter historik…</p>;
  return (
    <HistoryScreen
      items={items}
      actions={actions}
      onChanged={async () => setItems((await callTool<{ items: HistoryItemView[] }>('show_history', {})).items)}
    />
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <HistoryApp />
  </StrictMode>,
);
