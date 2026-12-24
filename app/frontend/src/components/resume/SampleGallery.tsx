import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import SampleSheet from '@/components/resume/SampleSheet';
import { SAMPLE_CARDS } from '@/lib/resume/samples';
import { SampleCardData } from '@/lib/resume/types';
import { cn } from '@/lib/utils';

const DESKTOP_QUERY = '(min-width: 1024px) and (min-height: 640px)';
const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';
const CARD_GAP = 44;
const CARD_RATIO = 794 / 1123;

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return matches;
}

interface SampleCardProps {
  card: SampleCardData;
  isSelected: boolean;
  overlayOpen: boolean;
  onToggleOverlay: () => void;
  onPreview: (trigger: HTMLElement) => void;
  onSelect: () => void;
  cardRef?: (el: HTMLElement | null) => void;
  stageIndex?: number;
  className?: string;
  style?: React.CSSProperties;
}

function SampleCard({
  card,
  isSelected,
  overlayOpen,
  onToggleOverlay,
  onPreview,
  onSelect,
  cardRef,
  stageIndex,
  className,
  style,
}: SampleCardProps) {
  return (
    <article
      ref={cardRef}
      data-sample-card={card.id}
      data-stage-card={stageIndex !== undefined ? 'true' : undefined}
      data-index={stageIndex}
      className={cn('group relative', className)}
      style={style}
      onMouseLeave={() => {
        if (overlayOpen) onToggleOverlay();
      }}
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
          onToggleOverlay();
        }}
      >
        <div aria-hidden className="pointer-events-none select-none">
          <SampleSheet resume={card.resume} layout={card.layout} portrait={card.portrait.src} />
        </div>

        {/* Subtle overlay on the sheet itself: only Preview and Select */}
        <div
          className={cn(
            'pointer-events-none absolute inset-0 flex items-end justify-center bg-gradient-to-t from-[#0b1020]/60 via-transparent to-transparent p-4 opacity-0 transition-opacity duration-200',
            'group-hover:pointer-events-auto group-hover:opacity-100',
            'group-focus-within:pointer-events-auto group-focus-within:opacity-100',
            overlayOpen && 'pointer-events-auto opacity-100',
          )}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onPreview(event.currentTarget);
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
                onSelect();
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
}

interface SampleGalleryProps {
  selectedSampleId: string | null;
  onPreview: (card: SampleCardData, trigger: HTMLElement) => void;
  onSelect: (card: SampleCardData) => void;
}

