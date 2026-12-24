import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ContactInfo, Layout, ResumeDoc, ResumeSection } from '@/lib/resume/types';
import { cn } from '@/lib/utils';

const BASE_WIDTH = 794;
const BASE_HEIGHT = 1123;
const PAPER_PADDING = 58;
const AVAILABLE_HEIGHT = BASE_HEIGHT - PAPER_PADDING * 2;

const FONT_SERIF = "Georgia, 'Times New Roman', 'Songti SC', serif";
const FONT_SANS = "'Public Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

interface LayoutSkin {
  fontFamily: string;
  baseSize: number;
  nameClass: string;
  headlineClass: string;
  contactClass: string;
  summaryClass: string;
  sectionClass: string;
  sectionRule: string;
  itemClass: string;
  metaClass: string;
  bulletClass: string;
  headerAlign: 'center' | 'left';
}

const SKINS: Record<Layout, LayoutSkin> = {
  classic: {
    fontFamily: FONT_SERIF,
    baseSize: 13.6,
    nameClass: 'text-[28px] font-bold leading-[1.15] tracking-[-0.01em]',
    headlineClass: 'text-[14px] italic text-[#56616f]',
    contactClass: 'text-[11.7px] text-[#56616f]',
    summaryClass: 'text-[13px]',
    sectionClass: 'text-[13px] font-bold uppercase tracking-[0.12em]',
    sectionRule: 'border-b border-[#1c2430] pb-[3px]',
    itemClass: 'text-[13.2px] font-bold',
    metaClass: 'text-[12px] font-normal text-[#56616f]',
    bulletClass: 'text-[12.8px]',
    headerAlign: 'center',
  },
  modern: {
    fontFamily: FONT_SANS,
    baseSize: 12.8,
    nameClass: 'text-[29px] font-bold leading-[1.1] tracking-[-0.015em]',
    headlineClass: 'text-[14px] font-medium text-[#c4501e]',
    contactClass: 'text-[11.7px] text-[#56616f]',
    summaryClass: 'text-[12.6px]',
    sectionClass: 'text-[13.3px] font-bold tracking-[0.01em]',
    sectionRule: 'border-b-[1.6px] border-[#c4501e] pb-[3px]',
    itemClass: 'text-[12.7px] font-semibold',
    metaClass: 'text-[11.5px] font-normal text-[#56616f]',
    bulletClass: 'text-[12.4px]',
    headerAlign: 'left',
  },
  editorial: {
    fontFamily: FONT_SERIF,
    baseSize: 13.1,
    nameClass: 'text-[36px] font-bold leading-[1.04] tracking-[-0.02em]',
    headlineClass: 'text-[14.7px] italic text-[#56616f]',
    contactClass: 'text-[11.5px] text-[#56616f]',
    summaryClass: 'text-[13.3px]',
    sectionClass: 'text-[11.5px] font-bold uppercase tracking-[0.2em] text-[#c4501e]',
    sectionRule: 'border-b border-[#d8d2c6] pb-[3px]',
    itemClass: 'text-[13.1px] font-bold',
    metaClass: 'text-[11.7px] font-normal text-[#56616f]',
    bulletClass: 'text-[12.5px]',
    headerAlign: 'left',
  },
};

function contactParts(contact?: Partial<ContactInfo>): string[] {
  if (!contact) return [];
  return [contact.email, contact.phone, contact.location, contact.website]
    .map((v) => (v || '').trim())
    .filter(Boolean);
}

interface AutoTextareaProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel: string;
  placeholder?: string;
  disabled?: boolean;
}

function AutoTextarea({ value, onChange, className, ariaLabel, placeholder, disabled }: AutoTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      placeholder={placeholder}
      spellCheck
      className={cn(
        'block w-full resize-none overflow-hidden rounded-[2px] border-0 bg-transparent p-0 m-0 outline-none',
        'placeholder:text-[#9aa1ab] placeholder:italic',
        'hover:bg-[#c4501e]/[0.06] focus:bg-[#c4501e]/[0.09] focus:shadow-[0_0_0_1px_rgba(196,80,30,0.3)]',
        className,
      )}
    />
  );
}

