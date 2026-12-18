import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TOOLS } from '../data/tools';

interface LegalPageProps {
  page: 'privacy' | 'about';
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function LegalPage({ page, theme, onToggleTheme }: LegalPageProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const canonicalUrl =
    page === 'privacy'
      ? 'https://www.picotools.tech/privacy-policy'
      : 'https://www.picotools.tech/about';

  async function handleCopyPermalink() {
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="tw-site min-h-screen" data-theme={theme} data-page={page}>
      <header className="tw-subnav" aria-label="Page navigation">
        <div className="tw-container tw-subnav-inner">
          <Link to="/" className="tw-subnav-brand">
            Pico Tools
          </Link>

          <nav className="tw-subnav-links" aria-label="Primary links">
            <Link to="/" className="tw-subnav-cat">
              All {TOOLS.length} Tools
            </Link>
            <Link
              to="/tools/pdf-to-image"
              state={{ surface: 'modal' }}
              className="tw-subnav-cat"
            >
              PDF to Picture
            </Link>
            <Link
              to="/about"
              className={`tw-subnav-cat ${page === 'about' ? 'is-active' : ''}`}
            >
              About Us
            </Link>
            <Link
              to="/privacy-policy"
              className={`tw-subnav-cat ${page === 'privacy' ? 'is-active' : ''}`}
            >
              Privacy Policy
            </Link>
          </nav>

          <div className="tw-subnav-actions">
            <button
              type="button"
              className="tw-subnav-theme"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={onToggleTheme}
            >
              <svg
                className="vx-theme-icon vx-icon-sun"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="10" cy="10" r="3.6" />
                <path d="M10 2.2v1.6M10 16.2v1.6M2.2 10h1.6M16.2 10h1.6M4.5 4.5l1.1 1.1M14.4 14.4l1.1 1.1M15.5 4.5l-1.1 1.1M5.6 14.4l-1.1 1.1" />
              </svg>
              <svg
                className="vx-theme-icon vx-icon-moon"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15.6 12.4A6.2 6.2 0 0 1 7.6 4.4a6.2 6.2 0 1 0 8 8Z" />
              </svg>
            </button>
            <Link to="/" className="tw-subnav-cta">
              <span>All Tools</span>
              <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="tw-section" style={{ paddingTop: '56px', paddingBottom: '72px' }}>
        <div className="tw-container" style={{ maxWidth: '880px' }}>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-5">
            <div>
              <p className="tw-eyebrow">
                {page === 'privacy' ? 'Legal & Ephemeral Data Charter' : 'About Pico Tools Studio'}
              </p>
              <h1 className="tw-h2" style={{ marginTop: '6px' }}>
                {page === 'privacy'
                  ? 'Privacy Policy & Zero-Storage Guarantee'
                  : 'Fast, Free File & AI Tools With Zero Daily Caps.'}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleCopyPermalink}
              className="tw-btn-outline"
              style={{ fontSize: '12px' }}
            >
              {copiedUrl ? 'Permalink Copied' : `Permalink: ${canonicalUrl}`}
            </button>
          </div>

          {page === 'privacy' ? (
            <article className="flex flex-col gap-6 text-[15px] leading-relaxed text-[var(--soft)]">
              <p>
                Effective Date: December 18, 2026 · Canonical URL:{' '}
                <a
                  href={canonicalUrl}
                  className="underline decoration-[var(--line)] underline-offset-4"
                >
                  {canonicalUrl}
                </a>
              </p>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  1. Ephemeral In-Memory File Processing (0 Bytes Persisted)
                </h2>
                <p>
                  Pico Tools is engineered so uploaded PDFs, images, ZIP archives, and text files are
                  never saved to server disk or third-party cloud buckets. Non-AI file converters,
                  PDF to Picture rendering, image filters, JSON/CSV transformers, and Web Crypto
                  hashing execute either directly inside your browser memory or inside volatile
                  serverless request buffers that are discarded immediately after returning your
                  download.
                </p>
              </section>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  2. Server-Side AI Endpoints (Gemini)
                </h2>
                <p>
                  When you run AI Writer, AI Summarizer, AI Translator, AI Rewriter, or Image OCR,
                  only the submitted prompt or image buffer for that active request is forwarded over
                  HTTPS through our server API to Google Gemini. API keys stay strictly on the
                  server and are never exposed to client browsers.
                </p>
              </section>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  3. Optional Accounts, Favorites & Local Storage
                </h2>
                <p>
                  All {TOOLS.length} tools work anonymously with no sign-up required. If you choose
                  to sign in using Google or email/password, Firebase Authentication or our encrypted
                  session store saves only your display name, saved tool favorites, and recent tool
                  IDs. Theme preference (<code className="font-mono text-[13px] text-[var(--fg)]">rw-theme</code>) and local favorites (<code className="font-mono text-[13px] text-[var(--fg)]">tw-favorites</code>) stay in
                  your browser storage.
                </p>
              </section>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  4. Security Headers, Rate Limits & Contact
                </h2>
                <p>
                  Every route enforces HTTPS HSTS, strict Content-Security-Policy, MIME magic-byte
                  verification, and per-IP rate limiting to protect against abuse. For privacy or
                  data-removal inquiries, reach our desk at{' '}
                  <a href="mailto:hello@picotools.io" className="font-semibold text-[var(--fg)] underline">
                    hello@picotools.io
                  </a>
                  .
                </p>
              </section>
            </article>
          ) : (
            <article className="flex flex-col gap-6 text-[15px] leading-relaxed text-[var(--soft)]">
              <p>
                Pico Tools (<strong className="text-[var(--fg)]">https://www.picotools.tech</strong>)
                is an independent web studio offering {TOOLS.length} high-speed PDF, image, AI
                writing, developer, and cryptographic utilities built around one rule:{' '}
                <strong className="text-[var(--fg)]">
                  zero watermarks, zero daily task limits, and zero forced sign-up walls.
                </strong>
              </p>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                  <div className="text-[28px] font-extrabold text-[var(--fg)]">{TOOLS.length}</div>
                  <div className="mt-1 text-[13px] text-[var(--mute)]">Live PDF, Image &amp; AI tools</div>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                  <div className="text-[28px] font-extrabold text-[var(--fg)]">0 / day</div>
                  <div className="mt-1 text-[13px] text-[var(--mute)]">Artificial daily paywall caps</div>
                </div>
                <div className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                  <div className="text-[28px] font-extrabold text-[var(--fg)]">100%</div>
                  <div className="mt-1 text-[13px] text-[var(--mute)]">Clean watermark-free exports</div>
                </div>
              </div>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  Real Codecs Under the Hood
                </h2>
                <p>
                  Unlike wrapper sites that throttle free users to two tasks per day, Pico Tools
                  combines browser-native engines (HTML5 Canvas, Web Crypto, PDF.js, JSZip) with
                  server-side Node codecs (pdf-lib, Jimp, Marked, QRCode, Gemini) so conversions
                  complete cleanly in seconds.
                </p>
              </section>

              <section className="rounded-2xl border border-[var(--line)] bg-[rgba(var(--bg-rgb),0.55)] p-5">
                <h2 className="mb-2 text-[19px] font-bold text-[var(--fg)]">
                  Popular Workflows You Can Launch Right Now
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link to="/tools/pdf-to-image" state={{ surface: 'modal' }} className="tw-btn-outline">
                    PDF to Picture ↗
                  </Link>
                  <Link to="/tools/merge-pdf" state={{ surface: 'modal' }} className="tw-btn-outline">
                    Merge PDF ↗
                  </Link>
                  <Link to="/tools/image-compress" state={{ surface: 'modal' }} className="tw-btn-outline">
                    Compress Image ↗
                  </Link>
                  <Link to="/tools/ai-writer" state={{ surface: 'modal' }} className="tw-btn-outline">
                    AI Writer ↗
                  </Link>
                  <Link to="/tools/remove-bg" state={{ surface: 'modal' }} className="tw-btn-outline">
                    Remove BG ↗
                  </Link>
                </div>
              </section>
            </article>
          )}
        </div>
      </main>
    </div>
  );
}
