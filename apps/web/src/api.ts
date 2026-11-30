// Web view API client. The member's token arrives once in a private link
// (https://plan.vektor.social/?t=...) and is kept in this browser.

import type { ApprovalCandidateView, HistoryDetailView, HistoryItemView, PlanView } from '@madplan/contracts';

const KEY = 'madplan.token';
let sessionToken: string | undefined;

export function token(): string | undefined {
  const fromUrl = new URLSearchParams(location.search).get('t');
  if (fromUrl) {
    try {
      localStorage.setItem(KEY, fromUrl);
    } catch {
      /* private mode: keep it for this page only */
    }
    history.replaceState(null, '', location.pathname);
    sessionToken = fromUrl;
    return fromUrl;
  }
  try {
    return sessionToken ?? localStorage.getItem(KEY) ?? undefined;
  } catch {
    return sessionToken;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token() ?? ''}` },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { message?: string }).message ?? `Request failed (${res.status})`);
  return data as T;
}

export const api = {
  latestPlan: () => call<PlanView | null>('GET', '/plans/latest'),
  approvePlan: (id: string) => call<PlanView>('POST', `/plans/${id}/approve`),
  fillCart: (id: string) => call<PlanView>('POST', `/plans/${id}/fill-cart`),
  approveProducts: (productNumbers: string[], source: 'manual' | 'order-history' = 'manual') =>
    call<{ approved: number }>('POST', '/products/approve', { productNumbers, source }),
  approvalCandidates: () => call<ApprovalCandidateView[]>('GET', '/approval-candidates'),
  syncOrders: () => call<{ planId: string; orderNumber: string }[]>('POST', '/orders/sync'),
  history: () => call<HistoryItemView[]>('GET', '/history'),
  historyDetail: (planId: string) => call<HistoryDetailView>('GET', `/history/${planId}`),
  rate: (input: { planId: string; dishId?: string; score: number; comment?: string }) => call<void>('POST', '/ratings', input),
};
