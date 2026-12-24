import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Check, Loader2, Sparkles } from 'lucide-react';
import SiteHeader from '@/components/resume/SiteHeader';
import ResumeSheet from '@/components/resume/ResumeSheet';
import SamplePreviewDialog from '@/components/resume/SamplePreviewDialog';
import { errorDetail, buildResume } from '@/lib/resume/api';
import { EXAMPLE_NOTES, SAMPLE_CARDS } from '@/lib/resume/samples';
import { saveActiveDraft, saveSelectedLayout } from '@/lib/resume/store';
import { LAYOUTS, LAYOUT_LABELS, Layout, SampleCardData } from '@/lib/resume/types';
import { cn } from '@/lib/utils';

const MAX_NOTES = 6000;

const LAYOUT_NOTES: Record<Layout, string> = {
  classic: 'Traditional single-column hierarchy, centered header, serif type.',
  modern: 'Clean spacing, sans-serif type, restrained orange rule.',
  editorial: 'Strong display typography, letterspaced labels, visible hierarchy.',
};

export default function Index() {
  const navigate = useNavigate();
  const [notes, setNotes] = useState('');
  const [selectedLayout, setSelectedLayout] = useState<Layout | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sampleOpen, setSampleOpen] = useState<SampleCardData | null>(null);

  const selectedSampleId = useMemo(() => {
    if (!selectedLayout) return null;
    return SAMPLE_CARDS.find((card) => card.layout === selectedLayout)?.id ?? null;
  }, [selectedLayout]);

  const chooseLayout = (layout: Layout | null) => {
    setSelectedLayout(layout);
    saveSelectedLayout(layout);
  };

  const handleExample = () => {
    setNotes(EXAMPLE_NOTES);
    setError('');
  };

  const handleGenerate = async () => {
    const trimmed = notes.trim();
    if (!trimmed) {
      setError('Add a few notes about your projects, work, education, or skills first.');
      document.getElementById('notes-input')?.focus();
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
      <SiteHeader />

      {/* Hero */}
      <section className="border-b border-line">
        <div className="mx-auto w-full max-w-[1120px] px-5 pb-14 pt-12 sm:px-8 sm:pb-20 sm:pt-16">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-8">
              <p className="eyebrow">AI résumé builder</p>
              <h1 className="font-display mt-4 text-[clamp(2.5rem,5.2vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.02em] text-ink">
                Your notes,
                <br />
                set in order.
              </h1>
              <p className="mt-5 max-w-[540px] text-[17px] leading-[1.65] text-[#66707d] sm:text-[18px]">
                Turn rough notes into a refined, editable one-page résumé. Bring projects, coursework, volunteering,
                or work — anything real you have done.
              </p>
            </div>

            <aside id="how-it-works" className="lg:col-span-4 lg:pt-9">
              <div className="rounded-2xl border border-line bg-surface/70 p-5">
                <p className="eyebrow text-[#8a3510]">How it works</p>
                <ol className="mt-3 space-y-3 text-[14px] leading-[1.55] text-[#3a4350]">
                  <li className="flex gap-3">
                    <span className="font-display shrink-0 text-[15px] font-semibold text-[#c4501e]">01</span>
                    Paste your rough notes. We ask up to three follow-up questions only if something useful is
                    missing.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-display shrink-0 text-[15px] font-semibold text-[#c4501e]">02</span>
                    Pick a layout — or leave it unset and compare Classic, Modern, and Editorial side by side.
                  </li>
                  <li className="flex gap-3">
                    <span className="font-display shrink-0 text-[15px] font-semibold text-[#c4501e]">03</span>
                    Edit the text directly on the page. When it reads right, download a one-page PDF.
                  </li>
                </ol>
              </div>
            </aside>
          </div>

          {/* Notes sheet */}
          <div id="write" className="mt-10 max-w-[1000px] scroll-mt-24">
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(28,36,48,0.05)] focus-within:border-[#c4501e] focus-within:ring-2 focus-within:ring-[#c4501e]/25 sm:p-5">
              <label htmlFor="notes-input" className="sr-only">
                Your rough notes
              </label>
              <textarea
                id="notes-input"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value.slice(0, MAX_NOTES));
                  if (error) setError('');
                }}
                onKeyDown={handleKeyDown}
                rows={7}
                maxLength={MAX_NOTES}
                placeholder="Paste rough notes about your projects, work, education, skills, or achievements."
                className="block min-h-[168px] w-full resize-y border-0 bg-transparent p-1 text-[17px] leading-[1.65] text-ink outline-none placeholder:text-[#9aa1ab] sm:text-[18px]"
                aria-describedby="notes-help"
                aria-invalid={Boolean(error)}
              />
              <div className="mt-2 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <button type="button" className="btn-ghost !pl-1" onClick={handleExample}>
                    <Sparkles className="h-4 w-4" aria-hidden />
                    Try an example
                  </button>
                  {notes.length > 4000 && (
                    <span className="text-[12px] tabular-nums text-[#66707d]">
                      {notes.length} / {MAX_NOTES}
                    </span>
                  )}
                </div>
                <button type="button" className="btn-primary w-full sm:w-auto" onClick={handleGenerate} disabled={loading}>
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

            {error && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-[#e9b9b3] bg-[#f9e2df] px-4 py-3 text-[14px] text-[#8f1d17]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1">{error}</span>
                <button type="button" onClick={() => void handleGenerate()} className="font-semibold underline underline-offset-2">
                  Retry
                </button>
              </div>
            )}

            <p id="notes-help" className="mt-3 text-[13.5px] leading-[1.5] text-[#66707d]">
              <strong className="font-semibold text-[#3a4350]">Preview and editing are free.</strong> PDF export is
              paid. Relevant notes are processed by AI to draft your résumé — keep both automatically on this device
              only. Press <kbd className="rounded border border-line-strong bg-surface px-1 text-[12px]">Ctrl</kbd>/
              <kbd className="rounded border border-line-strong bg-surface px-1 text-[12px]">⌘</kbd> +{' '}
              <kbd className="rounded border border-line-strong bg-surface px-1 text-[12px]">Enter</kbd> to generate.
            </p>
          </div>

          {/* Layout selector */}
          <div className="mt-9 max-w-[1000px]">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-[14px] font-semibold text-ink">Choose a layout (optional)</p>
                <p className="mt-1 text-[13.5px] text-[#66707d]">
                  Leave it unset to get all three variants of the same words. Choosing one layout only changes the
                  preview — your notes stay as typed.
                </p>
              </div>
              {selectedLayout && (
                <button
                  type="button"
                  onClick={() => chooseLayout(null)}
                  className="btn-ghost self-start !min-h-[36px] text-[13px] sm:self-auto"
                >
                  Clear selection
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Layout selection">
              {LAYOUTS.map((layout) => (
                <button
                  key={layout}
                  type="button"
                  aria-pressed={selectedLayout === layout}
                  onClick={() => chooseLayout(selectedLayout === layout ? null : layout)}
                  className={cn('chip', selectedLayout === layout && 'chip-active')}
                >
                  {selectedLayout === layout && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {LAYOUT_LABELS[layout]}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={!selectedLayout}
                onClick={() => chooseLayout(null)}
                className={cn('chip border-dashed', !selectedLayout && 'chip-active')}
              >
                {!selectedLayout && <Check className="h-3.5 w-3.5" aria-hidden />}
                No layout — compare all three
              </button>
            </div>
            {selectedLayout && (
              <p className="mt-2 text-[13px] text-[#66707d]">{LAYOUT_NOTES[selectedLayout]}</p>
            )}
          </div>
        </div>
      </section>

      {/* Gallery */}
      <section id="samples" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="eyebrow">Layout gallery</p>
              <h2 className="font-display mt-3 text-[clamp(1.7rem,2.9vw,2.35rem)] font-semibold leading-[1.12] text-ink">
                Three layouts. Same words.
              </h2>
              <p className="mt-3 max-w-[620px] text-[16px] leading-[1.6] text-[#66707d]">
                Each thumbnail is the real layout, rendered live from the sample content below. Use a layout for
                your own draft, or open a read-only sample to see it up close.
              </p>
            </div>
            <p className="max-w-[300px] rounded-xl border border-[#ecd3b6] bg-[#f9ebd6] px-4 py-3 text-[13px] leading-[1.5] text-[#8f5410]">
              Public biography sample · Unofficial and not endorsed. Sample facts are never copied into your draft
              and are never sent to the AI.
            </p>
          </div>

          <div className="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {SAMPLE_CARDS.map((card) => {
              const isSelected = selectedLayout === card.layout;
              return (
                <article
                  key={card.id}
                  className={cn(
                    'card-paper flex flex-col overflow-hidden transition-colors',
                    isSelected && 'border-[#c4501e] ring-1 ring-[#c4501e]/30',
                  )}
                >
                  <div className="relative bg-paper-deep p-4">
                    <div className="pointer-events-none absolute left-4 top-4 z-10 flex items-center gap-2">
                      <span className="rounded-full bg-surface/95 px-2.5 py-0.5 text-[11px] font-semibold text-[#3a4350] ring-1 ring-line">
                        {LAYOUT_LABELS[card.layout]}
                      </span>
                    </div>
                    <div className="overflow-hidden rounded-sm pt-6">
                      <div aria-hidden className="pointer-events-none select-none">
                        <ResumeSheet resume={card.resume} layout={card.layout} />
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <p className="text-[11.5px] font-semibold uppercase tracking-[0.12em] text-[#8a3510]">
                      {card.role}
                    </p>
                    <h3 className="font-display mt-1 text-[22px] font-semibold leading-tight text-ink">
                      {card.persons}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.55] text-[#66707d]">
                      <span className="font-semibold text-[#3a4350]">Focus:</span> {card.focus}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-2 pt-1">
                      <button type="button" className="btn-secondary flex-1" onClick={() => setSampleOpen(card)}>
                        Preview sample
                      </button>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => chooseLayout(isSelected ? null : card.layout)}
                        className={cn('btn-secondary flex-1', isSelected && 'border-[#c4501e] bg-[#f7e5da] text-[#8a3510]')}
                      >
                        {isSelected ? (
                          <>
                            <Check className="h-4 w-4" aria-hidden />
                            Layout selected
                          </>
                        ) : (
                          'Use layout'
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <p className="mt-6 text-[13px] text-[#66707d]">
            Tip: selecting a layout on any card sets the layout for your draft in the editor above. Click it again
            to clear, or add notes and press <span className="font-semibold text-[#3a4350]">Generate résumé</span>.
          </p>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-2 px-5 py-8 text-[13px] text-[#66707d] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>
            Draftline — notes in, a one-page résumé out. Drafts stay private to this browser session.
          </p>
          <p>Public biography samples are unofficial and not endorsed.</p>
        </div>
      </footer>

      <SamplePreviewDialog sample={sampleOpen} onClose={() => setSampleOpen(null)} />
    </div>
  );
}
