import { useEffect, useRef, useState } from 'react';
import { Layout, SampleResume } from '@/lib/resume/types';
import { SAMPLE_DISCLAIMER } from '@/lib/resume/samples';
import { cn } from '@/lib/utils';

const BASE_WIDTH = 794;
const BASE_HEIGHT = 1123;
const PAD = 50;

const SERIF = 'Georgia, "Times New Roman", "Songti SC", serif';
const SANS = '"Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const INK = '#1c2430';
const MUTED = '#56616f';
const ACCENT = '#c4501e';
const RULE = '#d5cec1';
const SOFT = '#f5f1e8';

function SectionLabel({ children, accent = false }: { children: string; accent?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 5px 0' }}>
      <span
        style={{
          fontSize: 11.5,
          fontWeight: 700,
          letterSpacing: '0.16em',
          textTransform: 'uppercase',
          color: accent ? ACCENT : INK,
          whiteSpace: 'nowrap',
        }}
      >
        {children}
      </span>
      <span style={{ flex: 1, height: 1, background: RULE }} />
    </div>
  );
}

function Portrait({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading="eager"
      decoding="sync"
      style={{
        width,
        height,
        objectFit: 'cover',
        objectPosition: 'center',
        borderRadius: 2,
        border: `1px solid ${RULE}`,
        flexShrink: 0,
        display: 'block',
      }}
    />
  );
}

function SheetFooter({ dark = false }: { dark?: boolean }) {
  return (
    <p
      style={{
        margin: '16px 0 0 0',
        paddingTop: 7,
        borderTop: `1px solid ${dark ? '#3a4350' : RULE}`,
        fontFamily: SANS,
        fontSize: 10.5,
        letterSpacing: '0.1em',
        textTransform: 'uppercase',
        color: dark ? '#8d97a8' : '#7b8494',
      }}
    >
      {SAMPLE_DISCLAIMER}
    </p>
  );
}

