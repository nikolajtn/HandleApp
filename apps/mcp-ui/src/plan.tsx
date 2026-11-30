import '@madplan/ui/styles.css';
import type { PlanView } from '@madplan/contracts';
import { PlanScreen, type PlanActions } from '@madplan/ui';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { callTool, connect, onToolResult } from './bridge.ts';

// Set at build time; the web view is where human actions happen when the
// app-only tools are switched off on the server.
const WEB_VIEW_URL = import.meta.env.VITE_WEB_BASE_URL ?? 'https://plan.vektor.social';
const HUMAN_ACTIONS_IN_APP = import.meta.env.VITE_APP_ONLY_TOOLS === 'true';

function PlanApp() {
  const [plan, setPlan] = useState<PlanView | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    onToolResult<PlanView>(setPlan);
    connect().catch((e) => setError((e as Error).message));
  }, []);

  const reload = async () => {
    if (!plan) return;
    setPlan(await callTool<PlanView>('show_plan', { planId: plan.id }));
  };

  const actions: PlanActions = HUMAN_ACTIONS_IN_APP
    ? {
        approveProducts: async (productNumbers) => void (await callTool('approve_products', { productNumbers })),
        approvePlan: async (planId) => void (await callTool('approve_plan', { planId })),
        fillCart: async (planId) => void (await callTool('fill_cart', { planId })),
      }
    : { webViewUrl: WEB_VIEW_URL };

  if (error) return <p className="mp-error mp">{error}</p>;
  if (!plan) return <p className="mp-sub mp">Henter planen…</p>;
  return <PlanScreen plan={plan} actions={actions} onChanged={reload} />;
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <PlanApp />
  </StrictMode>,
);
