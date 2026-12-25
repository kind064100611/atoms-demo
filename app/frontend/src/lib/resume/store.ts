const DRAFT_KEY = 'draftline:active-draft';
const SAMPLE_KEY = 'draftline:selected-sample';

interface StoredDraft {
  draftId: number;
  token: string;
}

const DEMO_KEY = 'draftline:demo-draft';
export function demoDraftId() {
  try { return Number(JSON.parse(localStorage.getItem(DEMO_KEY) || '{}').draftId) || null; } catch { return null; }
}
export function saveActiveDraft(draftId: number, token: string) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify({ draftId, token } satisfies StoredDraft));
  } catch {
    /* storage unavailable */
  }
}

export function readActiveDraft(draftId: number, demo = false): string | null {
  try {
    const raw = localStorage.getItem(demo ? DEMO_KEY : DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (parsed.draftId !== draftId || typeof parsed.token !== 'string') return null;
    return parsed.token;
  } catch {
    return null;
  }
}

export function clearActiveDraft(demo = false) {
  try {
    localStorage.removeItem(demo ? DEMO_KEY : DRAFT_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function readSelectedSampleId(): string | null {
  try {
    const value = localStorage.getItem(SAMPLE_KEY);
    if (value) return value;
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function saveSelectedSampleId(sampleId: string | null) {
  try {
    if (sampleId) localStorage.setItem(SAMPLE_KEY, sampleId);
    else localStorage.removeItem(SAMPLE_KEY);
  } catch {
    /* storage unavailable */
  }
}
