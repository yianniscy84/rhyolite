import { useTranslation } from 'react-i18next';
import { CheckCircle2, Circle, FileText, Hash, Link2, Lock, Sparkles } from 'lucide-react';

export function AuthBrandPanel() {
  const { t } = useTranslation();

  return (
    <div
      className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between"
      style={{
        background: 'linear-gradient(150deg, #3730A3 0%, #4C28B8 46%, #5B21B6 100%)',
      }}
    >
      {/* Soft animated aurora */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="rhyolite-aurora rhyolite-aurora-1" />
        <div className="rhyolite-aurora rhyolite-aurora-2" />
        <div className="rhyolite-aurora rhyolite-aurora-3" />
      </div>

      {/* Subtle dot-grid texture */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.55) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* Oversized translucent crystal watermark bleeding off bottom-right */}
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -right-28 opacity-[0.07]"
        style={{ transform: 'rotate(-8deg)' }}
      >
        <svg width="620" height="620" viewBox="0 0 64 64" fill="none">
          <path
            d="M32 10 L52 23 L45 52 H19 L12 23 Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M32 10 L28 35 L45 52 M28 35 L12 23 M28 35 L52 23 M28 35 L19 52"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Subtle radial vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 90% at 78% 8%, transparent 40%, rgba(16, 10, 48, 0.45) 100%)',
        }}
      />

      {/* Wordmark */}
      <div className="relative flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-white/15 bg-white/12 shadow-sm backdrop-blur-sm">
          <img src="/favicon.svg" alt="Rhyolite" className="h-5 w-5" />
        </div>
        <span className="text-lg font-semibold tracking-tight">Rhyolite</span>
      </div>

      {/* Middle floating preview card */}
      <div className="relative my-8 flex items-center justify-start">
        <div className="relative w-full max-w-[390px]">
          {/* Faint connected graph nodes behind card */}
          <svg
            aria-hidden
            viewBox="0 0 220 120"
            className="pointer-events-none absolute -right-14 -top-12 h-28 w-52 opacity-40"
            fill="none"
          >
            <path
              d="M28 84 L96 34 L164 58 L194 22 M96 34 L126 98"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <circle cx="28" cy="84" r="3.5" fill="rgba(255,255,255,0.7)" />
            <circle cx="96" cy="34" r="5" fill="rgba(196,181,253,0.95)" />
            <circle cx="164" cy="58" r="3.5" fill="rgba(255,255,255,0.7)" />
            <circle cx="194" cy="22" r="2.5" fill="rgba(255,255,255,0.55)" />
            <circle cx="126" cy="98" r="3" fill="rgba(255,255,255,0.6)" />
          </svg>

          {/* Back stacked ghost card for depth */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 translate-x-3 translate-y-3 rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-sm"
          />

          {/* Main frosted note preview */}
          <div
            aria-hidden
            className="relative rounded-2xl border border-white/20 bg-white/[0.09] p-5 shadow-2xl shadow-black/25 backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-xs font-medium text-white/90">
                <FileText size={13} className="text-violet-200" />
                <span>{t('auth.brandCardTitle')}</span>
              </div>
              <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white/70">
                .md
              </span>
            </div>

            <div className="mt-3.5 space-y-2.5 text-[12px] leading-relaxed text-white/80">
              <p className="flex flex-wrap items-center gap-1.5">
                <span>{t('auth.brandCardLinkPrefix')}</span>
                <span className="inline-flex items-center gap-1 rounded-md border border-violet-200/25 bg-violet-300/15 px-1.5 py-0.5 font-mono text-[11px] text-violet-100">
                  <Link2 size={10} />
                  {t('auth.brandCardWikilink')}
                </span>
              </p>

              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center gap-2 text-white/60">
                  <CheckCircle2 size={13} className="shrink-0 text-emerald-300" />
                  <span className="line-through">{t('auth.brandCardTaskDone')}</span>
                </div>
                <div className="flex items-center gap-2 text-white/90">
                  <Circle size={13} className="shrink-0 text-white/45" />
                  <span>{t('auth.brandCardTaskOpen')}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                <span className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white/80">
                  <Hash size={9} />
                  {t('auth.brandCardTagOne')}
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white/80">
                  <Hash size={9} />
                  {t('auth.brandCardTagTwo')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tagline + grounded footer */}
      <div className="relative max-w-md">
        <h2 className="text-balance text-[2.45rem] font-semibold leading-[1.08] tracking-[-0.03em]">
          {t('auth.brandTitle')}
        </h2>
        <p className="mt-3.5 max-w-sm text-[15px] leading-relaxed text-white/75">
          {t('auth.brandSubtitle')}
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-white/15 pt-4 text-[11px] font-medium text-white/75">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1">
            <Sparkles size={11} className="text-violet-200" />
            {t('auth.brandTagOpen')}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1">
            <Lock size={11} className="text-violet-200" />
            {t('auth.brandTagSelfHosted')}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.07] px-2.5 py-1">
            <FileText size={11} className="text-violet-200" />
            {t('auth.brandTagMarkdown')}
          </span>
        </div>
      </div>
    </div>
  );
}
