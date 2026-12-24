import { Layout } from './types';

const DRAFT_KEY = 'draftline:active-draft';
const LAYOUT_KEY = 'draftline:selected-layout';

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

export function readSelectedLayout(): Layout | null {
  try {
    const value = localStorage.getItem(LAYOUT_KEY);
    if (value === 'classic' || value === 'modern' || value === 'editorial') return value;
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function saveSelectedLayout(layout: Layout | null) {
  try {
    if (layout) localStorage.setItem(LAYOUT_KEY, layout);
    else localStorage.removeItem(LAYOUT_KEY);
  } catch {
    /* storage unavailable */
  }
}
