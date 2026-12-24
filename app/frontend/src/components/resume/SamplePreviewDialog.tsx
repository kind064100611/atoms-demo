import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LAYOUT_LABELS, SampleCardData } from '@/lib/resume/types';
import { SAMPLE_DISCLAIMER } from '@/lib/resume/samples';
import { ExternalLink } from 'lucide-react';
import ResumeSheet from './ResumeSheet';

interface SamplePreviewDialogProps {
  sample: SampleCardData | null;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
}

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
  const sheetWidth = w >= 768 ? Math.max(340, Math.min(600, (h - 200) * (794 / 1123))) : undefined;

  return (
    <Dialog open={Boolean(sample)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[94vh] w-[calc(100vw-20px)] max-w-[1080px] overflow-y-auto rounded-2xl border-line bg-[#faf7f2] p-0 sm:w-[calc(100vw-48px)]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo?.focus();
        }}
      >
        {sample && (
          <div className="p-5 sm:p-7">
            <DialogHeader className="space-y-2 text-left">
              <div className="flex flex-wrap items-center gap-2 pr-8">
                <span className="rounded-full bg-[#f9ebd6] px-3 py-1 text-[11.5px] font-semibold text-[#8f5410]">
                  {SAMPLE_DISCLAIMER}
                </span>
                <span className="rounded-full border border-[#cfc7b8] px-3 py-1 text-[11.5px] font-semibold text-[#3a4350]">
                  {LAYOUT_LABELS[sample.layout]} layout
                </span>
              </div>
              <DialogTitle className="font-display text-2xl text-ink sm:text-[28px]">
                {sample.persons} — {sample.role}
              </DialogTitle>
              <DialogDescription className="text-[14px] leading-[1.55] text-[#66707d] sm:text-[15px]">
                Read-only demonstration using public biography sources. Sample content is not editable and never
                enters your draft or the paid download flow.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_270px] md:items-start">
              <div className="rounded-2xl bg-paper-deep p-3 sm:p-5">
                <div
                  className="mx-auto"
                  style={{ width: sheetWidth ? `${sheetWidth}px` : '100%', maxWidth: '100%' }}
                >
                  <ResumeSheet
                    resume={sample.resume}
                    layout={sample.layout}
                    portrait={sample.portrait.src}
                    portraitAlt={`Portrait of ${sample.persons}`}
                    className="select-text"
                  />
                </div>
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
        )}
      </DialogContent>
    </Dialog>
  );
}
