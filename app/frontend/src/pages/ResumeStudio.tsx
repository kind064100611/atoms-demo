import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import SiteHeader from '@/components/resume/SiteHeader';
import ResumeSheet from '@/components/resume/ResumeSheet';
import {
  answerQuestions,
  createCheckout,
  deleteDraft,
  errorDetail,
  ensureDemoBrowser,
  exportPdf,
  fetchConfig,
  loadDraft,
  saveDraft,
  verifyPayment,
} from '@/lib/resume/api';
import { clearActiveDraft, readActiveDraft } from '@/lib/resume/store';
import {
  ContactInfo,
  DraftState,
  EMPTY_CONTACT,
  LAYOUTS,
  LAYOUT_LABELS,
  Layout,
  ResumeConfig,
  ResumeDoc,
  ResumeSection,
  normalizeContact,
} from '@/lib/resume/types';
import { client } from '@/lib/api';
import { cn } from '@/lib/utils';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

function formatExpiry(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function ResumeStudio() {
  const navigate = useNavigate();
  const location = useLocation();
  const query = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const draftId = Number(query.get('draft') || 0);
  const sessionId = query.get('session_id') || '';
  const checkoutFlag = query.get('checkout') || '';

  const [token, setToken] = useState('');
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [config, setConfig] = useState<ResumeConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [resume, setResume] = useState<ResumeDoc | null>(null);
  const [contact, setContact] = useState<ContactInfo>(EMPTY_CONTACT);
  const [saveState, setSaveState] = useState<SaveState>('idle');

  const [answers, setAnswers] = useState<string[]>([]);
  const [answering, setAnswering] = useState(false);
  const [answerError, setAnswerError] = useState('');

  const [overflow, setOverflow] = useState<Record<string, boolean>>({});
  const [exportLayout, setExportLayout] = useState<Layout>('classic');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [canceledNotice, setCanceledNotice] = useState(checkoutFlag === 'cancel');

  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const saveTimer = useRef<number | null>(null);
  const latestRef = useRef<{ resume: ResumeDoc | null; contact: ContactInfo }>({ resume: null, contact: EMPTY_CONTACT });
  const verifiedOnce = useRef(false);
  const saves = useRef(Promise.resolve());
  const pending = useRef<{ key: string; id: string } | null>(null);
  const [lastFile, setLastFile] = useState<{ blob: Blob; layout: Layout; draftId: number } | null>(null);
  const demo = config?.export_mode === 'free_demo';
  const paidMode = config?.export_mode === 'paid';
  const exhausted = demo && config.remaining === 0;
  const refreshConfig = useCallback(async () => {
    const result = await fetchConfig();
    setConfig(result);
  }, []);

  const applyDraft = useCallback((next: DraftState) => {
    setDraft(next);
    setResume(next.resume);
    setContact(normalizeContact(next.contact));
    setExportLayout((prev) => {
      if (next.layouts.length === 1) return next.layouts[0];
      return next.layouts.includes(prev) ? prev : next.layouts[0];
    });
    latestRef.current = { resume: next.resume, contact: normalizeContact(next.contact) };
  }, []);

  // Initial load: restore the active draft using the browser-held token.
  useEffect(() => {
    let cancelled = false;
    if (!draftId) {
      setLoading(false);
      setLoadError('No draft was specified. Start by pasting your notes on the home page.');
      return;
    }
    const storedToken = readActiveDraft(draftId);
    if (!storedToken) {
      setLoading(false);
      setLoadError('This draft is not available in this browser session. Start a new draft from the home page.');
      return;
    }
    setToken(storedToken);
    (async () => {
      try {
        const data = await loadDraft(draftId, storedToken);
        if (cancelled) return;
        applyDraft(data);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setLoadError(errorDetail(e, 'We could not restore this draft. It may have expired or been deleted.'));
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draftId, applyDraft]);

  useEffect(() => {
    void refreshConfig();
    const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('draftline:exports') : null;
    if (channel) channel.onmessage = refreshConfig;
    window.addEventListener('focus', refreshConfig);
    return () => {
      channel?.close();
      window.removeEventListener('focus', refreshConfig);
    };
  }, [refreshConfig]);

  // Verify payment when returning from Stripe checkout.
  const runVerify = useCallback(
    async (silent = false) => {
      if (!draftId || !token || !sessionId) return;
      setVerifying(true);
      if (!silent) setVerifyNote('');
      try {
        const result = await verifyPayment(draftId, token, sessionId);
        if (result.entitlement) {
          setDraft((prev) => (prev ? { ...prev, paid: true } : prev));
          setVerifyNote('');
        } else if (result.status === 'pending') {
          setVerifyNote('Payment is still being confirmed. This page will show the unlock as soon as Stripe confirms it.');
        } else {
          setVerifyNote('We could not confirm a payment for this draft yet. If you completed checkout, try again in a moment.');
        }
      } catch (e) {
        if (!silent) {
          setVerifyNote(errorDetail(e, 'Payment verification is temporarily unavailable. Please try again.'));
        }
      } finally {
        setVerifying(false);
      }
    },
    [draftId, token, sessionId],
  );

  useEffect(() => {
    if (!paidMode || !draft || !token || !sessionId || checkoutFlag !== 'success') return;
    if (draft.paid) return;
    if (verifiedOnce.current) return;
    verifiedOnce.current = true;
    void runVerify();
  }, [draft, token, sessionId, checkoutFlag, runVerify, paidMode]);

  // Poll once after a pending verification note appears.
  useEffect(() => {
    if (!paidMode || !verifyNote || draft?.paid || !sessionId) return;
    const timer = window.setTimeout(() => {
      void runVerify(true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [verifyNote, draft?.paid, sessionId, runVerify, paidMode]);

  const persist = useCallback(
    async (patch: { resume?: ResumeDoc; contact?: ContactInfo; selected_layout?: Layout | 'all' }) => {
      if (!draftId || !token) return;
      setSaveState('saving');
      const save = saves.current.then(async () => { await saveDraft(draftId, token, patch); });
      saves.current = save.catch(() => undefined);
      try {
        await save;
        setSaveState('saved');
        return true;
      } catch {
        setSaveState('error');
        return false;
      }
    },
    [draftId, token],
  );

  const scheduleSave = useCallback(() => {
    setSaveState('saving');
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const { resume: latestResume, contact: latestContact } = latestRef.current;
      if (latestResume) {
        void persist({ resume: latestResume, contact: latestContact });
      }
    }, 700);
  }, [persist]);

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  const handleResumeChange = (next: ResumeDoc) => {
    setResume(next);
    latestRef.current = { ...latestRef.current, resume: next };
    setExportError('');
    scheduleSave();
  };

  const handleContactChange = (key: keyof ContactInfo, value: string) => {
    const next = { ...contact, [key]: value };
    setContact(next);
    latestRef.current = { ...latestRef.current, contact: next };
    scheduleSave();
  };

  const layouts: Layout[] = draft?.layouts?.length ? draft.layouts : ['classic', 'modern', 'editorial'];

  const handleSubmitAnswers = async () => {
    if (!draft || !token) return;
    const payload = draft.questions
      .map((question, index) => ({ question, answer: (answers[index] || '').trim() }))
      .filter((item) => item.answer.length > 0);
    if (payload.length === 0) {
      setAnswerError('Answer at least one question so we have something to work with.');
      return;
    }
    if (answering) return;
    setAnswering(true);
    setAnswerError('');
    try {
      const updated = await answerQuestions(draft.draft_id, token, payload);
      applyDraft(updated);
      setAnswers([]);
    } catch (e) {
      setAnswerError(errorDetail(e, 'We could not build the résumé yet. Your answers are kept — please try again.'));
    } finally {
      setAnswering(false);
    }
  };

  const triggerDownload = (blob: Blob, layout: Layout) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeName = (resume?.name || 'resume')
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/\s+/g, '-')
      .toLowerCase();
    anchor.href = url;
    anchor.download = `${safeName || 'resume'}-${layout}.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleExport = async (layout: Layout) => {
    if (!draft || !token) return;
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const blob = await exportPdf(draft.draft_id, token, layout);
      triggerDownload(blob, layout);
    } catch (e) {
      setExportError(
        errorDetail(
          e,
          'We could not create the PDF right now. You have not been charged again — please retry.',
        ),
      );
    } finally {
      setExporting(false);
    }
  };

  const handleFreeExport = async () => {
    if (!draft || !token || exporting || !demo) return;
    const { resume: latest, contact: details } = latestRef.current;
    if (!latest) return;
    const key = JSON.stringify([draftId, exportLayout, latest, details]);
    setExporting(true);
    setExportError('');
    try {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      if (!await persist({ resume: latest, contact: details })) {
        throw new Error('Your changes could not be saved. Please retry before downloading.');
      }
      await ensureDemoBrowser();
      if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
      const blob = await exportPdf(draftId, token, exportLayout, pending.current.id);
      pending.current = null;
      setLastFile({ blob, layout: exportLayout, draftId });
      triggerDownload(blob, exportLayout);
      if (typeof BroadcastChannel === 'function') {
        const channel = new BroadcastChannel('draftline:exports');
        channel.postMessage('refresh');
        channel.close();
      }
    } catch (error) {
      const err = error as { data?: unknown; response?: { data?: unknown } };
      const body = err?.response?.data ?? err?.data;
      const detail = body instanceof Blob ? await body.text().then(JSON.parse).catch(() => null) : null;
      setExportError(detail?.detail || errorDetail(error, 'Could not prepare your PDF. Please try again.'));
    } finally {
      await refreshConfig();
      setExporting(false);
    }
  };

  const handleDownloadClick = async () => {
    if (!draft || !token) return;
    if (demo) return handleFreeExport();
    if (!paidMode) return refreshConfig();
    if (draft.paid) {
      await handleExport(exportLayout);
      return;
    }
    if (checkoutLoading) return;
    setCheckoutLoading(true);
    setCheckoutError('');
    setCanceledNotice(false);
    try {
      const session = await createCheckout(draft.draft_id, token);
      if (session.already_paid) {
        setDraft((prev) => (prev ? { ...prev, paid: true } : prev));
        await handleExport(exportLayout);
        return;
      }
      if (!session.url) {
        throw new Error('Checkout link was not returned.');
      }
      // Flush any pending edits before leaving the page.
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      const { resume: latestResume, contact: latestContact } = latestRef.current;
      if (latestResume) {
        try {
          await saveDraft(draft.draft_id, token, { resume: latestResume, contact: latestContact });
        } catch {
          /* continue to checkout; draft remains editable on return */
        }
      }
      client.utils.openUrl(session.url);
    } catch (e) {
      setCheckoutError(errorDetail(e, 'We could not start checkout right now. Please try again.'));
      setCheckoutLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || !token || deleting) return;
    setDeleting(true);
    try {
      await deleteDraft(draft.draft_id, token);
      clearActiveDraft();
      navigate('/');
    } catch (e) {
      setDeleting(false);
      setExportError(errorDetail(e, 'We could not delete this draft. Please try again.'));
      setDeleteOpen(false);
    }
  };

  const overflowSections = useMemo(() => {
    if (!resume) return [];
    const names: Array<{ name: string; weight: number }> = [];
    resume.sections.forEach((section: ResumeSection) => {
      let weight = section.title.length;
      if (section.kind === 'skills') {
        weight += (section.skills || []).join(', ').length;
      } else {
        (section.items || []).forEach((item) => {
          weight += item.title.length + item.subtitle.length + item.meta.length;
          item.bullets.forEach((b) => (weight += b.length));
        });
      }
      names.push({ name: section.title || 'Untitled section', weight });
    });
    names.sort((a, b) => b.weight - a.weight);
    return names.slice(0, 2).map((n) => n.name);
  }, [resume]);

  if (loading) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <SiteHeader variant="studio" />
        <div className="mx-auto flex max-w-[1120px] items-center gap-3 px-5 py-24 text-[15px] text-[#66707d] sm:px-8">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          Restoring your draft…
        </div>
      </div>
    );
  }

  if (loadError || !draft) {
    return (
      <div className="min-h-screen bg-paper text-ink">
        <SiteHeader variant="studio" />
        <div className="mx-auto w-full max-w-[640px] px-5 py-20 sm:px-8">
          <div className="card-paper p-7">
            <h1 className="font-display text-[28px] font-semibold text-ink">Draft unavailable</h1>
            <p className="mt-3 text-[15px] leading-[1.6] text-[#66707d]">
              {loadError || 'We could not find this draft.'}
            </p>
            <Link to="/" className="btn-primary mt-6 inline-flex">
              Write a new résumé
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isQuestions = draft.status === 'needs_questions';
  const hasOverflow = layouts.some((layout) => overflow[layout]);
  const showPaid = paidMode && draft.paid;
  const exhaustedText = "You've used all 10 free downloads in this browser. Paid downloads aren't available yet.";
  const downloadLabel = !config ? 'Checking downloads…' : !paidMode && !demo ? 'Retry download settings' : demo || showPaid ? 'Download PDF' : `Download PDF · ${config.price_display}`;
  const busy = checkoutLoading || exporting || !config || (exhausted && !pending.current);
  const expiryText = formatExpiry(draft.expires_at);
  const ttlHours = config?.draft_ttl_hours ?? 24;
  const priceDisplay = config?.price_display ?? '$5 USD';

  return (
    <div className="min-h-screen bg-paper text-ink">
      <SiteHeader variant="studio" />

      <div className="mx-auto w-full max-w-[1120px] px-5 pb-28 pt-8 sm:px-8 lg:pb-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">{isQuestions ? 'A few quick questions' : 'Live preview & editor'}</p>
            <h1 className="font-display mt-2 text-[clamp(1.9rem,3.4vw,2.6rem)] font-semibold leading-[1.1] text-ink">
              {isQuestions ? 'Tell us a little more.' : resume?.name ? `${resume.name || 'Your'} résumé` : 'Your résumé'}
            </h1>
          </div>
          {!isQuestions && (
            <div className="flex items-center gap-2 text-[13px]">
              {saveState === 'saving' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f3eee4] px-3 py-1.5 font-medium text-[#66707d]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Saving…
                </span>
              )}
              {saveState === 'saved' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e4f0e9] px-3 py-1.5 font-medium text-[#2f6b4f]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Saved
                </span>
              )}
              {saveState === 'error' && (
                <button
                  type="button"
                  onClick={() => {
                    const { resume: latestResume, contact: latestContact } = latestRef.current;
                    if (latestResume) void persist({ resume: latestResume, contact: latestContact });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#f9e2df] px-3 py-1.5 font-medium text-[#8f1d17]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Not saved — retry
                </button>
              )}
            </div>
          )}
        </div>

        {paidMode && canceledNotice && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-[#ecd3b6] bg-[#f9ebd6] px-4 py-3 text-[14px] text-[#8f5410]" role="status">
            <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span className="flex-1">
              Checkout was canceled — nothing was charged. Your draft is still here and editable; download whenever
              you're ready.
            </span>
            <button type="button" onClick={() => setCanceledNotice(false)} className="text-[13px] font-semibold underline underline-offset-2">
              Dismiss
            </button>
          </div>
        )}

        {paidMode && verifyNote && !showPaid && (
          <div className="mt-5 flex flex-col gap-2 rounded-xl border border-[#ecd3b6] bg-[#f9ebd6] px-4 py-3 text-[14px] text-[#8f5410] sm:flex-row sm:items-center" role="status">
            <span className="flex flex-1 items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {verifyNote}
            </span>
            <button
              type="button"
              onClick={() => void runVerify()}
              disabled={verifying}
              className="btn-secondary !min-h-[38px] self-start text-[13px] sm:self-auto"
            >
              {verifying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
              Check again
            </button>
          </div>
        )}

        {isQuestions ? (
          <div className="mt-8 max-w-[760px]">
            <div className="card-paper p-5 sm:p-7">
              <p className="text-[15px] leading-[1.65] text-[#3a4350]">
                Your notes are a good start. To write a useful one-page résumé without inventing anything, we need a
                little more detail. Answer what you can — everything is optional except at least one answer.
              </p>
              <ol className="mt-5 space-y-5">
                {draft.questions.map((question, index) => (
                  <li key={index}>
                    <label htmlFor={`answer-${index}`} className="flex gap-2 text-[15px] font-semibold leading-[1.5] text-ink">
                      <span className="font-display shrink-0 text-[#c4501e]">{index + 1}.</span>
                      <span>{question}</span>
                    </label>
                    <textarea
                      id={`answer-${index}`}
                      value={answers[index] || ''}
                      onChange={(e) => {
                        const next = [...answers];
                        next[index] = e.target.value.slice(0, 1200);
                        setAnswers(next);
                        if (answerError) setAnswerError('');
                      }}
                      rows={3}
                      maxLength={1200}
                      placeholder="Type what you remember — short phrases are fine."
                      className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-3.5 py-2.5 text-[15px] leading-[1.55] text-ink outline-none focus:border-transparent focus:ring-2 focus:ring-[#c4501e]/40"
                    />
                  </li>
                ))}
              </ol>

              {answerError && (
                <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-[#e9b9b3] bg-[#f9e2df] px-4 py-3 text-[14px] text-[#8f1d17]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span className="flex-1">{answerError}</span>
                </div>
              )}

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[13px] text-[#66707d]">
                  Nothing leaves this draft. Your notes are kept exactly as you wrote them.
                </p>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleSubmitAnswers()}
                  disabled={answering}
                >
                  {answering ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      Building your résumé…
                    </>
                  ) : (
                    'Build my résumé'
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:gap-10">
            {/* Rail */}
            <aside className="lg:sticky lg:top-6 lg:self-start">
              <div className="card-paper p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="eyebrow text-[#8a3510]">Export</p>
                    <p className="font-display mt-1 text-[22px] font-semibold leading-tight text-ink">
                      {showPaid ? 'PDF unlocked' : 'One-page PDF'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold',
                      showPaid ? 'bg-[#e4f0e9] text-[#2f6b4f]' : 'bg-[#f3eee4] text-[#66707d]',
                    )}
                  >
                    {demo ? <Download className="h-3.5 w-3.5" aria-hidden /> : showPaid ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}
                    {demo ? 'Free demo' : showPaid ? 'Paid' : 'Preview free'}
                  </span>
                </div>

                <p className="mt-3 text-[13.5px] leading-[1.55] text-[#66707d]">
                  {demo ? (exhausted ? exhaustedText : 'Your first 10 PDF downloads are free. No card required.') : !paidMode ? 'Preview and editing are free.' : showPaid
                    ? 'Payment verified for this draft. Re-download any available layout, including after later edits.'
                    : `Preview and editing are free. A single one-time payment of ${priceDisplay} unlocks every available layout for this draft, including later edits and repeat downloads.`}
                </p>

                {layouts.length > 1 && (
                  <div className="mt-4">
                    <p className="text-[12.5px] font-semibold text-[#3a4350]">Layout to download</p>
                    <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Layout to download">
                      {layouts.map((layout) => (
                        <button
                          key={layout}
                          type="button"
                          aria-pressed={exportLayout === layout}
                          onClick={() => setExportLayout(layout)}
                          className={cn('chip !min-h-[36px] !text-[13px]', exportLayout === layout && 'chip-active')}
                        >
                          {LAYOUT_LABELS[layout]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {hasOverflow && (
                  <div className="mt-4 rounded-xl border border-[#ecd3b6] bg-[#f9ebd6] px-3.5 py-3 text-[13px] leading-[1.5] text-[#8f5410]" role="status">
                    <p className="font-semibold">This résumé spills past one page.</p>
                    <p className="mt-1">
                      Shorten a few bullets{overflowSections.length ? ` in ${overflowSections.join(' or ')}` : ''} before
                      downloading so nothing gets clipped.
                    </p>
                  </div>
                )}

                {exportError && (!exhausted || pending.current) && (
                  <div className="mt-4 rounded-xl border border-[#e9b9b3] bg-[#f9e2df] px-3.5 py-3 text-[13px] leading-[1.5] text-[#8f1d17]" role="alert">
                    {exportError}
                    {showPaid && (
                      <button
                        type="button"
                        onClick={() => void handleExport(exportLayout)}
                        className="ml-2 font-semibold underline underline-offset-2"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}

                {checkoutError && (
                  <div className="mt-4 rounded-xl border border-[#e9b9b3] bg-[#f9e2df] px-3.5 py-3 text-[13px] leading-[1.5] text-[#8f1d17]" role="alert">
                    {checkoutError}
                  </div>
                )}

                {demo && config.remaining !== null && (
                  <p role="status" className="mt-4 text-[13px] font-semibold text-[#315e51]">
                    {config.remaining} of 10 remaining across drafts in this browser
                  </p>
                )}
                <button
                  type="button"
                  className="btn-primary mt-5 w-full"
                  onClick={() => void handleDownloadClick()}
                  disabled={busy}
                >
                  {checkoutLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      Starting checkout…
                    </>
                  ) : exporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      {demo ? 'Preparing your free PDF…' : 'Creating PDF…'}
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" aria-hidden />
                      {downloadLabel}
                    </>
                  )}
                </button>
                {demo && lastFile?.draftId === draftId && (
                  <button type="button" className="btn-ghost mt-2 w-full" onClick={() => triggerDownload(lastFile.blob, lastFile.layout)}>
                    Download again
                  </button>
                )}

                <p className="mt-2.5 text-[12px] leading-[1.5] text-[#66707d]">
                  {demo ? (lastFile ? 'Download again saves the last PDF without using another download.' : 'Each new PDF uses one download, even for the same draft.') : !paidMode ? (config ? 'Download settings are unavailable. Please retry.' : '') : showPaid
                    ? 'Verified payment. The PDF uses your latest saved text and selectable type.'
                    : `Test checkout via Stripe. You'll see the ${priceDisplay} amount before paying.`}
                </p>

                {expiryText && (
                  <p className="mt-3 flex items-start gap-1.5 border-t border-line pt-3 text-[12.5px] leading-[1.5] text-[#66707d]">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>
                      {paidMode ? 'Draft and unlock are' : 'Draft is'} kept for {ttlHours} hours (until {expiryText}) and only in this browser —
                      no cross-device recovery.
                    </span>
                  </p>
                )}
              </div>

              {/* Contact */}
              <div className="card-paper mt-5 p-5">
                <p className="eyebrow text-[#8a3510]">Contact details</p>
                <p className="mt-1 text-[13px] leading-[1.5] text-[#66707d]">
                  Optional. Shown on your résumé and PDF only — never sent to the AI.
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3">
                  {(
                    [
                      { key: 'email', label: 'Email', placeholder: 'you@example.com' },
                      { key: 'phone', label: 'Phone', placeholder: '+1 555 010 1234' },
                      { key: 'location', label: 'Location', placeholder: 'City, Country' },
                      { key: 'website', label: 'Website', placeholder: 'yourname.com' },
                    ] as Array<{ key: keyof ContactInfo; label: string; placeholder: string }>
                  ).map((field) => (
                    <label key={field.key} className="block">
                      <span className="text-[12.5px] font-semibold text-[#3a4350]">{field.label}</span>
                      <input
                        type="text"
                        value={contact[field.key]}
                        onChange={(e) => handleContactChange(field.key, e.target.value)}
                        placeholder={field.placeholder}
                        maxLength={field.key === 'email' ? 160 : 200}
                        className="field-input mt-1"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Notes + delete */}
              <div className="card-paper mt-5 p-5">
                <p className="eyebrow text-[#8a3510]">Your notes</p>
                <p className="mt-2 max-h-[140px] overflow-y-auto whitespace-pre-wrap text-[13px] leading-[1.55] text-[#66707d]">
                  {draft.notes}
                </p>
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="btn-secondary mt-4 w-full !justify-start border-[#e9b9b3] text-[#8f1d17] hover:bg-[#f9e2df]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                  Delete draft
                </button>
              </div>
            </aside>

            {/* Sheet canvas */}
            <section aria-label="Résumé preview and editor">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13.5px] text-[#66707d]">
                  Click any text or bullet to edit it directly. Changes apply to{' '}
                  {layouts.length > 1 ? 'all three layouts' : 'this layout'} and save automatically.
                </p>
              </div>

              {hasOverflow && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#ecd3b6] bg-[#f9ebd6] px-4 py-3 text-[13.5px] leading-[1.5] text-[#8f5410]" role="status">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>
                    One or more layouts run past a single page. Trim a few bullets
                    {overflowSections.length ? ` in ${overflowSections.join(' or ')}` : ''} so the PDF exports without
                    clipping.
                  </span>
                </div>
              )}

              {resume && (
                <div
                  className={cn(
                    'mt-4 grid gap-6',
                    layouts.length > 1 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1',
                  )}
                >
                  {layouts.map((layout) => (
                    <div key={layout}>
                      {layouts.length > 1 && (
                        <div className="mb-2 flex items-center justify-between">
                          <span className="inline-flex items-center gap-2">
                            <span className="font-display text-[17px] font-semibold text-ink">
                              {LAYOUT_LABELS[layout]}
                            </span>
                            {overflow[layout] && (
                              <span className="rounded-full bg-[#f9ebd6] px-2 py-0.5 text-[11px] font-semibold text-[#8f5410]">
                                Over one page
                              </span>
                            )}
                          </span>
                          {layouts.length === 1 && <span />}
                        </div>
                      )}
                      <div className="rounded-2xl bg-paper-deep p-3 sm:p-5">
                        <ResumeSheet
                          resume={resume}
                          contact={contact}
                          layout={layout}
                          editable
                          onChange={handleResumeChange}
                          onOverflow={(isOver) =>
                            setOverflow((prev) => (prev[layout] === isOver ? prev : { ...prev, [layout]: isOver }))
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {layouts.length === 1 && resume && (
                <p className="mt-3 text-[12.5px] text-[#66707d]">
                  Layout: <span className="font-semibold text-[#3a4350]">{LAYOUT_LABELS[layouts[0]]}</span> — chosen
                  when you started. Only this layout is rendered.
                </p>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Mobile sticky action bar */}
      {!isQuestions && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-5 py-3 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            className="btn-primary w-full"
            onClick={() => void handleDownloadClick()}
            disabled={busy}
          >
            {checkoutLoading || exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Download className="h-4 w-4" aria-hidden />
            )}
            {demo && exporting ? 'Preparing your free PDF…' : downloadLabel}
            {demo && !exporting && config.remaining !== null && ` · ${config.remaining} left`}
          </button>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c2430]/45 px-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) setDeleteOpen(false);
          }}
        >
          <div className="w-full max-w-[420px] rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <h2 id="delete-title" className="font-display text-[22px] font-semibold text-ink">
              Delete this draft?
            </h2>
            <p className="mt-2 text-[14px] leading-[1.55] text-[#66707d]">
              {paidMode ? 'This removes your notes, edits, and any paid unlock for this draft.' : 'This removes your notes and edits for this draft.'} It cannot be undone.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn-secondary" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                Keep draft
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={deleting}
                className="btn-primary !bg-[#b3261e] hover:!bg-[#8f1d17]"
              >
                {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
                Delete draft
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