function Classic({ r, portrait }: { r: SampleResume; portrait: string }) {
  return (
    <div style={{ fontFamily: SERIF, color: INK, fontSize: 14, lineHeight: 1.46 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <Portrait src={portrait} alt={`Portrait of ${r.name}`} width={96} height={118} />
        </div>
        <h2 style={{ fontSize: 31, fontWeight: 700, lineHeight: 1.08, margin: '10px 0 0 0', letterSpacing: '0.01em' }}>
          {r.name}
        </h2>
        <p style={{ fontSize: 14.5, fontStyle: 'italic', color: MUTED, margin: '3px 0 0 0' }}>{r.headline}</p>
      </div>

      <div style={{ height: 1.5, background: INK, marginTop: 12 }} />

      <div style={{ marginTop: 12 }}>
        <SectionLabel>Professional summary</SectionLabel>
        <p style={{ margin: 0 }}>{r.summary}</p>
      </div>

      <div style={{ marginTop: 12 }}>
        <SectionLabel>Career experience</SectionLabel>
        {r.experience.map((exp, i) => (
          <div key={i} style={{ marginTop: i === 0 ? 0 : 7 }}>
            <p style={{ margin: 0 }}>
              <b>{exp.org}</b>
              <span style={{ color: MUTED }}> | </span>
              <i>{exp.role}</i>
              {exp.meta ? <span style={{ color: MUTED }}>, {exp.meta}</span> : null}
            </p>
            <p style={{ margin: '1px 0 0 0' }}>{exp.text}</p>
          </div>
        ))}
      </div>

      <div style={{ marginTop: 12 }}>
        <SectionLabel>Education</SectionLabel>
        {r.education.map((edu, i) => (
          <p key={i} style={{ margin: i === 0 ? 0 : '4px 0 0 0' }}>
            <b>{edu.institution}</b>
            <span style={{ color: MUTED }}> — </span>
            {edu.detail}
          </p>
        ))}
      </div>

      <div style={{ marginTop: 12 }}>
        <SectionLabel>Selected achievements and milestones</SectionLabel>
        {r.achievements.map((a, i) => (
          <p key={i} style={{ margin: i === 0 ? 0 : '4px 0 0 0', paddingLeft: 14, textIndent: -14 }}>
            <b>{a.date}</b>
            <span style={{ color: MUTED }}> · </span>
            <i>{a.title}.</i> {a.text}
          </p>
        ))}
      </div>

      <SheetFooter />
    </div>
  );
}

function Modern({ r, portrait }: { r: SampleResume; portrait: string }) {
  return (
    <div style={{ fontFamily: SANS, color: INK, fontSize: 14, lineHeight: 1.46 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 20,
          paddingBottom: 12,
          borderBottom: `2px solid ${ACCENT}`,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h2 style={{ fontSize: 33, fontWeight: 700, lineHeight: 1.06, margin: 0, letterSpacing: '-0.02em' }}>
            {r.name}
          </h2>
          <p style={{ fontSize: 14.5, fontWeight: 600, color: ACCENT, margin: '4px 0 0 0' }}>{r.headline}</p>
          <p style={{ margin: '9px 0 0 0' }}>{r.summary}</p>
        </div>
        <Portrait src={portrait} alt={`Portrait of ${r.name}`} width={98} height={122} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '230px minmax(0, 1fr)', gap: 22, marginTop: 14 }}>
        <aside style={{ background: SOFT, borderRadius: 4, padding: '14px 14px 12px 14px' }}>
          <SectionLabel>Education</SectionLabel>
          {r.education.map((edu, i) => (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 7 }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 13.5, lineHeight: 1.3 }}>{edu.institution}</p>
              <p style={{ margin: '1px 0 0 0', fontSize: 13.5, lineHeight: 1.35, color: MUTED }}>{edu.detail}</p>
            </div>
          ))}
          <p style={{ margin: '14px 0 0 0' }}>
            <SectionLabel>Selected achievements</SectionLabel>
          </p>
          {r.achievements.map((a, i) => (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 8 }}>
              <p style={{ margin: 0, fontSize: 12.5, fontWeight: 700, color: ACCENT, letterSpacing: '0.04em' }}>
                {a.date}
              </p>
              <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, lineHeight: 1.3 }}>{a.title}</p>
              <p style={{ margin: '1px 0 0 0', fontSize: 13.5, lineHeight: 1.38, color: MUTED }}>{a.text}</p>
            </div>
          ))}
        </aside>

        <div>
          <SectionLabel>Career experience</SectionLabel>
          {r.experience.map((exp, i) => (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 10 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                <p style={{ margin: 0, fontWeight: 700, fontSize: 14.5 }}>{exp.org}</p>
                {exp.meta ? (
                  <span style={{ fontSize: 12.5, color: MUTED, whiteSpace: 'nowrap', flexShrink: 0 }}>{exp.meta}</span>
                ) : null}
              </div>
              <p style={{ margin: 0, fontSize: 13.8, fontWeight: 600, color: '#3a4350' }}>{exp.role}</p>
              <p style={{ margin: '2px 0 0 0' }}>{exp.text}</p>
            </div>
          ))}
        </div>
      </div>

      <SheetFooter />
    </div>
  );
}

