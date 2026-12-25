import { client } from '@/lib/api';
import { ContactInfo, DraftState, Layout, ResumeConfig, ResumeDoc } from './types';

export function errorDetail(error: unknown, fallback: string): string {
  const e = error as { data?: { detail?: string }; response?: { data?: { detail?: string } }; message?: string };
  const detail = e?.data?.detail ?? e?.response?.data?.detail ?? e?.message;
  if (typeof detail === 'string' && detail.trim()) return detail;
  return fallback;
}

export async function fetchConfig(): Promise<ResumeConfig> {
  try {
    const response = await client.apiCall.invoke({ url: '/api/v1/resume/config', method: 'GET' });
    return response.data as ResumeConfig;
  } catch {
    return {
      export_mode: 'unavailable',
      remaining: null,
      price_cents: 500,
      currency: 'usd',
      price_display: '$5 USD',
      draft_ttl_hours: 24,
      max_notes_chars: 6000,
    };
  }
}

export async function buildResume(notes: string, selectedLayout: Layout | null): Promise<DraftState> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/build',
    method: 'POST',
    data: { notes, selected_layout: selectedLayout },
    options: { timeout: 180_000 },
  });
  return response.data as DraftState;
}

export async function answerQuestions(
  draftId: number,
  token: string,
  answers: Array<{ question: string; answer: string }>,
): Promise<DraftState> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/answer',
    method: 'POST',
    data: { draft_id: draftId, access_token: token, answers },
    options: { timeout: 180_000 },
  });
  return response.data as DraftState;
}

export async function loadDraft(draftId: number, token: string): Promise<DraftState> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/draft',
    method: 'POST',
    data: { draft_id: draftId, access_token: token },
  });
  return response.data as DraftState;
}

export async function saveDraft(
  draftId: number,
  token: string,
  patch: { resume?: ResumeDoc; contact?: ContactInfo; selected_layout?: Layout | 'all' },
): Promise<DraftState> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/draft',
    method: 'PUT',
    data: { draft_id: draftId, access_token: token, ...patch },
  });
  return response.data as DraftState;
}

export async function deleteDraft(draftId: number, token: string): Promise<void> {
  await client.apiCall.invoke({
    url: '/api/v1/resume/draft/delete',
    method: 'POST',
    data: { draft_id: draftId, access_token: token },
  });
}

export async function createCheckout(
  draftId: number,
  token: string,
): Promise<{ session_id?: string; url?: string; already_paid: boolean }> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/checkout',
    method: 'POST',
    data: { draft_id: draftId, access_token: token },
    options: { timeout: 60_000 },
  });
  return response.data;
}

export async function verifyPayment(
  draftId: number,
  token: string,
  sessionId: string,
): Promise<{ status: string; entitlement: boolean; payment_status: string }> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/verify',
    method: 'POST',
    data: { draft_id: draftId, access_token: token, session_id: sessionId },
    options: { timeout: 60_000 },
  });
  return response.data;
}

export async function ensureDemoBrowser() {
  const initialize = async () => {
    await client.apiCall.invoke({url: '/api/v1/resume/demo-session', method: 'POST', data: {}});
  };
  // Serialize first-use cookie issuance across new tabs on the same origin.
  if (navigator.locks) await navigator.locks.request('draftline:demo-init', initialize);
  else await initialize();
}

export async function exportPdf(
  draftId: number,
  token: string,
  layout: Layout,
  exportId?: string,
): Promise<Blob> {
  const response = await client.apiCall.invoke({
    url: '/api/v1/resume/export',
    method: 'POST',
    data: { draft_id: draftId, access_token: token, layout, export_id: exportId },
    options: { timeout: 60_000, responseType: 'blob' },
  });
  const data = response.data;
  const file = data instanceof Blob ? data : new Blob([data], { type: 'application/pdf' });
  if (await file.slice(0, 5).text() !== '%PDF-') throw new Error('No valid PDF was received. Please retry.');
  return file;
}

export function extractBlobErrorDetail(data: unknown, fallback: string): string {
  if (data instanceof Blob) {
    // Blob errors from FastAPI are JSON, but reading is async; caller handles text.
    return fallback;
  }
  return errorDetail(data, fallback);
}
