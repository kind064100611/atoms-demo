import { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Loader2, Sparkles, X } from 'lucide-react';
import SiteHeader from '@/components/resume/SiteHeader';
import SampleSheet from '@/components/resume/SampleSheet';
import SamplePreviewDialog from '@/components/resume/SamplePreviewDialog';
import { errorDetail, buildResume } from '@/lib/resume/api';
import { EXAMPLE_NOTES, SAMPLE_CARDS } from '@/lib/resume/samples';
import { saveActiveDraft } from '@/lib/resume/store';
import { LAYOUTS, LAYOUT_LABELS, Layout, SampleCardData } from '@/lib/resume/types';
import { cn } from '@/lib/utils';

const MAX_NOTES = 6000;

const LAYOUT_NOTES: Record<Layout, string> = {
  classic: 'Traditional single column with fine rules and inline dates.',
  modern: 'Narrow sidebar for education, with a main experience column.',
  editorial: 'Strong nameplate, balanced columns, and a milestone callout.',
};

function scrollBehavior(): ScrollBehavior {
  if (typeof window === 'undefined') return 'auto';
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

export default function Index() {
  const navigate = useNavigate();
  const [notes, setNotes] = useState('');
  const [selectedLayout, setSelectedLayout] = useState<Layout | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sampleOpen, setSampleOpen] = useState<SampleCardData | null>(null);
  const [touchOpenId, setTouchOpenId] = useState<string | null>(null);

  const notesInputRef = useRef<HTMLTextAreaElement>(null);
  const notesCardRef = useRef<HTMLDivElement>(null);
  const previewTriggerRef = useRef<HTMLElement | null>(null);

  const selectedSample = useMemo(
    () => SAMPLE_CARDS.find((card) => card.id === selectedSampleId) ?? null,
    [selectedSampleId],
  );

  // Dismiss a tap-opened overlay when tapping outside its card.
  useEffect(() => {
    if (!touchOpenId) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || !target.closest(`[data-sample-card="${touchOpenId}"]`)) {
        setTouchOpenId(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [touchOpenId]);

  const chooseLayout = (layout: Layout | null) => {
    setSelectedLayout(layout);
    setSelectedSampleId(null);
  };

  const handleSelectSample = useCallback((card: SampleCardData) => {
    setSelectedLayout(card.layout);
    setSelectedSampleId(card.id);
    setTouchOpenId(null);

    notesCardRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });
    notesInputRef.current?.focus({ preventScroll: true });
  }, []);

  const clearSampleSelection = () => {
    setSelectedLayout(null);
    setSelectedSampleId(null);
  };

  const openPreview = (card: SampleCardData) => {
    const active = document.activeElement;
    previewTriggerRef.current = active instanceof HTMLElement ? active : null;
    setTouchOpenId(null);
    setSampleOpen(card);
  };

  const handleExample = () => {
    setNotes(EXAMPLE_NOTES);
    setError('');
  };

  const handleGenerate = async () => {
    const trimmed = notes.trim();
    if (!trimmed) {
      setError('Add a few notes about your projects, work, education, or skills first.');
      notesInputRef.current?.focus();
      return;
    }
    if (trimmed.length > MAX_NOTES) {
      setError(`Notes are limited to ${MAX_NOTES} characters. Shorten them a little and try again.`);
      return;
    }
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const draft = await buildResume(trimmed, selectedLayout);
      if (draft.access_token) {
        saveActiveDraft(draft.draft_id, draft.access_token);
      }
      navigate(`/resume?draft=${draft.draft_id}`);
    } catch (e) {
      setError(errorDetail(e, 'We could not reach the résumé assistant. Your notes are safe — please try again.'));
      setLoading(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleGenerate();
    }
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* ---------- Midnight Aurora hero ---------- */}
      <section className="aurora-hero">
        <div className="aurora-glow aurora-glow-cyan" aria-hidden />
        <div className="aurora-glow aurora-glow-violet" aria-hidden />
        <div className="aurora-grid" aria-hidden />
        <div className="aurora-fade" aria-hidden />

        <div className="relative z-10">
          <SiteHeader variant="home" />

          <div className="mx-auto w-full max-w-[1120px] px-5 pb-24 pt-12 sm:px-8 sm:pb-28 sm:pt-16">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-6">
              <div className="lg:col-span-8">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.16em] text-[#7dd3fc]">
                  AI résumé builder
                </p>
                <h1 className="font-display mt-4 text-[clamp(2.5rem,5.2vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.02em] text-[#f7f6f2]">
                  Your notes,
                  <br />
                  set in order.
                </h1>
                <p className="mt-5 max-w-[540px] text-[17px] leading-[1.65] text-[#c5ccdb] sm:text-[18px]">
                  Turn rough notes into a refined, editable one-page résumé. Bring projects, coursework,
                  volunteering, or work — anything real you have done.
                </p>
              </div>

              <aside id="how-it-works" className="scroll-mt-24 lg:col-span-4 lg:pt-9">
                <div className="rounded-2xl border border-white/12 bg-white/[0.045] p-5">
                  <p className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#7dd3fc]">
                    How it works
                  </p>
                  <ol className="mt-3 space-y-3 text-[14px] leading-[1.55] text-[#cdd4e3]">
                    <li className="flex gap-3">
                      <span className="font-display shrink-0 text-[15px] font-semibold text-[#ffab7c]">01</span>
                      Paste your rough notes. We ask up to three follow-up questions only if something useful is
                      missing.
                    </li>
                    <li className="flex gap-3">
                      <span className="font-display shrink-0 text-[15px] font-semibold text-[#ffab7c]">02</span>
                      Pick a layout — or leave it unset and compare Classic, Modern, and Editorial side by side.
                    </li>
                    <li className="flex gap-3">
                      <span className="font-display shrink-0 text-[15px] font-semibold text-[#ffab7c]">03</span>
                      Edit the text directly on the page. When it reads right, download a one-page PDF.
                    </li>
                  </ol>
                </div>
              </aside>
            </div>

            {/* Notes sheet */}
            <div id="write" ref={notesCardRef} className="mt-10 max-w-[1000px] scroll-mt-24">
              <div className="rounded-2xl border border-white/15 bg-[#121729] p-4 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.8)] focus-within:border-[#7dd3fc] focus-within:ring-2 focus-within:ring-[#7dd3fc]/40 sm:p-5">
                <label htmlFor="notes-input" className="sr-only">
                  Your rough notes
                </label>
                <textarea
                  id="notes-input"
                  ref={notesInputRef}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value.slice(0, MAX_NOTES));
                    if (error) setError('');
                  }}
                  onKeyDown={handleKeyDown}
                  rows={7}
                  maxLength={MAX_NOTES}
                  placeholder="Paste rough notes about your projects, work, education, skills, or achievements."
                  className="block min-h-[168px] w-full resize-y border-0 bg-transparent p-1 text-[17px] leading-[1.65] text-[#f3f5fa] outline-none placeholder:text-[#8891a6] sm:text-[18px]"
                  aria-describedby="notes-help"
                  aria-invalid={Boolean(error)}
                />
                <div className="mt-2 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <button
                      type="button"
                      onClick={handleExample}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2 text-[14px] font-semibold text-[#ffab7c] underline decoration-[#ffab7c]/50 underline-offset-4 hover:text-[#ffc6a3]"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden />
                      Try an example
                    </button>
                    {notes.length > 4000 && (
                      <span className="text-[12px] tabular-nums text-[#a7b0c4]">
                        {notes.length} / {MAX_NOTES}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-primary w-full sm:w-auto"
                    onClick={handleGenerate}
                    disabled={loading}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        Reading your notes…
                      </>
                    ) : (
                      <>
                        Generate résumé
                        <ArrowRight className="h-4 w-4" aria-hidden />
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Removable selected-sample tag, immediately below the input */}
              {selectedSample && (
                <div className="mt-3 flex items-center gap-2" role="status" aria-live="polite">
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#ffab7c] bg-[#3a2014] py-1 pl-3 pr-1 text-[13px] font-semibold text-[#ffd2b8]">
                    Use {selectedSample.persons}'s layout
                    <button
                      type="button"
                      onClick={clearSampleSelection}
                      aria-label={`Remove ${selectedSample.persons}'s layout selection`}
                      className="rounded-full p-1 text-[#ffd2b8] hover:bg-[#57301c]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </span>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-[#7a2f2a] bg-[#2a1414] px-4 py-3 text-[14px] text-[#ffb4ac]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="flex-1">{error}</span>
                  <button
                    type="button"
                    onClick={() => void handleGenerate()}
                    className="font-semibold underline underline-offset-2"
                  >
                    Retry
                  </button>
                </div>
              )}

              <p id="notes-help" className="mt-3 text-[13.5px] leading-[1.5] text-[#a7b0c4]">
                <strong className="font-semibold text-[#e3e7f0]">Preview and editing are free.</strong> PDF export
                is paid. Relevant notes are processed by AI to draft your résumé — keep both automatically on this
                device only. Press{' '}
                <kbd className="rounded border border-white/20 bg-white/5 px-1 text-[12px] text-[#dfe5f2]">Ctrl</kbd>/
                <kbd className="rounded border border-white/20 bg-white/5 px-1 text-[12px] text-[#dfe5f2]">⌘</kbd> +{' '}
                <kbd className="rounded border border-white/20 bg-white/5 px-1 text-[12px] text-[#dfe5f2]">Enter</kbd>{' '}
                to generate.
              </p>
            </div>

            {/* Layout selector */}
            <div className="mt-9 max-w-[1000px]">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[14px] font-semibold text-[#f2f3f7]">Choose a layout (optional)</p>
                  <p className="mt-1 text-[13.5px] text-[#a7b0c4]">
                    Leave it unset to get all three variants of the same words. Choosing one layout only changes
                    the preview — your notes stay as typed.
                  </p>
                </div>
                {selectedLayout && !selectedSample && (
                  <button
                    type="button"
                    onClick={() => chooseLayout(null)}
                    className="self-start text-[13px] font-semibold text-[#ffab7c] underline decoration-[#ffab7c]/50 underline-offset-4 hover:text-[#ffc6a3] sm:self-auto"
                  >
                    Clear selection
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Layout selection">
                {LAYOUTS.map((layout) => {
                  const active = selectedLayout === layout;
                  return (
                    <button
                      key={layout}
                      type="button"
                      aria-pressed={active}
                      onClick={() => chooseLayout(active ? null : layout)}
                      className={cn(
                        'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-[13px] font-semibold transition-colors',
                        active
                          ? 'border-[#f5f2ea] bg-[#f5f2ea] text-[#141a2a]'
                          : 'border-white/20 text-[#d5dbe8] hover:bg-white/10',
                      )}
                    >
                      {active && <Check className="h-3.5 w-3.5" aria-hidden />}
                      {LAYOUT_LABELS[layout]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={!selectedLayout}
                  onClick={() => chooseLayout(null)}
                  className={cn(
                    'inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-dashed px-4 text-[13px] font-semibold transition-colors',
                    !selectedLayout
                      ? 'border-[#f5f2ea] bg-[#f5f2ea] text-[#141a2a]'
                      : 'border-white/20 text-[#d5dbe8] hover:bg-white/10',
                  )}
                >
                  {!selectedLayout && <Check className="h-3.5 w-3.5" aria-hidden />}
                  No layout — compare all three
                </button>
              </div>
              {selectedLayout && (
                <p className="mt-2 text-[13px] text-[#a7b0c4]">{LAYOUT_NOTES[selectedLayout]}</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Warm gallery ---------- */}
      <section id="samples" className="scroll-mt-20 bg-paper">
        <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow">Layout gallery</p>
              <h2 className="font-display mt-3 text-[clamp(1.7rem,2.9vw,2.35rem)] font-semibold leading-[1.12] text-ink">
                Three layouts. Same words.
              </h2>
              <p className="mt-3 max-w-[620px] text-[16px] leading-[1.6] text-[#66707d]">
                Six real one-page sheets. Hover, focus, or tap a page to preview it or use its layout for your
                draft.
              </p>
            </div>
          </div>

          <div className="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {SAMPLE_CARDS.map((card) => {
              const isSelected = selectedSampleId === card.id;
              const isOpen = touchOpenId === card.id;
              return (
                <article
                  key={card.id}
                  data-sample-card={card.id}
                  className="group relative"
                  onMouseLeave={() => setTouchOpenId((prev) => (prev === card.id ? null : prev))}
                >
                  <div
                    className={cn(
                      'relative overflow-hidden rounded-[4px] bg-white transition-shadow duration-200',
                      'shadow-[0_16px_32px_-22px_rgba(28,36,48,0.35)] ring-1 ring-[#e4ded2]',
                      isSelected && 'ring-2 ring-[#c4501e]',
                    )}
                    onClick={(event) => {
                      const target = event.target as HTMLElement;
                      if (target.closest('button')) return;
                      setTouchOpenId((prev) => (prev === card.id ? null : card.id));
                    }}
                  >
                    <div aria-hidden className="pointer-events-none select-none">
                      <SampleSheet resume={card.resume} layout={card.layout} portrait={card.portrait.src} />
                    </div>

                    {/* Subtle overlay on the thumbnail itself */}
                    <div
                      className={cn(
                        'pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[#0b1020]/60 via-transparent to-transparent p-4 opacity-0 transition-opacity duration-200',
                        'group-hover:pointer-events-auto group-hover:opacity-100',
                        'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
                        isOpen && 'pointer-events-auto opacity-100',
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openPreview(card);
                          }}
                          aria-label={`Preview ${card.persons}'s sample résumé`}
                          className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-white/95 px-4 text-[13.5px] font-semibold text-ink shadow-sm transition-colors hover:bg-white"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleSelectSample(card);
                          }}
                          aria-label={`Use ${card.persons}'s layout for my résumé`}
                          className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#c4501e] px-4 text-[13.5px] font-semibold text-white shadow-sm transition-colors hover:bg-[#a63f14]"
                        >
                          {isSelected ? (
                            <>
                              <Check className="mr-1 h-4 w-4" aria-hidden />
                              Selected
                            </>
                          ) : (
                            'Select'
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-paper">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-5 py-8 text-[13px] text-[#66707d] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>Draftline — notes in, a one-page résumé out. Drafts stay private to this browser session.</p>
        </div>
      </footer>

      <SamplePreviewDialog
        sample={sampleOpen}
        onClose={() => setSampleOpen(null)}
        returnFocusTo={previewTriggerRef.current}
      />
    </div>
  );
}
