import { Link, useLocation } from 'react-router-dom';
import { demoDraftId } from '@/lib/resume/store';
import { cn } from '@/lib/utils';

interface SiteHeaderProps {
  variant?: 'home' | 'studio';
}

export default function SiteHeader({ variant = 'home' }: SiteHeaderProps) {
  const dark = variant === 'home';
  const demo = useLocation().pathname.startsWith('/demos/');
  if (demo) return <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-5">
    {!['resume-showcase','private-resume'].includes(window.name) ? <Link to="/">← Draftline home</Link> : <strong>Draftline</strong>}
    {dark ? demoDraftId() && <Link to={`/demos/resume/edit?draft=${demoDraftId()}`}>Reopen draft →</Link> : <Link to="/demos/resume">New résumé</Link>}
  </header>;
  return (
    <header
      className={cn(
        'relative z-20 border-b',
        dark ? 'border-white/10 bg-transparent' : 'border-line bg-paper/90',
      )}
    >
      <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5 sm:px-8">
        <Link
          to="/"
          className={cn(
            'font-display text-[22px] font-semibold leading-none tracking-[-0.01em]',
            dark ? 'text-[#f5f2ea]' : 'text-ink',
          )}
          aria-label="Draftline home"
        >
          Draftline<span className={dark ? 'text-[#7dd3fc]' : 'text-[#c4501e]'}>.</span>
        </Link>

        {variant === 'home' ? (
          <nav
            className="hidden items-center gap-7 text-[14px] font-medium text-[#c5ccdb] md:flex"
            aria-label="Primary"
          >
            <a href="#how-it-works" className="hover:text-white">
              How it works
            </a>
            <a href="#samples" className="hover:text-white">
              Samples
            </a>
            <a href="#write" className="hover:text-white">
              Free preview
            </a>
          </nav>
        ) : (
          <span className="text-[13px] font-medium text-[#66707d]">
            Free preview &amp; editing · per-draft PDF export
          </span>
        )}

        <div className="flex items-center gap-3">
          {variant === 'studio' && (
            <Link to="/" className="btn-ghost !min-h-[36px] text-[13px]">
              Start over
            </Link>
          )}
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-3 py-1 text-[12px] font-semibold',
              dark
                ? 'border-white/20 text-[#dfe5f2]'
                : 'border-line-strong text-[#3a4350]',
            )}
          >
            PDF export
          </span>
        </div>
      </div>
    </header>
  );
}
