import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LAYOUT_LABELS, SampleCardData } from '@/lib/resume/types';
import { SAMPLE_DISCLAIMER } from '@/lib/resume/samples';
import { ExternalLink } from 'lucide-react';
import ResumeSheet from './ResumeSheet';

interface SamplePreviewDialogProps {
  sample: SampleCardData | null;
  onClose: () => void;
}

export default function SamplePreviewDialog({ sample, onClose }: SamplePreviewDialogProps) {
  return (
    <Dialog open={Boolean(sample)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-24px)] max-w-[820px] overflow-y-auto rounded-2xl border-line bg-[#faf7f2] p-0">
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
              <DialogDescription className="text-[15px] text-[#66707d]">
                Read-only demonstration using public biography sources. Sample content is never editable and
                does not enter the paid download flow.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-5 rounded-2xl bg-paper-deep p-3 sm:p-6">
              <div className="mx-auto w-full max-w-[560px]">
                <ResumeSheet resume={sample.resume} layout={sample.layout} className="select-none" />
              </div>
            </div>

            <div className="mt-5 space-y-1.5">
              <p className="eyebrow text-[#8a3510]">{sample.sources.length > 1 ? 'Sources' : 'Source'}</p>
              {sample.sources.map((source) => (
                <a
                  key={source.url}
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-1.5 text-[14px] font-medium text-[#8a3510] underline decoration-[#cfc7b8] underline-offset-4 hover:text-[#a63f14]"
                >
                  <ExternalLink className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="break-all">{source.label}</span>
                </a>
              ))}
            </div>

            <div className="mt-6 flex justify-end">
              <button type="button" className="btn-secondary" onClick={onClose}>
                Close preview
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