interface AutoInputProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel: string;
  placeholder?: string;
  minCh?: number;
}

function AutoInput({ value, onChange, className, ariaLabel, placeholder, minCh = 4 }: AutoInputProps) {
  const width = Math.max(minCh, value.length || placeholder?.length || minCh) + 1.5;
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      placeholder={placeholder}
      style={{ width: `${width}ch` }}
      className={cn(
        'max-w-full rounded-[2px] border-0 bg-transparent p-0 m-0 outline-none',
        'placeholder:text-[#9aa1ab] placeholder:italic',
        'hover:bg-[#c4501e]/[0.06] focus:bg-[#c4501e]/[0.09] focus:shadow-[0_0_0_1px_rgba(196,80,30,0.3)]',
        className,
      )}
    />
  );
}

interface ResumeSheetProps {
  resume: ResumeDoc;
  contact?: Partial<ContactInfo>;
  layout: Layout;
  editable?: boolean;
  onChange?: (doc: ResumeDoc) => void;
  className?: string;
  fixedWidth?: number;
  onOverflow?: (overflow: boolean) => void;
  portrait?: string;
  portraitAlt?: string;
}

export default function ResumeSheet({
  resume,
  contact,
  layout,
  editable = false,
  onChange,
  className,
  fixedWidth,
  onOverflow,
  portrait,
  portraitAlt,
}: ResumeSheetProps) {
  const skin = SKINS[layout];
  const outerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(fixedWidth ?? 320);

  useEffect(() => {
    if (fixedWidth) {
      setWidth(fixedWidth);
      return;
    }
    const el = outerRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 320);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [fixedWidth]);

  useEffect(() => {
    if (!onOverflow) return;
    const el = contentRef.current;
    if (!el) return;
    const check = () => onOverflow(el.scrollHeight > AVAILABLE_HEIGHT + 2);
    check();
  }, [resume, contact, layout, width, onOverflow]);

  const scale = width / BASE_WIDTH;
  const height = width * (BASE_HEIGHT / BASE_WIDTH);
  const parts = contactParts(contact);

  const patch = (updater: (draft: ResumeDoc) => void) => {
    if (!editable || !onChange) return;
    const next: ResumeDoc = {
      name: resume.name,
      headline: resume.headline,
      summary: resume.summary,
      sections: resume.sections.map((s) => ({
        title: s.title,
        kind: s.kind,
        items: s.items?.map((i) => ({ ...i, bullets: [...i.bullets] })),
        skills: s.skills ? [...s.skills] : undefined,
      })),
    };
    updater(next);
    onChange(next);
  };

  const updateSection = (index: number, mutate: (section: ResumeSection) => void) => {
    patch((d) => {
      const sec = d.sections[index];
      if (sec) mutate(sec);
    });
  };

  const sectionHeader = (section: ResumeSection, index: number) => {
    if (editable) {
      return (
        <div className={cn('mt-[11px] mb-[4px]', skin.sectionRule)}>
          <AutoInput
            value={section.title}
            onChange={(v) => updateSection(index, (s) => (s.title = v))}
            ariaLabel={`Section title: ${section.title || 'section'}`}
            placeholder="Section title"
            className={cn(skin.sectionClass, 'leading-[1.3]')}
          />
        </div>
      );
    }
    return <div className={cn('mt-[11px] mb-[4px]', skin.sectionRule, skin.sectionClass)}>{section.title}</div>;
  };

  return (
    <div
      ref={outerRef}
      className={cn('relative w-full select-text', className)}
      style={{ height: fixedWidth ? undefined : height, maxWidth: fixedWidth ?? undefined }}
    >
      <div
        className="overflow-hidden bg-white shadow-[0_22px_44px_-24px_rgba(28,36,48,0.30)] ring-1 ring-[#e4ded2]"
        style={{
          width: BASE_WIDTH,
          height: BASE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: fixedWidth ? 'relative' : 'absolute',
          top: 0,
          left: 0,
        }}
      >
        <div
          ref={contentRef}
          style={{
            padding: PAPER_PADDING,
            fontFamily: skin.fontFamily,
            fontSize: skin.baseSize,
            lineHeight: 1.32,
            color: '#1c2430',
          }}
        >
          {/* Header: name block + optional portrait */}
          <div className={cn('flex items-start gap-[16px]', skin.headerAlign === 'center' ? 'justify-center' : 'justify-between')}>
            <div className={cn('min-w-0 flex-1', skin.headerAlign === 'center' && 'text-center')}>
              {/* Name */}
              <div
                className={cn(
                  'flex',
                  skin.headerAlign === 'center' ? 'justify-center text-center' : 'justify-start text-left',
                )}
              >
                {editable ? (
                  <AutoTextarea
                    value={resume.name}
                    onChange={(v) => patch((d) => (d.name = v))}
                    ariaLabel="Full name"
                    placeholder="Your name"
                    className={cn(skin.nameClass, 'w-auto max-w-full text-center')}
                  />
                ) : (
                  <p className={cn(skin.nameClass, 'break-words')}>{resume.name || '\u00A0'}</p>
                )}
              </div>

              {/* Headline */}
              {(resume.headline || editable) && (
                <div
                  className={cn(
                    'mt-[4px] flex',
                    skin.headerAlign === 'center' ? 'justify-center text-center' : 'justify-start text-left',
                  )}
                >
                  {editable ? (
                    <AutoTextarea
                      value={resume.headline}
                      onChange={(v) => patch((d) => (d.headline = v))}
                      ariaLabel="Headline"
                      placeholder="Headline or focus"
                      className={cn(skin.headlineClass, 'w-auto max-w-full text-center')}
                    />
                  ) : (
                    <p className={skin.headlineClass}>{resume.headline}</p>
                  )}
                </div>
              )}

              {/* Contact */}
              {parts.length > 0 && (
                <p
                  className={cn(
                    'mt-[5px]',
                    skin.contactClass,
                    skin.headerAlign === 'center' ? 'text-center' : 'text-left',
                  )}
                >
                  {parts.join('  ·  ')}
                </p>
              )}
            </div>

            {portrait && (
              <img
                src={portrait}
                alt={portraitAlt || ''}
                width={96}
                height={120}
                loading="eager"
                decoding="sync"
                className="h-[112px] w-[92px] shrink-0 rounded-[2px] object-cover object-center ring-1 ring-[#e4ded2]"
              />
            )}
          </div>

          {/* Summary */}
          {(resume.summary || editable) && (
            <div className="mt-[8px]">
              {editable ? (
                <AutoTextarea
                  value={resume.summary}
                  onChange={(v) => patch((d) => (d.summary = v))}
                  ariaLabel="Professional summary"
                  placeholder="Short summary (optional)"
                  className={skin.summaryClass}
                />
              ) : (
                <p className={skin.summaryClass}>{resume.summary}</p>
              )}
            </div>
          )}

          {/* Sections */}
          {resume.sections.map((section, sIdx) => (
            <div key={sIdx}>
              {sectionHeader(section, sIdx)}

              {section.kind === 'skills' ? (
                editable ? (
                  <AutoTextarea
                    value={(section.skills || []).join(', ')}
                    onChange={(v) =>
                      updateSection(sIdx, (s) => {
                        s.skills = v
                          .split(',')
                          .map((x) => x.trim())
                          .filter(Boolean);
                      })
                    }
                    ariaLabel={`Skills in ${section.title}`}
                    placeholder="Skill one, Skill two"
                    className={skin.bulletClass}
                  />
                ) : (
                  <p className={skin.bulletClass}>{(section.skills || []).join(', ')}</p>
                )
              ) : (
                (section.items || []).map((item, iIdx) => (
                  <div key={iIdx} className="mt-[5px]">
                    <div className="flex flex-wrap items-baseline gap-x-[6px]">
                      {editable ? (
                        <>
                          <AutoInput
                            value={item.title}
                            onChange={(v) =>
                              updateSection(sIdx, (s) => {
                                const it = s.items?.[iIdx];
                                if (it) it.title = v;
                              })
                            }
                            ariaLabel="Entry title"
                            placeholder="Role or program"
                            className={skin.itemClass}
                          />
                          {item.subtitle || editable ? (
                            <>
                              <span className={cn('text-[#56616f]', skin.itemClass)}>—</span>
                              <AutoInput
                                value={item.subtitle}
                                onChange={(v) =>
                                  updateSection(sIdx, (s) => {
                                    const it = s.items?.[iIdx];
                                    if (it) it.subtitle = v;
                                  })
                                }
                                ariaLabel="Organization"
                                placeholder="Organization"
                                className={cn(skin.itemClass, 'font-normal')}
                              />
                            </>
                          ) : null}
                          <AutoInput
                            value={item.meta}
                            onChange={(v) =>
                              updateSection(sIdx, (s) => {
                                const it = s.items?.[iIdx];
                                if (it) it.meta = v;
                              })
                            }
                            ariaLabel="Dates or location"
                            placeholder="Dates"
                            minCh={10}
                            className={cn('ml-auto', skin.metaClass)}
                          />
                        </>
                      ) : (
                        <>
                          <span className={skin.itemClass}>{item.title}</span>
                          {item.subtitle ? (
                            <span className={cn(skin.itemClass, 'font-normal')}>— {item.subtitle}</span>
                          ) : null}
                          {item.meta ? <span className={cn('ml-auto', skin.metaClass)}>{item.meta}</span> : null}
                        </>
                      )}
                    </div>

                    {(item.bullets.length > 0 || editable) && (
                      <ul className="mt-[2px] space-y-[1px] pl-[14px]">
                        {item.bullets.map((bullet, bIdx) => (
                          <li key={bIdx} className={cn('relative list-none', skin.bulletClass)}>
                            <span className="absolute left-[-11px] top-0" aria-hidden>
                              •
                            </span>
                            {editable ? (
                              <div className="flex items-start gap-[4px]">
                                <AutoTextarea
                                  value={bullet}
                                  onChange={(v) =>
                                    updateSection(sIdx, (s) => {
                                      const it = s.items?.[iIdx];
                                      if (it) it.bullets[bIdx] = v;
                                    })
                                  }
                                  ariaLabel="Bullet text"
                                  placeholder="What you did or delivered"
                                  className={skin.bulletClass}
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateSection(sIdx, (s) => {
                                      const it = s.items?.[iIdx];
                                      if (it) it.bullets.splice(bIdx, 1);
                                    })
                                  }
                                  aria-label="Remove bullet"
                                  className="shrink-0 rounded px-[4px] text-[11px] leading-[1.6] text-[#9aa1ab] hover:bg-[#f9e2df] hover:text-[#b3261e]"
                                >
                                  ×
                                </button>
                              </div>
                            ) : (
                              <span>{bullet}</span>
                            )}
                          </li>
                        ))}
                        {editable && (
                          <li className="list-none">
                            <button
                              type="button"
                              onClick={() =>
                                updateSection(sIdx, (s) => {
                                  const it = s.items?.[iIdx];
                                  if (it) it.bullets.push('');
                                })
                              }
                              className="rounded px-[5px] py-[1px] text-[11px] font-medium text-[#8a3510] hover:bg-[#f7e5da]"
                            >
                              + Add bullet
                            </button>
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