export default function SampleGallery({ selectedSampleId, onPreview, onSelect }: SampleGalleryProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_QUERY);
  const stageMode = isDesktop && !reducedMotion;

  const [touchOpenId, setTouchOpenId] = useState<string | null>(null);
  const [cardW, setCardW] = useState(420);
  const [activeIndex, setActiveIndex] = useState(0);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const cardEls = useRef<Array<HTMLElement | null>>([]);
  const progressRef = useRef(0);
  const metrics = useRef({ cardW: 420, gap: CARD_GAP, step: 300, scrollDist: 1, wrapperTop: 0 });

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

  // Map vertical page scroll to the horizontal rail and per-card transforms.
  const apply = useCallback(() => {
    const rail = railRef.current;
    const stage = stageRef.current;
    if (!rail || !stage) return;
    const m = metrics.current;
    const stageW = stage.clientWidth;
    const p = Math.min(1, Math.max(0, (window.scrollY - m.wrapperTop) / m.scrollDist));
    const t = p * (SAMPLE_CARDS.length - 1);
    const slot = m.cardW + m.gap;
    const railX = stageW / 2 - (t * slot + m.cardW / 2);
    rail.style.transform = `translate3d(${railX}px, -50%, 0)`;

    cardEls.current.forEach((el, i) => {
      if (!el) return;
      const d = i - t;
      const abs = Math.min(1, Math.abs(d));
      const tilt = Math.max(-1.5, Math.min(1.5, d));
      const y = 22 * abs;
      const rotate = tilt * 4;
      const scale = 1 - 0.13 * abs;
      el.style.transform = `translate3d(0, ${y}px, 0) rotate(${rotate}deg) scale(${scale})`;
    });

    progressRef.current = t;
    const nearest = Math.round(t);
    setActiveIndex((prev) => (prev === nearest ? prev : nearest));
  }, []);

  const measure = useCallback(() => {
    const wrapper = wrapperRef.current;
    const stage = stageRef.current;
    if (!wrapper || !stage) return;
    const vh = window.innerHeight;
    const nextCardW = Math.round(Math.max(300, Math.min(500, (vh - 210) * CARD_RATIO)));
    const step = Math.max(220, Math.round(vh * 0.36));
    const scrollDist = (SAMPLE_CARDS.length - 1) * step;
    setCardW(nextCardW);
    metrics.current = {
      cardW: nextCardW,
      gap: CARD_GAP,
      step,
      scrollDist,
      wrapperTop: wrapper.getBoundingClientRect().top + window.scrollY,
    };
    wrapper.style.height = `${stage.clientHeight + scrollDist}px`;
    apply();
  }, [apply]);

  useEffect(() => {
    if (!stageMode) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        apply();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(() => measure());
    if (stageRef.current) ro.observe(stageRef.current);
    measure();
    const settle = window.setTimeout(measure, 350);
    document.fonts?.ready.then(() => measure()).catch(() => undefined);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      window.clearTimeout(settle);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [stageMode, apply, measure]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const wrapper = wrapperRef.current;
      if (!wrapper || !stageMode) return;
      const m = metrics.current;
      const top = wrapper.getBoundingClientRect().top + window.scrollY;
      const target = top + (index / (SAMPLE_CARDS.length - 1)) * m.scrollDist;
      window.scrollTo({ top: target, behavior: 'smooth' });
    },
    [stageMode],
  );

  const handleStageFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const cardEl = target.closest('[data-stage-card]');
    if (!cardEl) return;
    const index = Number(cardEl.getAttribute('data-index'));
    if (Number.isNaN(index)) return;
    if (Math.abs(progressRef.current - index) > 0.35) {
      scrollToIndex(index);
    }
  };

  if (!stageMode) {
    return (
      <div id="samples" className="scroll-mt-20">
        <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-20">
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

          <div className="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-7">
            {SAMPLE_CARDS.map((card) => (
              <SampleCard
                key={card.id}
                card={card}
                isSelected={selectedSampleId === card.id}
                overlayOpen={touchOpenId === card.id}
                onToggleOverlay={() => setTouchOpenId((prev) => (prev === card.id ? null : card.id))}
                onPreview={(trigger) => {
                  setTouchOpenId(null);
                  onPreview(card, trigger);
                }}
                onSelect={() => {
                  setTouchOpenId(null);
                  onSelect(card);
                }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="samples" ref={wrapperRef} className="relative bg-paper">
      <div ref={stageRef} className="sticky top-0 flex h-screen flex-col overflow-hidden bg-paper">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-end justify-between gap-3 px-6 pb-2 pt-6 xl:px-8">
          <div>
            <p className="eyebrow">Layout gallery</p>
            <h2 className="font-display mt-2 text-[clamp(1.45rem,2.2vw,1.95rem)] font-semibold leading-[1.12] text-ink">
              Three layouts. Same words.
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <p className="hidden text-[13.5px] text-[#66707d] lg:block">Scroll to move through the six samples.</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollToIndex(Math.max(0, activeIndex - 1))}
                disabled={activeIndex === 0}
                aria-label="Previous sample résumé"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-white text-ink transition-colors hover:bg-paper-deep disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => scrollToIndex(Math.min(SAMPLE_CARDS.length - 1, activeIndex + 1))}
                disabled={activeIndex === SAMPLE_CARDS.length - 1}
                aria-label="Next sample résumé"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line-strong bg-white text-ink transition-colors hover:bg-paper-deep disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        </div>

        <div className="relative min-h-0 flex-1" onFocus={handleStageFocus}>
          <div
            ref={railRef}
            className="absolute left-0 top-1/2 flex items-center will-change-transform"
            style={{ gap: CARD_GAP }}
          >
            {SAMPLE_CARDS.map((card, index) => (
              <SampleCard
                key={card.id}
                card={card}
                stageIndex={index}
                cardRef={(el) => {
                  cardEls.current[index] = el;
                }}
                className="shrink-0 will-change-transform"
                style={{ width: cardW }}
                isSelected={selectedSampleId === card.id}
                overlayOpen={touchOpenId === card.id}
                onToggleOverlay={() => setTouchOpenId((prev) => (prev === card.id ? null : card.id))}
                onPreview={(trigger) => {
                  setTouchOpenId(null);
                  onPreview(card, trigger);
                }}
                onSelect={() => {
                  setTouchOpenId(null);
                  onSelect(card);
                }}
              />
            ))}
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 py-4" role="group" aria-label="Sample résumé positions">
          {SAMPLE_CARDS.map((card, index) => {
            const active = activeIndex === index;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => scrollToIndex(index)}
                aria-label={`Show ${card.persons}'s sample résumé`}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'flex h-8 items-center justify-center rounded-full transition-all',
                  active ? 'w-8 bg-[#c4501e]' : 'w-2.5 bg-[#c9c2b4] hover:bg-[#9a9488]',
                )}
              >
                <span className="sr-only">{index + 1}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
