import { Link } from 'react-router-dom';

interface SiteHeaderProps {
  variant?: 'home' | 'studio';
}

export default function SiteHeader({ variant = 'home' }: SiteHeaderProps) {
  return (
    <header className="border-b border-line bg-paper/90">
      <div className="mx-auto flex h-16 w-full max-w-[1120px] items-center justify-between px-5 sm:px-8">
        <Link
          to="/"
          className="font-display text-[22px] font-semibold leading-none tracking-[-0.01em] text-ink"
          aria-label="Draftline home"
        >
          Draftline<span className="text-[#c4501e]">.</span>
        </Link>

        {variant === 'home' ? (
          <nav className="hidden items-center gap-7 text-[14px] font-medium text-[#3a4350] md:flex" aria-label="Primary">
            <a href="#how-it-works" className="hover:text-ink">
              How it works
            </a>
            <a href="#samples" className="hover:text-ink">
              Samples
            </a>
            <a href="#write" className="hover:text-ink">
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
          <span className="inline-flex items-center rounded-full border border-line-strong px-3 py-1 text-[12px] font-semibold text-[#3a4350]">
            PDF export
          </span>
        </div>
      </div>
    </header>
  );
}