function Editorial({ r, portrait }: { r: SampleResume; portrait: string }) {
  const milestone = r.achievements[r.achievements.length - 1];
  const earlier = r.achievements.slice(0, -1);
  return (
    <div style={{ fontFamily: SERIF, color: INK, fontSize: 14, lineHeight: 1.44 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20 }}>
        <div style={{ minWidth: 0 }}>
          <p
            style={{
              margin: 0,
              fontFamily: SANS,
              fontSize: 11.5,
              fontWeight: 700,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: ACCENT,
            }}
          >
            {r.headline}
          </p>
          <h2 style={{ fontSize: 46, fontWeight: 700, lineHeight: 1.0, margin: '6px 0 0 0', letterSpacing: '-0.02em' }}>
            {r.name}
          </h2>
        </div>
        <Portrait src={portrait} alt={`Portrait of ${r.name}`} width={102} height={126} />
      </div>

      <div style={{ height: 2, background: INK, marginTop: 12 }} />

      <p style={{ fontSize: 15.2, lineHeight: 1.5, margin: '12px 0 0 0' }}>{r.summary}</p>

      {milestone && (
        <div
          style={{
            marginTop: 12,
            background: '#f9f1e8',
            border: `1px solid ${RULE}`,
            padding: '10px 15px 11px 15px',
          }}
        >
          <p
            style={{
              margin: 0,
              fontFamily: SANS,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: ACCENT,
            }}
          >
            Milestone
          </p>
          <p style={{ margin: '3px 0 0 0', fontSize: 15.5, fontWeight: 700 }}>
            {milestone.date} · {milestone.title}
          </p>
          <p style={{ margin: '2px 0 0 0' }}>{milestone.text}</p>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1.08fr 0.92fr', gap: 24, marginTop: 14 }}>
        <div>
          <SectionLabel accent>Career experience</SectionLabel>
          {r.experience.map((exp, i) => (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 8 }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 14.5 }}>{exp.org}</p>
              <p style={{ margin: 0, fontStyle: 'italic', color: '#3a4350', fontSize: 13.8 }}>
                {exp.role}
                {exp.meta ? <span style={{ fontStyle: 'normal', color: MUTED }}> · {exp.meta}</span> : null}
              </p>
              <p style={{ margin: '1px 0 0 0' }}>{exp.text}</p>
            </div>
          ))}
        </div>

        <div>
          <SectionLabel accent>Education</SectionLabel>
          {r.education.map((edu, i) => (
            <div key={i} style={{ marginTop: i === 0 ? 0 : 7 }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>{edu.institution}</p>
              <p style={{ margin: 0, fontSize: 13.8, color: MUTED, lineHeight: 1.38 }}>{edu.detail}</p>
            </div>
          ))}

          {earlier.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <SectionLabel accent>More milestones</SectionLabel>
              {earlier.map((a, i) => (
                <div key={i} style={{ marginTop: i === 0 ? 0 : 8 }}>
                  <p style={{ margin: 0, fontWeight: 700, fontSize: 14 }}>
                    <span style={{ color: ACCENT }}>{a.date}</span> · {a.title}
                  </p>
                  <p style={{ margin: '1px 0 0 0', fontSize: 13.8, lineHeight: 1.4 }}>{a.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <SheetFooter />
    </div>
  );
}

interface SampleSheetProps {
  resume: SampleResume;
  layout: Layout;
  portrait: string;
  className?: string;
}

export default function SampleSheet({ resume, layout, portrait, className }: SampleSheetProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth || 320);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const scale = width / BASE_WIDTH;
  const height = width * (BASE_HEIGHT / BASE_WIDTH);

  return (
    <div ref={outerRef} className={cn('relative w-full', className)} style={{ height }}>
      <div
        className="overflow-hidden bg-white shadow-[0_22px_44px_-24px_rgba(28,36,48,0.30)] ring-1 ring-[#e4ded2]"
        style={{
          width: BASE_WIDTH,
          height: BASE_HEIGHT,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          position: 'absolute',
          top: 0,
          left: 0,
        }}
      >
        <div style={{ padding: PAD, height: BASE_HEIGHT, boxSizing: 'border-box' }}>
          {layout === 'classic' ? (
            <Classic r={resume} portrait={portrait} />
          ) : layout === 'modern' ? (
            <Modern r={resume} portrait={portrait} />
          ) : (
            <Editorial r={resume} portrait={portrait} />
          )}
        </div>
      </div>
    </div>
  );
}
