# DESIGN.md — Draftline (AI résumé builder)

## Direction & Layout

Draftline turns a person's rough notes into one refined, editable one-page résumé. The mood is **quiet editorial stationery**: warm cream paper, deep ink text, and a single burnt-orange accent. It should feel like a well-set document on a writing desk — calm, literate, and confident — never like a dark SaaS dashboard, a glassmorphic gradient grid, or a generic template marketplace.

**Defining visual idea (first screen):** the writing desk. A large serif headline sits left-aligned above a generous cream "sheet" textarea that looks placed on the page rather than boxed in a form; directly beneath it, the gallery shows six *real* résumé layouts rendered live, each on its own miniature sheet. One concrete visual reference was generated and inspected (`homepage-reference.png`): left-aligned serif headline, centered multiline input card with "Try an example" on the left and the burnt-orange "Generate résumé" button on the right, a small informational strip below, then a three-column gallery of miniature résumé sheets.

**Composition:** max content width 1120px, 12-column grid with 24px gutters. Hero: headline and lead copy occupy columns 1–8; a small "How it works" numbered note occupies columns 9–12 (desktop only); the notes sheet spans columns 1–11. Hero → gallery spacing 96px desktop / 56px mobile; between gallery rows 28px. Gallery is 3 columns ≥1024px, 2 columns 640–1023px, 1 column <640px. The studio (preview & edit) is a two-column workspace: a 340px sticky control rail on the left (≥1024px) and the sheet canvas on the right; below 1024px the rail stacks above the canvas. Operational controls stay conventional and predictable while brand surfaces carry the editorial identity.

