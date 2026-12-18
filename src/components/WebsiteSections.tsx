import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CATALOG_FILTER_TABS,
  CatalogGroup,
  WEBSITE_FAQS,
  WORKFLOW_PIPELINES,
  filterTools,
  validateContactInput,
} from '../data/catalogHelpers';
import { ToolSpec } from '../data/tools';
import { AppAccountUser, FIREBASE_PROJECT_ID, UserRecentRun } from '../lib/firebase';
import { ApiHtmlFallbackError, safeFetchJson } from '../lib/safeFetch';

interface WebsiteSectionsProps {
  tools: ToolSpec[];
  theme: 'dark' | 'light';
  selectedGroup: CatalogGroup;
  onSelectGroup: (group: CatalogGroup) => void;
  onToggleTheme: () => void;
  onScrollToHero: () => void;
  user: AppAccountUser | null;
  favorites: string[];
  onToggleFavorite: (toolId: string) => void;
  recentRuns: UserRecentRun[];
  cloudSynced: boolean;
  onOpenAuth: (mode: 'signin' | 'signup') => void;
  onSignOut: () => void;
}

function renderSimpleThumbSvg(tool: ToolSpec, accent: string) {
  const theme = tool.proceduralTheme || tool.id;
  switch (theme) {
    case 'merge-pdf':
      return (
        <>
          <rect x="128" y="54" width="38" height="50" rx="6" />
          <rect x="154" y="72" width="38" height="50" rx="6" fill="var(--thumb-surface)" stroke={accent} />
          <path d="M173 88v18M164 97h18" stroke={accent} />
        </>
      );
    case 'split-pdf':
      return (
        <>
          <rect x="126" y="58" width="28" height="58" rx="5" />
          <rect x="166" y="58" width="28" height="58" rx="5" />
          <path d="M160 48v78" stroke={accent} strokeDasharray="5 5" />
        </>
      );
    case 'img-pdf':
    case 'text-pdf':
    case 'pdf-numbers':
    case 'pdf-meta':
    case 'watermark':
      return (
        <>
          <path d="M138 52h32l16 16v58a6 6 0 0 1-6 6h-42a6 6 0 0 1-6-6V58a6 6 0 0 1 6-6Z" />
          <path d="M170 52v16h16" />
          {theme === 'watermark' ? (
            <rect x="134" y="88" width="52" height="16" rx="4" transform="rotate(-16 160 96)" fill={accent} stroke="none" />
          ) : theme === 'img-pdf' ? (
            <path d="M144 114l11-14 8 10 8-9 11 13" stroke={accent} />
          ) : (
            <path d="M144 86h32M144 100h24M144 114h18" stroke={accent} />
          )}
        </>
      );
    case 'ai-writer':
    case 'summarizer':
    case 'translator':
    case 'rewriter':
    case 'markdown':
    case 'word-count':
    case 'case-studio':
      return (
        <>
          <rect x="126" y="54" width="68" height="72" rx="10" />
          <path d="M142 78h36M142 94h36M142 110h20" />
          <circle cx="182" cy="66" r="8" fill={accent} stroke="none" />
        </>
      );
    case 'img-compress':
      return (
        <>
          <rect x="124" y="58" width="72" height="64" rx="10" />
          <path d="M104 90h28M124 82l8 8-8 8M216 90h-28M196 82l-8 8 8 8" stroke={accent} />
        </>
      );
    case 'img-convert':
      return (
        <>
          <rect x="116" y="60" width="38" height="44" rx="7" />
          <rect x="166" y="76" width="38" height="44" rx="7" fill="var(--thumb-surface)" stroke={accent} />
          <path d="M158 68h22M174 62l6 6-6 6M162 112h-22M146 106l-6 6 6 6" stroke={accent} />
        </>
      );
    case 'remove-bg':
    case 'img-round':
      return (
        <>
          <rect x="126" y="54" width="68" height="68" rx={theme === 'img-round' ? '22' : '8'} />
          <circle cx="160" cy="88" r="18" fill={accent} fillOpacity="0.22" stroke={accent} />
        </>
      );
    case 'qr':
      return (
        <>
          <rect x="128" y="56" width="24" height="24" rx="4" />
          <rect x="168" y="56" width="24" height="24" rx="4" />
          <rect x="128" y="96" width="24" height="24" rx="4" />
          <rect x="168" y="96" width="24" height="24" rx="4" fill={accent} stroke="none" />
        </>
      );
    case 'ocr':
    case 'img-crop':
    case 'img-resize':
      return (
        <>
          <path d="M134 72V58h14M172 58h14v14M134 106v14h14M172 120h14v-14" stroke={accent} />
          <rect x="142" y="70" width="36" height="36" rx="6" />
        </>
      );
    case 'data':
    case 'json-dev':
    case 'base64':
    case 'regex':
    case 'diff':
      return (
        <>
          <rect x="124" y="58" width="72" height="64" rx="8" />
          <path d="M144 76l-10 14 10 14M176 76l10 14-10 14M164 74l-8 32" stroke={accent} />
        </>
      );
    case 'zip':
      return (
        <>
          <rect x="130" y="54" width="60" height="72" rx="10" />
          <path d="M160 66v48" stroke={accent} strokeDasharray="6 6" />
          <rect x="152" y="80" width="16" height="16" rx="4" fill={accent} stroke="none" />
        </>
      );
    case 'hash':
    case 'keygen':
      return (
        <>
          <rect x="132" y="82" width="56" height="40" rx="8" />
          <path d="M144 82V70a16 16 0 0 1 32 0v12" />
          <circle cx="160" cy="102" r="5" fill={accent} stroke="none" />
        </>
      );
    case 'palette':
      return (
        <>
          <circle cx="142" cy="88" r="14" fill={accent} stroke="none" />
          <circle cx="160" cy="88" r="14" fill="currentColor" fillOpacity="0.35" />
          <circle cx="178" cy="88" r="14" fill="currentColor" fillOpacity="0.16" />
        </>
      );
    case 'img-blur':
      return (
        <>
          <circle cx="148" cy="88" r="24" />
          <circle cx="172" cy="88" r="24" stroke={accent} fill={accent} fillOpacity="0.15" />
        </>
      );
    case 'img-pixelate':
      return (
        <>
          <rect x="132" y="60" width="24" height="24" rx="3" />
          <rect x="164" y="60" width="24" height="24" rx="3" fill={accent} fillOpacity="0.25" stroke={accent} />
          <rect x="132" y="92" width="24" height="24" rx="3" fill="currentColor" fillOpacity="0.15" />
          <rect x="164" y="92" width="24" height="24" rx="3" />
        </>
      );
    case 'img-invert':
    case 'img-mono':
      return (
        <>
          <circle cx="160" cy="88" r="30" />
          <path d="M160 58a30 30 0 0 1 0 60Z" fill="currentColor" stroke="none" />
        </>
      );
    case 'img-sharpen':
    case 'img-meme':
    case 'img-watermark':
    case 'img-meta':
    case 'grade':
    default:
      return (
        <>
          <rect x="124" y="58" width="72" height="60" rx="10" />
          <circle cx="144" cy="78" r="6" fill={accent} stroke="none" />
          <path d="M134 108l16-18 12 12 10-10 14 16" />
        </>
      );
  }
}

