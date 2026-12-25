export type Layout = 'classic' | 'modern' | 'editorial';
export type LayoutChoice = Layout | 'all';

export const LAYOUTS: Layout[] = ['classic', 'modern', 'editorial'];

export const LAYOUT_LABELS: Record<Layout, string> = {
  classic: 'Classic',
  modern: 'Modern',
  editorial: 'Editorial',
};

export interface ResumeItem {
  title: string;
  subtitle: string;
  meta: string;
  bullets: string[];
}

export interface ResumeSection {
  title: string;
  kind: 'entries' | 'skills';
  items?: ResumeItem[];
  skills?: string[];
}

export interface ResumeDoc {
  name: string;
  headline: string;
  summary: string;
  sections: ResumeSection[];
}

export interface ContactInfo {
  email: string;
  phone: string;
  location: string;
  website: string;
}

export const EMPTY_CONTACT: ContactInfo = { email: '', phone: '', location: '', website: '' };

export interface DraftState {
  draft_id: number;
  access_token?: string;
  status: 'needs_questions' | 'ready';
  notes: string;
  resume: ResumeDoc | null;
  questions: string[];
  contact: Partial<ContactInfo>;
  answers: Array<{ question: string; answer: string }>;
  selected_layout: Layout | null;
  layouts: Layout[];
  language: string;
  paid: boolean;
  expires_at: string | null;
}

export interface ResumeConfig {
  export_mode: 'free_demo' | 'paid' | 'unavailable';
  remaining: number | null;
  price_cents: number;
  currency: string;
  price_display: string;
  draft_ttl_hours: number;
  max_notes_chars: number;
}

export interface SampleExperience {
  org: string;
  role: string;
  meta: string;
  text: string;
}

export interface SampleEducation {
  institution: string;
  detail: string;
}

export interface SampleMilestone {
  date: string;
  title: string;
  text: string;
}

export interface SampleResume {
  name: string;
  headline: string;
  summary: string;
  experience: SampleExperience[];
  education: SampleEducation[];
  achievements: SampleMilestone[];
}

export interface SamplePortrait {
  src: string;
  credit: string;
  sourceLabel: string;
  sourceUrl: string;
  license: string;
  licenseUrl: string;
  cropNote: string;
}

export interface SampleCardData {
  id: string;
  persons: string;
  layout: Layout;
  resume: SampleResume;
  sources: Array<{ label: string; url: string }>;
  portrait: SamplePortrait;
}

export function normalizeContact(raw: Partial<ContactInfo> | null | undefined): ContactInfo {
  return {
    email: raw?.email ?? '',
    phone: raw?.phone ?? '',
    location: raw?.location ?? '',
    website: raw?.website ?? '',
  };
}

export function cloneResume(doc: ResumeDoc): ResumeDoc {
  return {
    name: doc.name,
    headline: doc.headline,
    summary: doc.summary,
    sections: doc.sections.map((section) => ({
      title: section.title,
      kind: section.kind,
      items: section.items?.map((item) => ({
        title: item.title,
        subtitle: item.subtitle,
        meta: item.meta,
        bullets: [...item.bullets],
      })),
      skills: section.skills ? [...section.skills] : undefined,
    })),
  };
}