**Do / Don't**
- Do keep the page background cream (#FAF7F2) and the sheet pure white with a hairline warm border.
- Do use Fraunces for display/wordmark and Public Sans for UI; keep the résumé sheets in serif (Classic), grotesque sans (Modern) and high-contrast serif (Editorial) so the three layouts read as genuinely different documents.
- Do let the burnt-orange accent appear only on the primary button, active state markers, small labels, and the Modern layout's rule.
- Don't use portraits, signatures, company logos, campaign imagery, or official seals in any sample; don't use stock photography in the gallery — thumbnails are the live layouts.
- Don't use gradient text, glowing borders, glass blur, dark navy/purple hero gradients, or left-bordered accent cards.
- Don't make primary content depend on scroll or animation to become visible.

**Breakpoints:** mobile <640px (single column, 20px side padding, headline ~2.5rem, sheet scaled to viewport, sticky bottom action bar in studio); tablet 640–1023px (two-column gallery, stacked studio); desktop ≥1024px (three-column gallery, sticky side rail).

## Tokens

**Colors**
- `--paper` #FAF7F2 (page background); `--surface` #FFFFFF (cards, sheets); `--paper-deep` #F3EEE4 (canvas behind sheets, subtle fills).
- `--ink` #1C2430 (headlines, primary text, résumé body); `--ink-soft` #3A4350; `--muted` #66707D (captions, meta); `--line` #E4DED2; `--line-strong` #CFC7B8.
- `--accent` #C4501E; `--accent-hover` #A63F14; `--accent-soft` #F7E5DA; `--accent-ink` #8A3510.
- Status: `--ok` #2F6B4F / `--ok-soft` #E4F0E9; `--warn` #8F5410 / `--warn-soft` #F9EBD6; `--err` #B3261E / `--err-soft` #F9E2DF.
- Focus ring: 2px solid #C4501E with 2px offset. No dark theme in this release.

**Typography**
- Display: `"Fraunces", Georgia, "Times New Roman", serif` — weights 500/600, optical softness. H1: clamp(2.5rem, 5.2vw, 4.25rem) / 600 / 1.04 / -0.02em. H2: clamp(1.7rem, 2.9vw, 2.35rem) / 600 / 1.12. H3: 1.125rem / 600.
- UI/body: `"Public Sans", system-ui, -apple-system, "Segoe UI", sans-serif`. Body 16px/1.6 (400); lead 18px/1.6 (400, muted); button 15px/1 (600); label 11.5px / 0.14em uppercase / 600 (accent-ink or muted).
- Résumé sheet type is authored in px against an A4 canvas of 794×1123px (CSS) matching the 595×842pt PDF: Classic serif 10.2pt equivalent, Modern sans 9.6pt, Editorial serif 9.8pt with 27pt name; all scaled together via transform for thumbnails and mobile.

**Spacing & shapes**
- Scale: 4, 8, 12, 16, 20, 24, 32, 48, 64, 96. Radii: buttons 10px, textarea/cards 16px, sheets 2px, chips/pills 999px, inline inputs 8px. Icon buttons are rounded (10px), not circular. Shape language: crisp rectangles with soft corners on UI; paper sheets stay square-cornered.

**Elevation & depth**
- Cards: 1px solid var(--line), shadow `0 1px 2px rgba(28,36,48,.05)`. Sheet: 1px solid var(--line), shadow `0 22px 44px -24px rgba(28,36,48,.30)`. Sticky studio rail and mobile bar: `0 -1px 0 var(--line)` or top border only. No blur/glass.

## Shared Patterns & States

- **Primary button** (`Generate résumé`, `Download PDF`): accent bg, white text, radius 10px, padding 12px 20px, min-height 44px; hover accent-hover + translateY(-1px); active translateY(0); disabled 45% opacity with not-allowed; loading replaces label with spinner + "Generating…/Starting checkout…".
- **Secondary button** (`Use layout`, `Preview sample`, `Check again`): white bg, 1px line-strong border, ink text; hover paper-deep bg. **Ghost/link**: underline offset 3px, accent-ink, min tap 44px height.
- **Notes sheet**: white card radius 16px, 1px line border, inner textarea 18px/1.6, min-height 168px, no inner border, focus-within ring accent; footer row inside card holds "Try an example" (ghost) and primary button; counter "0 / 6000" in muted 12px appears past 4000 chars.
- **Layout segmented control** (hero + studio): three pills + "Compare all" option; selected pill uses ink bg with white text; unselected uses transparent with line border. Selecting changes preview only, never notes.
- **Sample card**: white card radius 16px; top region `--paper-deep` canvas with scaled live sheet thumbnail and a small layout chip ("Modern"); body has person name (serif 1.25rem), role label, focus line, and two actions (`Preview sample` secondary, `Use layout` primary-on-white outline-style with accent border when active = "Layout selected"). Hover lifts 2px. All six render on initial load.
- **Sample preview dialog**: modal sheet (read-only) with persistent banner text "Public biography sample · Unofficial and not endorsed", the rendered layout at readable scale, source links listed below, and a close button. Never editable, never enters checkout.
- **Studio status chip**: "Saved" with green dot, "Saving…" muted pulsing (no pulse under reduced motion), "Not saved — retry" error chip with retry.
- **Overflow banner**: warn-soft bg, warn text, lists the longest sections and tells the user to shorten before checkout; appears above the sheet and inside the rail. Export errors shown in err-soft banner.
- **Questions card**: max 3 numbered questions, each with a label and textarea; submit primary "Build my résumé"; loading disables duplicate submit; error keeps answers.
- **Payment states**: paid chip "PDF unlocked" (ok-soft); pending card "Payment pending" with "Check again"; canceled notice returns to the same editable draft; checkout button always shows the configured amount ("Download PDF · $5 USD").
- **Motion**: 160–220ms ease-out for hover, 240ms fade/slide for dialogs and banners. All decorative motion disabled under `prefers-reduced-motion: reduce`; content is always visible without animation.
- **Accessibility**: min 44px tap targets; focus-visible ring; inline editable fields use `role="textbox"` with `aria-label` and are keyboard accessible (Tab to focus, Esc/Enter to commit); dialogs trap focus and close on Esc; color contrast ≥4.5:1 for text; error text pairs with a clear message, not color alone.

## Media

Real photography is not essential for this product: it is a document tool, and the most honest imagery is the documents themselves. Gallery thumbnails and sample previews are live-rendered versions of the three résumé layouts (no stock imagery). The generated homepage reference was used only to set composition, palette, and typographic hierarchy and is not shipped in the page. No portraits, signatures, logos, or official seals appear anywhere. Abstract gradients and decorative SVG imagery are not used; small inline line icons (arrows, check, lock, trash) come from lucide-react at 16–18px, 1.75 stroke.
