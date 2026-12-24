import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LAYOUT_LABELS, SampleCardData } from '@/lib/resume/types';
import { SAMPLE_DISCLAIMER } from '@/lib/resume/samples';
import { ExternalLink, X } from 'lucide-react';
import SampleSheet from './SampleSheet';

interface SamplePreviewDialogProps {
  sample: SampleCardData | null;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
}

const SETTLE_DISTANCE = 130;

function useViewport() {
  const [size, setSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 860,
  }));
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

export default function SamplePreviewDialog({ sample, onClose, returnFocusTo }: SamplePreviewDialogProps) {
  const { w, h } = useViewport();
  const sheetWidth = w >= 768 ? Math.max(360, Math.min(600, (h - 190) * (794 / 1123))) : undefined;
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetLayerRef = useRef<HTMLDivElement>(null);
  const [settleScale, setSettleScale] = useState(0.96);

  const reducedMotion = w > 0 && typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const onScroll = useCallback(() => {
    const el = scrollRef.current;
    const layer = sheetLayerRef.current;
    if (!el || !layer) return;
    if (reducedMotion) {
      layer.style.transform = 'scale(1)';
      return;
    }
    const p = Math.min(1, Math.max(0, el.scrollTop / SETTLE_DISTANCE));
    const scale = 0.96 + 0.04 * p;
    layer.style.transform = `scale(${scale})`;
    setSettleScale(scale);
  }, [reducedMotion]);

  useEffect(() => {
    if (!sample) return;
    const el = scrollRef.current;
    const layer = sheetLayerRef.current;
    if (el) el.scrollTop = 0;
    if (layer) layer.style.transform = reducedMotion ? 'scale(1)' : 'scale(0.96)';
    setSettleScale(reducedMotion ? 1 : 0.96);
  }, [sample, reducedMotion]);

  return (
    <Dialog open={Boolean(sample)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[94vh] w-[calc(100vw-20px)] max-w-[1100px] gap-0 overflow-hidden rounded-2xl border-line bg-[#faf7f2] p-0 sm:w-[calc(100vw-48px)] [&>button]:hidden"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo?.focus();
        }}
      >
        {sample && (
          <div className="flex max-h-[94vh] flex-col">
            <div className="flex items-start justify-between gap-4 border-b border-line bg-[#faf7f2] px-5 py-4 sm:px-7">
              <DialogHeader className="min-w-0 space-y-2 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#f9ebd6] px-3 py-1 text-[11.5px] font-semibold text-[#8f5410]">
                    {SAMPLE_DISCLAIMER}
                  </span>
                  <span className="rounded-full border border-[#cfc7b8] px-3 py-1 text-[11.5px] font-semibold text-[#3a4350]">
                    {LAYOUT_LABELS[sample.layout]} layout
                  </span>
                </div>
                <DialogTitle className="font-display text-xl text-ink sm:text-[26px]">
                  {sample.resume.name} — {sample.resume.headline}
                </DialogTitle>
                <DialogDescription className="text-[13.5px] leading-[1.5] text-[#66707d] sm:text-[14.5px]">
                  Read-only demonstration using public biography sources. Sample content never enters your
                  draft, AI generation, or the paid download flow.
                </DialogDescription>
              </DialogHeader>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-line-strong bg-white px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-paper-deep"
              >
                <X className="h-4 w-4" aria-hidden />
                Close
              </button>
            </div>

            <div
              ref={scrollRef}
              onScroll={onScroll}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
              <div className="grid grid-cols-1 gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_260px] md:items-start">
                <div className="rounded-2xl bg-paper-deep p-3 sm:p-5">
                  <div
                    ref={sheetLayerRef}
                    className="mx-auto origin-top will-change-transform"
                    style={{
                      width: sheetWidth ? `${sheetWidth}px` : '100%',
                      maxWidth: '100%',
                      transform: `scale(${settleScale})`,
                    }}
                  >
                    <SampleSheet
                      resume={sample.resume}
                      layout={sample.layout}
                      portrait={sample.portrait.src}
                      className="select-text"
                    />
                  </div>
                  <p className="mt-3 text-center text-[12.5px] text-[#66707d]">
                    Scroll to settle the sheet at full size. Layout and content are unchanged.
                  </p>
                </div>

                <div className="space-y-5">
                  <div>
                    <p className="eyebrow text-[#8a3510]">Photo credit</p>
                    <p className="mt-2 text-[13.5px] leading-[1.55] text-[#3a4350]">{sample.portrait.credit}</p>
                    <p className="mt-1.5 text-[12.5px] leading-[1.5] text-[#66707d]">
                      Cropping: {sample.portrait.cropNote}
                    </p>
                    <div className="mt-2 flex flex-col gap-1.5 text-[13.5px] font-medium">
                      <a
                        href={sample.portrait.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1.5 text-[#8a3510] underline decoration-[#cfc7b8] underline-offset-4 hover:text-[#a63f14]"
                      >
                        <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        <span className="break-all">{sample.portrait.sourceLabel}</span>
                      </a>
                      <a
                        href={sample.portrait.licenseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-start gap-1.5 text-[#8a3510] underline decoration-[#cfc7b8] underline-offset-4 hover:text-[#a63f14]"
                      >
                        <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                        <span>{sample.portrait.license}</span>
                      </a>
                    </div>
                  </div>

                  <div className="border-t border-line pt-4">
                    <p className="eyebrow text-[#8a3510]">
                      {sample.sources.length > 1 ? 'Biography sources' : 'Biography source'}
                    </p>
                    <div className="mt-2 flex flex-col gap-1.5 text-[13.5px] font-medium">
                      {sample.sources.map((source) => (
                        <a
                          key={source.url}
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-start gap-1.5 text-[#8a3510] underline decoration-[#cfc7b8] underline-offset-4 hover:text-[#a63f14]"
                        >
                          <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                          <span className="break-all">{source.label}</span>
                        </a>
                      ))}
                    </div>
                  </div>

                  <button type="button" className="btn-secondary w-full" onClick={onClose}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
