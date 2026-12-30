export function AuthBrandPanel() {
  return (
    <div
      className="relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col lg:justify-between"
      style={{
        background:
          'linear-gradient(150deg, #3F37C9 0%, #5B30C9 48%, #6D28D9 100%)',
      }}
    >
      {/* Soft animated aurora */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="rhyolite-aurora rhyolite-aurora-1" />
        <div className="rhyolite-aurora rhyolite-aurora-2" />
        <div className="rhyolite-aurora rhyolite-aurora-3" />
      </div>

      {/* Oversized translucent crystal watermark bleeding off bottom-right */}
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -right-28 opacity-[0.08]"
        style={{ transform: 'rotate(-8deg)' }}
      >
        <svg width="620" height="620" viewBox="0 0 64 64" fill="none">
          <path d="M32 10 L52 23 L45 52 H19 L12 23 Z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"/>
          <path d="M32 10 L28 35 L45 52 M28 35 L12 23 M28 35 L52 23 M28 35 L19 52" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round"/>
        </svg>
      </div>

      {/* Subtle radial vignette */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 90% at 78% 8%, transparent 42%, rgba(20, 12, 60, 0.38) 100%)',
        }}
      />

      {/* Wordmark */}
      <div className="relative flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-white/15 backdrop-blur-sm">
          <img src="/favicon.svg" alt="Rhyolite" className="h-5 w-5" />
        </div>
        <span className="text-lg font-semibold tracking-tight">Rhyolite</span>
      </div>

      {/* Tagline */}
      <div className="relative max-w-md space-y-5">
        <h2 className="text-[2.6rem] font-semibold leading-[1.08] tracking-tight">
          Your vault, fast and private.
        </h2>
        <p className="max-w-sm text-base leading-relaxed text-white/75">
          A lightweight, browser-based Markdown workspace built directly on plain Obsidian folders.
        </p>
        <div className="flex items-center gap-2.5 pt-1 text-xs font-medium text-white/60">
          <span>Open</span>
          <span className="h-1 w-1 rounded-full bg-white/40" />
          <span>Self-hosted</span>
          <span className="h-1 w-1 rounded-full bg-white/40" />
          <span>Plain Markdown</span>
        </div>
      </div>
    </div>
  );
}
