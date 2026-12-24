const DRAFT_KEY = 'draftline:active-draft';
const SAMPLE_KEY = 'draftline:selected-sample';

interface StoredDraft {
  draftId: number;
  token: string;
}

export function saveActiveDraft(draftId: number, token: string) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ draftId, token } satisfies StoredDraft));
  } catch {
    /* storage unavailable */
  }
}

export function readActiveDraft(draftId: number): string | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (parsed.draftId !== draftId || typeof parsed.token !== 'string') return null;
    return parsed.token;
  } catch {
    return null;
  }
}

export function clearActiveDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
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