export function ToolCardThumbnail({ tool }: { tool: ToolSpec }) {
  const accent =
    tool.color === '#E5E5E0' ||
    tool.color === '#949291' ||
    tool.color === '#A3967F' ||
    tool.color === '#C9A27A' ||
    tool.color === '#F2F0EA'
      ? '#D01C35'
      : tool.color;

  return (
    <div className="tw-thumb tw-thumb-simple">
      <svg
        viewBox="0 0 320 180"
        className="h-full w-full"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect
          x="104"
          y="34"
          width="112"
          height="112"
          rx="22"
          fill="var(--thumb-surface)"
          stroke="var(--line)"
          strokeWidth="1.5"
        />
        {renderSimpleThumbSvg(tool, accent)}
      </svg>
      <span className="tw-thumb-badge">{tool.badge}</span>
    </div>
  );
}

export function WebsiteSections({
  tools,
  theme,
  selectedGroup,
  onSelectGroup,
  onToggleTheme,
  onScrollToHero,
  user,
  favorites,
  onToggleFavorite,
  recentRuns,
  cloudSynced,
  onOpenAuth,
  onSignOut,
}: WebsiteSectionsProps) {
  const [query, setQuery] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string>(WEBSITE_FAQS[0].id);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement | null>(null);

  // Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('New tool or format request');
  const [contactMsg, setContactMsg] = useState('');
  const [contactStatus, setContactStatus] = useState<{
    type: 'idle' | 'submitting' | 'success' | 'error';
    text?: string;
    refId?: string;
  }>({ type: 'idle' });
  const [emailCopied, setEmailCopied] = useState(false);

  useEffect(() => {
    if (!userMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [userMenuOpen]);

  const visibleTools = useMemo(
    () => filterTools(tools, selectedGroup, query, savedOnly ? favorites : undefined),
    [tools, selectedGroup, query, savedOnly, favorites]
  );

  function handleHeaderCategoryClick(groupId: CatalogGroup) {
    setSavedOnly(false);
    onSelectGroup(groupId);
    document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
  }

  async function handleContactSubmit(e: React.FormEvent) {
    e.preventDefault();
    const validation = validateContactInput({
      name: contactName,
      email: contactEmail,
      message: contactMsg,
    });
    if (!validation.valid) {
      setContactStatus({ type: 'error', text: validation.error });
      return;
    }

    setContactStatus({ type: 'submitting' });
    try {
      const data = await safeFetchJson<{ ok?: boolean; id?: string }>('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName,
          email: contactEmail,
          topic: contactTopic,
          message: contactMsg,
        }),
      });
      setContactStatus({
        type: 'success',
        text: 'Message received. Our engineering desk reviews every tool request directly.',
        refId: data.id,
      });
      setContactName('');
      setContactEmail('');
      setContactMsg('');
    } catch (err) {
      setContactStatus({
        type: 'error',
        text:
          err instanceof ApiHtmlFallbackError
            ? 'Contact submission service is offline right now. Please email hello@picotools.io directly.'
            : err instanceof Error
              ? err.message
              : 'Submission failed.',
      });
    }
  }

  async function handleCopyAddress() {
    try {
      await navigator.clipboard.writeText('hello@picotools.io');
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  }

  const userDisplayName = user?.displayName || user?.email?.split('@')[0] || 'Account';
  const userInitial = userDisplayName.charAt(0).toUpperCase();

  return (
    <div className="tw-site" id="website-body">
      {/* Sticky Category + Account Header below the 3D vortex hero */}
      <header className="tw-subnav" aria-label="Tool categories and account navigation">
        <div className="tw-container tw-subnav-inner">
          <a
            href="#top"
            className="tw-subnav-brand"
            onClick={(e) => {
              e.preventDefault();
              onScrollToHero();
            }}
          >
            Pico Tools
          </a>

          <nav className="tw-subnav-links" aria-label="Tool categories">
            {CATALOG_FILTER_TABS.map((tab) => {
              const active = selectedGroup === tab.id && !savedOnly;
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`tw-subnav-cat ${active ? 'is-active' : ''}`}
                  onClick={() => handleHeaderCategoryClick(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="tw-subnav-actions">
            {user ? (
              <div ref={userMenuRef} className="tw-user-wrap">
                <button
                  type="button"
                  className="tw-user-btn"
                  aria-expanded={userMenuOpen}
                  onClick={() => setUserMenuOpen((v) => !v)}
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={userDisplayName}
                      className="tw-user-avatar"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span className="tw-user-initial" aria-hidden="true">
                      {userInitial}
                    </span>
                  )}
                  <span className="tw-user-name">{userDisplayName}</span>
                </button>

                {userMenuOpen && (
                  <div className="tw-user-pop" role="dialog" aria-label="Account summary">
                    <div className="tw-user-pop-head">
                      <strong>{userDisplayName}</strong>
                      <span>{user.email}</span>
                      <span className="tw-user-project">
                        {user.isServerAccount
                          ? 'Server Account · Encrypted session'
                          : user.isLocal
                            ? 'Local Profile · Saved on device'
                            : `Firebase · ${FIREBASE_PROJECT_ID} · ${cloudSynced ? 'Synced' : 'Local fallback'}`}
                      </span>
                    </div>

                    <div className="tw-user-pop-stats">
                      <button
                        type="button"
                        className="tw-user-stat-btn"
                        onClick={() => {
                          setSavedOnly(true);
                          setUserMenuOpen(false);
                          document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                      >
                        Saved Tools: {favorites.length}
                      </button>
                    </div>

                    {recentRuns.length > 0 && (
                      <div className="tw-user-recent">
                        <span className="tw-user-recent-lbl">Recent tools</span>
                        {recentRuns.slice(0, 4).map((run) => {
                          const targetTool = tools.find((t) => t.id === run.toolId);
                          if (!targetTool) return null;
                          return (
                            <Link
                              key={`${run.toolId}-${run.at}`}
                              to={targetTool.route}
                              state={{ surface: 'modal' }}
                              className="tw-user-recent-btn"
                              onClick={() => setUserMenuOpen(false)}
                            >
                              <span>{run.brand}</span>
                              <span aria-hidden="true">↗</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      className="tw-user-signout"
                      onClick={() => {
                        setUserMenuOpen(false);
                        onSignOut();
                      }}
                    >
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="tw-subnav-auth"
                  onClick={() => onOpenAuth('signin')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="tw-subnav-signup"
                  onClick={() => onOpenAuth('signup')}
                >
                  Sign Up
                </button>
              </>
            )}

            <button
              type="button"
              className="tw-subnav-theme"
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4.2" />
                  <path d="M12 2.2v2.2M12 19.6v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.2 12h2.2M19.6 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" />
                </svg>
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="tw-subnav-cta"
              onClick={onScrollToHero}
            >
              <span>Vortex</span>
              <span aria-hidden="true">↑</span>
            </button>
          </div>
        </div>
      </header>

      {/* Section 1: Filterable 30-Tool Directory */}
      <section id="catalog" className="tw-section" aria-labelledby="catalog-heading">
        <div className="tw-container">
          <div className="tw-section-head">
            <div>
              <p className="tw-eyebrow">01. Complete Utility Index · {tools.length} Live Tools</p>
              <h2 id="catalog-heading" className="tw-h2">
                {tools.length} focused tools, zero daily limits.
              </h2>
            </div>
            <p className="tw-lead">
              Filter by PDF, image, AI writing, data/dev, or cryptographic security—or sign in with
              Google to sync saved favorites across sessions.
            </p>
          </div>

          <div className="tw-toolbar" role="search" aria-label="Filter tools">
            <div className="tw-filter-tabs" role="tablist" aria-label="Tool categories">
              {CATALOG_FILTER_TABS.map((tab) => {
                const count =
                  tab.id === 'all'
                    ? tools.length
                    : filterTools(tools, tab.id, '').length;
                const active = selectedGroup === tab.id && !savedOnly;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`tw-filter-tab ${active ? 'is-active' : ''}`}
                    onClick={() => {
                      setSavedOnly(false);
                      onSelectGroup(tab.id);
                    }}
                  >
                    <span>{tab.label}</span>
                    <span className="tw-tab-count">{count}</span>
                  </button>
                );
              })}

              {(favorites.length > 0 || user !== null) && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={savedOnly}
                  className={`tw-filter-tab ${savedOnly ? 'is-active' : ''}`}
                  onClick={() => setSavedOnly((v) => !v)}
                >
                  <span>Saved ★</span>
                  <span className="tw-tab-count">{favorites.length}</span>
                </button>
              )}
            </div>

            <div className="tw-search-wrap">
              <label htmlFor="tw-tool-search" className="sr-only">
                Search all {tools.length} tools
              </label>
              <input
                id="tw-tool-search"
                type="search"
                className="tw-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search PDF, JSON, OCR, SHA-256, Translate…"
              />
            </div>
          </div>

          {visibleTools.length === 0 ? (
            <div className="tw-empty-state">
              <p className="tw-empty-title">
                {savedOnly ? 'No saved tools yet.' : `No tools match “${query}”.`}
              </p>
              <p className="tw-empty-sub">
                {savedOnly
                  ? 'Click the star icon on any tool card to bookmark it to your account.'
                  : 'Try clearing the search query or switching back to all tool categories.'}
              </p>
              <button
                type="button"
                className="tw-btn-outline"
                onClick={() => {
                  setSavedOnly(false);
                  onSelectGroup('all');
                  setQuery('');
                }}
              >
                Show all {tools.length} tools
              </button>
            </div>
          ) : (
            <div className="tw-grid" data-testid="catalog-grid">
              {visibleTools.map((tool) => {
                const isFav = favorites.includes(tool.id);
                return (
                  <article key={tool.id} className="tw-card">
                    <Link
                      to={tool.route}
                      state={{ surface: 'modal' }}
                      className="tw-card-thumb-link block"
                      aria-label={`Open ${tool.brand}`}
                    >
                      <ToolCardThumbnail tool={tool} />
                    </Link>

                    <div className="tw-card-body">
                      <div className="tw-card-toprow">
                        <div className="tw-card-meta">
                          <span className="tabular-nums">
                            {String(tool.index + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{tool.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{tool.channels}</span>
                        </div>
                        <button
                          type="button"
                          className={`tw-card-fav ${isFav ? 'is-fav' : ''}`}
                          aria-label={isFav ? `Remove ${tool.brand} from saved` : `Save ${tool.brand}`}
                          aria-pressed={isFav}
                          onClick={() => onToggleFavorite(tool.id)}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                      </div>

                      <h3 className="tw-card-title">
                        <Link
                          to={tool.route}
                          state={{ surface: 'modal' }}
                          className="tw-card-title-link"
                        >
                          {tool.brand}
                        </Link>
                      </h3>
                      <p className="tw-card-subtitle">{tool.title}</p>
                      <p className="tw-card-desc">{tool.description}</p>

                      <div className="tw-card-footer">
                        <div className="tw-card-metric">
                          <span className="tw-card-metric-val">{tool.stats[0].value}</span>
                          <span className="tw-card-metric-lbl">{tool.stats[0].label}</span>
                        </div>
                        <Link
                          to={tool.route}
                          state={{ surface: 'modal' }}
                          className="tw-card-launch"
                        >
                          <span>Open Tool</span>
                          <span className="tw-card-arrow" aria-hidden="true">↗</span>
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Multi-Step Production Workflows & Measured Benchmarks */}
      <section id="workflows" className="tw-section tw-section-border" aria-labelledby="workflows-heading">
        <div className="tw-container">
          <div className="tw-section-head">
            <div>
              <p className="tw-eyebrow">02. Multi-Step Pipelines</p>
              <h2 id="workflows-heading" className="tw-h2">
                Chain utilities into repeatable studio workflows.
              </h2>
            </div>
            <p className="tw-lead">
              Click any step below to jump straight into that tool with clean lossless exports at
              every handoff.
            </p>
          </div>

          <div className="tw-workflow-layout">
            <div className="tw-workflow-list">
              {WORKFLOW_PIPELINES.map((pipe) => (
                <div key={pipe.stepNumber} className="tw-workflow-row">
                  <div className="tw-workflow-num">{pipe.stepNumber}.</div>
                  <div className="tw-workflow-content">
                    <h3 className="tw-workflow-title">{pipe.title}</h3>
                    <p className="tw-workflow-outcome">{pipe.outcome}</p>
                    <div className="tw-workflow-steps">
                      {pipe.steps.map((step, idx) => {
                        const targetTool = tools.find((t) => t.id === step.toolId);
                        return (
                          <Link
                            key={step.toolId}
                            to={targetTool?.route ?? `/tools/${step.toolId}`}
                            state={{ surface: 'modal' }}
                            className="tw-workflow-step-btn"
                          >
                            <span className="tw-step-top">
                              <span className="tw-step-idx">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="tw-step-name">{step.label}</span>
                            </span>
                            <span className="tw-step-action">{step.action}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <aside className="tw-proof-panel" aria-label="Measured platform benchmarks">
              <p className="tw-eyebrow">Verified Execution Specs</p>
              <h3 className="tw-proof-title">Built on real codecs, never simulated mocks.</h3>
              <p className="tw-proof-copy">
                35 server codecs &amp; AI endpoints run directly on Node powered by pdf-lib, Jimp,
                JSZip, QRCode, Marked, and Gemini, paired with 16 zero-latency Browser Canvas,
                PDF.js &amp; Web Crypto tools.
              </p>

              <div className="tw-proof-metrics">
                <div className="tw-proof-stat">
                  <span className="tw-proof-val">{tools.length}</span>
                  <span className="tw-proof-lbl">Total live studio utilities</span>
                </div>
                <div className="tw-proof-stat">
                  <span className="tw-proof-val">&lt; 40ms</span>
                  <span className="tw-proof-lbl">Local PDF, crypto &amp; JSON speed</span>
                </div>
                <div className="tw-proof-stat">
                  <span className="tw-proof-val">25 MB</span>
                  <span className="tw-proof-lbl">Direct memory stream per file</span>
                </div>
                <div className="tw-proof-stat">
                  <span className="tw-proof-val">0 B</span>
                  <span className="tw-proof-lbl">Files persisted to server disk</span>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </section>

      {/* Section 3: Architecture Commitments & Interactive FAQ */}
      <section
        id="architecture"
        className="tw-section tw-section-border"
        aria-labelledby="architecture-heading"
      >
        <div className="tw-container">
          <div className="tw-arch-grid">
            <div>
              <p className="tw-eyebrow">03. Architecture &amp; Privacy</p>
              <h2 id="architecture-heading" className="tw-h2">
                Ephemeral memory handling by default.
              </h2>
              <p className="tw-lead tw-lead-compact">
                Every upload stays strictly inside request memory buffers and returns directly to
                your browser with zero watermarks or forced sign-ups.
              </p>

              <div className="tw-pillars">
                <div className="tw-pillar">
                  <h3>01. Zero Watermarks</h3>
                  <p>
                    Merged PDFs, paginated briefs, and cropped PNG exports ship completely clean with
                    no appended brand stamps.
                  </p>
                </div>
                <div className="tw-pillar">
                  <h3>02. Sample Seed Payloads</h3>
                  <p>
                    Every file utility includes one-click sample PDFs, PNG artwork, TXT, and CSV
                    datasets so you can test immediately.
                  </p>
                </div>
                <div className="tw-pillar">
                  <h3>03. Key &amp; Auth Isolation</h3>
                  <p>
                    Gemini AI runs strictly server-side, while Firebase Google &amp; Email auth syncs
                    favorites without exposing secrets.
                  </p>
                </div>
                <div className="tw-pillar">
                  <h3>04. Browser Web Crypto</h3>
                  <p>
                    SHA hashing, password generation, JSON formatting, Diff, Regex, and Base64 run
                    natively inside your browser at 0ms latency.
                  </p>
                </div>
              </div>
            </div>

            <div id="faq" className="tw-faq-col">
              <p className="tw-eyebrow">Frequently Asked Questions</p>
              <div className="tw-faq-list">
                {WEBSITE_FAQS.map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div key={item.id} className={`tw-faq-item ${isOpen ? 'is-open' : ''}`}>
                      <button
                        type="button"
                        className="tw-faq-trigger"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqId(isOpen ? '' : item.id)}
                      >
                        <span>{item.question}</span>
                        <span className="tw-faq-symbol" aria-hidden="true">
                          {isOpen ? '−' : '+'}
                        </span>
                      </button>
                      {isOpen && <p className="tw-faq-answer">{item.answer}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Direct Studio Contact & Editorial Footer */}
      <section
        id="contact-section"
        className="tw-section tw-section-border"
        aria-labelledby="contact-heading"
      >
        <div className="tw-container">
          <div className="tw-contact-grid">
            <div>
              <p className="tw-eyebrow">04. Studio Support &amp; Requests</p>
              <h2 id="contact-heading" className="tw-h2">
                Need a custom file format or batch tool?
              </h2>
              <p className="tw-lead tw-lead-compact">
                Send format requests, integration questions, or workflow notes directly to our
                engineering team.
              </p>

              <div className="tw-direct-email">
                <span className="tw-direct-label">Direct desk</span>
                <button
                  type="button"
                  className="tw-direct-btn"
                  onClick={handleCopyAddress}
                >
                  <span>hello@picotools.io</span>
                  <span className="tw-direct-state">{emailCopied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <form className="tw-contact-form" onSubmit={handleContactSubmit} noValidate>
              <div className="tw-form-row">
                <label className="tw-field">
                  <span>Your Name</span>
                  <input
                    type="text"
                    className="tw-input"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Alex Mercer"
                    required
                  />
                </label>
                <label className="tw-field">
                  <span>Email Address</span>
                  <input
                    type="email"
                    className="tw-input"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="alex@company.com"
                    required
                  />
                </label>
              </div>

              <label className="tw-field">
                <span>Request Topic</span>
                <select
                  className="tw-input"
                  value={contactTopic}
                  onChange={(e) => setContactTopic(e.target.value)}
                >
                  <option>New tool or format request</option>
                  <option>Batch size &amp; API integration</option>
                  <option>Bug report</option>
                  <option>General inquiry</option>
                </select>
              </label>

              <label className="tw-field">
                <span>Details</span>
                <textarea
                  className="tw-input tw-textarea"
                  value={contactMsg}
                  onChange={(e) => setContactMsg(e.target.value)}
                  placeholder="Describe the file formats, conversion workflow, or custom settings you need…"
                  required
                />
              </label>

              {contactStatus.type === 'error' && (
                <p role="alert" className="tw-form-alert is-error">
                  {contactStatus.text}
                </p>
              )}

              {contactStatus.type === 'success' && (
                <div role="status" className="tw-form-alert is-success">
                  <strong>Sent ({contactStatus.refId})</strong> — {contactStatus.text}
                </div>
              )}

              <div className="tw-form-actions">
                <button
                  type="submit"
                  className="tw-submit-btn"
                  disabled={contactStatus.type === 'submitting'}
                >
                  <span>
                    {contactStatus.type === 'submitting' ? 'Sending…' : 'Send Request'}
                  </span>
                  <span aria-hidden="true">↗</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      <footer className="tw-footer">
        <div className="tw-container tw-footer-inner">
          <div className="tw-footer-brand-col">
            <a
              href="#top"
              className="tw-footer-wordmark"
              onClick={(e) => {
                e.preventDefault();
                onScrollToHero();
              }}
            >
              Pico Tools
            </a>
            <p className="tw-footer-desc">
              {tools.length} free PDF, image, AI writing, developer, and cryptographic utilities
              engineered with zero watermarks or paywalls.
            </p>
            <button
              type="button"
              className="tw-theme-switch"
              onClick={onToggleTheme}
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'} theme
            </button>
          </div>

          <div className="tw-footer-col">
            <h3 className="tw-footer-heading">Categories</h3>
            <ul className="tw-footer-links">
              {CATALOG_FILTER_TABS.slice(1).map((tab) => (
                <li key={tab.id}>
                  <button type="button" onClick={() => handleHeaderCategoryClick(tab.id)}>
                    {tab.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="tw-footer-col">
            <h3 className="tw-footer-heading">Featured Utilities</h3>
            <ul className="tw-footer-links">
              <li>
                <Link to="/tools/pdf-to-image" state={{ surface: 'modal' }}>
                  PDF to Picture
                </Link>
              </li>
              <li>
                <Link to="/tools/merge-pdf" state={{ surface: 'modal' }}>
                  Merge PDF
                </Link>
              </li>
              <li>
                <Link to="/tools/ai-translator" state={{ surface: 'modal' }}>
                  AI Translator
                </Link>
              </li>
              <li>
                <Link to="/tools/json-formatter" state={{ surface: 'modal' }}>
                  JSON Studio
                </Link>
              </li>
              <li>
                <Link to="/tools/hash-generator" state={{ surface: 'modal' }}>
                  SHA Hasher
                </Link>
              </li>
            </ul>
          </div>

          <div className="tw-footer-col">
            <h3 className="tw-footer-heading">Company &amp; Legal</h3>
            <ul className="tw-footer-links">
              <li>
                <Link to="/about">About Us</Link>
              </li>
              <li>
                <Link to="/privacy-policy">Privacy Policy</Link>
              </li>
              <li>
                <a href="/sitemap.xml">XML Sitemap</a>
              </li>
              <li>
                <a href="/llms.txt">LLMs Guide</a>
              </li>
            </ul>
          </div>
        </div>

        <div className="tw-container tw-footer-bottom">
          <span>Pico Tools · Firebase Project {FIREBASE_PROJECT_ID}</span>
          <span>Shortcuts: ↑ ↓ Travel Spiral · Enter Open · Esc Close</span>
        </div>
      </footer>
    </div>
  );
}
