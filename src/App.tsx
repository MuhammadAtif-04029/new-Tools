import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { ToolCardThumbnail, WebsiteSections } from './components/WebsiteSections';
import {
  CATALOG_FILTER_TABS,
  CatalogGroup,
  DEFAULT_DOCUMENT_TITLE,
  DEFAULT_META_DESCRIPTION,
  WEBSITE_FAQS,
  findToolBySlug,
  getDocumentTitleForTool,
  getMetaDescriptionForTool,
} from './data/catalogHelpers';
import { HERO_TOOLS, TOOLS, ToolSpec } from './data/tools';
import {
  AppAccountUser,
  UserRecentRun,
  fetchServerSession,
  firebaseUserToAccount,
  hasFirebaseSessionHint,
  hasServerSessionHint,
  loadLocalProfile,
  loadUserAccountData,
  saveLocalProfile,
  signOutUser,
  subscribeAuth,
  syncServerPreferences,
  syncUserFavorites,
  syncUserRecentRun,
  trackFirebaseEvent,
} from './lib/firebase';

const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({ default: m.AuthModal }))
);
const ToolWorkspace = lazy(() =>
  import('./components/ToolWorkspace').then((m) => ({ default: m.ToolWorkspace }))
);
const VortexCanvas = lazy(() =>
  import('./vortex/VortexCanvas').then((m) => ({ default: m.VortexCanvas }))
);
const LegalPage = lazy(() =>
  import('./components/LegalPages').then((m) => ({ default: m.LegalPage }))
);
import type { HoverPayload } from './vortex/VortexCanvas';
import {
  clamp,
  computeScrollProgress,
  formatStatAtProgress,
  mod,
  parseStatValue,
} from './vortex/spiralMath';

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem('rw-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage restriction
  }
  return 'dark';
}

function getInitialFavorites(): string[] {
  try {
    const raw = localStorage.getItem('tw-favorites');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string');
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function setMetaAttr(selector: string, value: string) {
  const el = document.querySelector(selector);
  if (el) {
    el.setAttribute(el.tagName === 'LINK' ? 'href' : 'content', value);
  }
}

interface PicoToolsShellProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

function PicoToolsShell({ theme, onToggleTheme }: PicoToolsShellProps) {
  const { toolSlug } = useParams<{ toolSlug?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeTool = useMemo(() => findToolBySlug(TOOLS, toolSlug) ?? null, [toolSlug]);
  const openIndex = routeTool ? routeTool.index : null;
  const routeSurface = (location.state as { surface?: 'hero' | 'modal' } | null)?.surface;

  const [targetProgress, setTargetProgress] = useState(0);
  const [activeIndex, setActiveIndex] = useState(() =>
    routeTool && routeTool.index < HERO_TOOLS.length ? routeTool.index : 0
  );
  const [indexOpen, setIndexOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [emailCopied, setEmailCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [hintGone, setHintGone] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);
  const [canvasReady, setCanvasReady] = useState(
    () => routeTool !== null && routeTool.index < HERO_TOOLS.length
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Category filter & Firebase/local auth state
  const [selectedGroup, setSelectedGroup] = useState<CatalogGroup>('all');
  const [authUser, setAuthUser] = useState<AppAccountUser | null>(() => loadLocalProfile());
  const [authModalMode, setAuthModalMode] = useState<'signin' | 'signup' | null>(null);
  const [favorites, setFavorites] = useState<string[]>(getInitialFavorites);
  const [recentRuns, setRecentRuns] = useState<UserRecentRun[]>([]);
  const [cloudSynced, setCloudSynced] = useState(false);

  // Stat count-up animation values
  const [statDisplay, setStatDisplay] = useState<[string, string]>(['0', '0']);

  const mainRef = useRef<HTMLElement | null>(null);
  const pinRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const modalBodyRef = useRef<HTMLDivElement | null>(null);
  const indexListRef = useRef<HTMLDivElement | null>(null);
  const barFillRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef<HTMLDivElement | null>(null);
  const followDotRef = useRef<HTMLSpanElement | null>(null);
  const followBrandRef = useRef<HTMLSpanElement | null>(null);

  const mainMetricsRef = useRef({ top: 0, height: 1000, pinHeight: 800, isMobile: false });
  const hoverRef = useRef<HoverPayload | null>(null);
  const followPosRef = useRef({ x: 0, y: 0, initialized: false });
  const snapTimerRef = useRef<number | null>(null);
  const touchingRef = useRef(false);
  const returnScrollYRef = useRef<number | null>(null);
  const prevOpenIndexRef = useRef<number | null>(openIndex);
  const activeIndexRef = useRef(activeIndex);
  const openIndexRef = useRef(openIndex);
  const indexOpenRef = useRef(indexOpen);
  const authModalOpenRef = useRef(authModalMode !== null);
  activeIndexRef.current = activeIndex;
  openIndexRef.current = openIndex;
  indexOpenRef.current = indexOpen;
  authModalOpenRef.current = authModalMode !== null;

  const effectiveSurface: 'hero' | 'modal' =
    openIndex !== null &&
    openIndex < HERO_TOOLS.length &&
    routeSurface !== 'modal' &&
    !webglFailed
      ? 'hero'
      : 'modal';
  const isHeroCaseOpen =
    openIndex !== null && openIndex < HERO_TOOLS.length && effectiveSurface === 'hero';
  const isModalCaseOpen = openIndex !== null && !isHeroCaseOpen;

  // Redirect invalid tool slugs cleanly back to homepage
  useEffect(() => {
    if (toolSlug && !routeTool) {
      navigate('/', { replace: true });
    }
  }, [toolSlug, routeTool, navigate]);

  // Mount heavy Three.js 3D canvas cleanly right after first contentful paint
  useEffect(() => {
    if (canvasReady) return;
    if (isHeroCaseOpen) {
      setCanvasReady(true);
      return;
    }
    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;

    const activate = () => {
      if (!cancelled) setCanvasReady(true);
    };

    const rafId = window.requestAnimationFrame(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(activate, { timeout: 140 });
      } else {
        timerId = window.setTimeout(activate, 32);
      }
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [canvasReady, isHeroCaseOpen]);

  // Restore active server session or Firebase auth only when a session hint exists or Firebase sign-in happened
  useEffect(() => {
    let active = true;
    let unsubscribeFirebase: (() => void) | null = null;

    if (hasServerSessionHint()) {
      void fetchServerSession().then((session) => {
        if (!active || !session.user) return;
        setAuthUser(session.user);
        setCloudSynced(true);
        if (session.recentRuns.length > 0) setRecentRuns(session.recentRuns);
        if (session.favorites.length > 0) {
          setFavorites((localFavs) => Array.from(new Set([...localFavs, ...session.favorites])));
        }
      });
    }

    if (hasFirebaseSessionHint() || authModalMode !== null) {
      unsubscribeFirebase = subscribeAuth(async (user) => {
        if (!active) return;
        if (!user) {
          if (hasServerSessionHint()) return;
          const localProfile = loadLocalProfile();
          setAuthUser((prev) => (prev?.isServerAccount ? prev : localProfile));
          if (!localProfile) {
            setCloudSynced(false);
            setRecentRuns([]);
          }
          return;
        }

        const accountUser = firebaseUserToAccount(user);
        setAuthUser(accountUser);
        const accountData = await loadUserAccountData(user.uid);
        if (!active) return;
        setCloudSynced(accountData.cloudSynced);
        setRecentRuns(accountData.recentRuns);
        setFavorites((localFavs) => {
          const merged = Array.from(new Set([...localFavs, ...accountData.favorites]));
          if (merged.length > accountData.favorites.length && accountData.cloudSynced) {
            void syncUserFavorites(user.uid, merged);
          }
          return merged;
        });
      });
    }

    return () => {
      active = false;
      unsubscribeFirebase?.();
    };
  }, [authModalMode]);

  // Persist favorites locally
  useEffect(() => {
    try {
      localStorage.setItem('tw-favorites', JSON.stringify(favorites));
    } catch {
      // ignore
    }
  }, [favorites]);

  const handleToggleFavorite = useCallback(
    (toolId: string) => {
      setFavorites((prev) => {
        const next = prev.includes(toolId)
          ? prev.filter((id) => id !== toolId)
          : [toolId, ...prev];
        if (authUser?.isServerAccount) {
          void syncServerPreferences({ favorites: next });
        } else if (authUser && !authUser.isLocal) {
          void syncUserFavorites(authUser.uid, next);
        }
        return next;
      });
    },
    [authUser]
  );

  const handleRunRecorded = useCallback(
    (tool: ToolSpec) => {
      trackFirebaseEvent('tool_run', { tool_id: tool.id, category: tool.category });
      setRecentRuns((prev) => {
        const filtered = prev.filter((item) => item.toolId !== tool.id);
        const next: UserRecentRun[] = [
          { toolId: tool.id, brand: tool.brand, at: new Date().toISOString() },
          ...filtered,
        ].slice(0, 8);
        if (authUser?.isServerAccount) {
          void syncServerPreferences({ recentRuns: next });
        } else if (authUser && !authUser.isLocal) {
          void syncUserRecentRun(authUser.uid, next);
        }
        return next;
      });
    },
    [authUser]
  );

  const handleLocalSignIn = useCallback((displayName: string) => {
    const profile = saveLocalProfile(displayName);
    setAuthUser(profile);
    setCloudSynced(false);
  }, []);

  const handleServerAuthSuccess = useCallback(
    (user: AppAccountUser, serverFavs: string[], serverRuns: UserRecentRun[]) => {
      setAuthUser(user);
      setCloudSynced(true);
      if (serverRuns.length > 0) setRecentRuns(serverRuns);
      setFavorites((localFavs) => {
        const merged = Array.from(new Set([...localFavs, ...serverFavs]));
        if (merged.length > serverFavs.length) {
          void syncServerPreferences({ favorites: merged });
        }
        return merged;
      });
    },
    []
  );

  // Listen to prefers-reduced-motion changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Scroll to an exact 3D hero card index (0..13) using cached geometry metrics
  const scrollToIndex = useCallback(
    (idx: number, instant = false) => {
      const m = mainMetricsRef.current;
      const clamped = clamp(idx, 0, HERO_TOOLS.length - 1);
      const span = Math.max(0, m.height - m.pinHeight);
      const top = m.top + (clamped / (HERO_TOOLS.length - 1)) * span;
      window.scrollTo({
        top,
        behavior: instant || reducedMotion ? 'auto' : 'smooth',
      });
    },
    [reducedMotion]
  );

  // Open any of the 50 tools via its dedicated react-router-dom permalink URL
  const openTool = useCallback(
    (idx: number, preferredSurface?: 'hero' | 'modal') => {
      const wrapped = mod(idx, TOOLS.length);
      if (snapTimerRef.current) {
        window.clearTimeout(snapTimerRef.current);
      }

      const m = mainMetricsRef.current;
      const heroSpan = Math.max(0, m.height - m.pinHeight);
      const isScrolledBelowHero = window.scrollY > heroSpan + 24;
      const nextSurface: 'hero' | 'modal' =
        preferredSurface === 'modal' || wrapped >= HERO_TOOLS.length || isScrolledBelowHero
          ? 'modal'
          : 'hero';

      if (openIndexRef.current === null) {
        if (isScrolledBelowHero && nextSurface === 'hero') {
          returnScrollYRef.current = window.scrollY;
        } else {
          returnScrollYRef.current = null;
        }
      }

      setIndexOpen(false);
      setContactOpen(false);
      navigate(TOOLS[wrapped].route, { state: { surface: nextSurface } });
    },
    [navigate]
  );

  const closeTool = useCallback(() => {
    setIndexOpen(false);
    setContactOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
    }
  }, [location.pathname, navigate]);

  // Sync hero scroll alignment when route opens a hero tool, and restore scroll on close
  useEffect(() => {
    const prevOpen = prevOpenIndexRef.current;
    prevOpenIndexRef.current = openIndex;

    if (openIndex !== null && openIndex < HERO_TOOLS.length && effectiveSurface === 'hero') {
      setActiveIndex(openIndex);
      scrollToIndex(openIndex, true);
    } else if (prevOpen !== null && openIndex === null && returnScrollYRef.current !== null) {
      const targetY = returnScrollYRef.current;
      returnScrollYRef.current = null;
      window.scrollTo({ top: targetY, behavior: 'auto' });
    }
  }, [openIndex, effectiveSurface, scrollToIndex]);

  // Scroll listener + snap settle (uses ResizeObserver-cached metrics to avoid forced reflows)
  useEffect(() => {
    const measureLayout = () => {
      const mainEl = mainRef.current;
      const pinEl = pinRef.current;
      if (!mainEl || !pinEl) return;
      mainMetricsRef.current = {
        top: mainEl.offsetTop,
        height: mainEl.offsetHeight,
        pinHeight: pinEl.offsetHeight,
        isMobile: window.innerWidth <= 760,
      };
    };

    const scheduleSnap = () => {
      if (snapTimerRef.current) {
        window.clearTimeout(snapTimerRef.current);
      }
      const isCoarse = window.matchMedia('(pointer: coarse)').matches;
      snapTimerRef.current = window.setTimeout(() => {
        if (touchingRef.current || openIndexRef.current !== null || indexOpenRef.current) return;
        const m = mainMetricsRef.current;
        const rectTop = m.top - window.scrollY;
        const rectBottom = rectTop + m.height;
        const pinnedOnScreen = rectTop <= 1 && rectBottom >= m.pinHeight - 1;
        if (!pinnedOnScreen) return;
        const curr = computeScrollProgress(rectTop, m.height, m.pinHeight, HERO_TOOLS.length);
        const nearest = Math.round(curr);
        if (Math.abs(curr - nearest) > 0.01) {
          scrollToIndex(nearest, false);
        }
      }, isCoarse ? 320 : 170);
    };

    const updateScroll = () => {
      const m = mainMetricsRef.current;
      const rectTop = m.top - window.scrollY;
      const p = computeScrollProgress(rectTop, m.height, m.pinHeight, HERO_TOOLS.length);
      setTargetProgress(p);
      if (p > 0.05) setHintGone(true);

      if (webglFailed) {
        setActiveIndex(mod(Math.round(clamp(p, 0, HERO_TOOLS.length - 1)), HERO_TOOLS.length));
      }

      if (!touchingRef.current) {
        scheduleSnap();
      }
    };

    const onResize = () => {
      measureLayout();
      updateScroll();
    };

    const onTouchStart = () => {
      touchingRef.current = true;
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    };
    const onTouchEnd = () => {
      touchingRef.current = false;
      scheduleSnap();
    };

    const ro = new ResizeObserver(() => {
      measureLayout();
    });
    if (mainRef.current) ro.observe(mainRef.current);
    if (pinRef.current) ro.observe(pinRef.current);

    measureLayout();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    updateScroll();
    return () => {
      ro.disconnect();
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
    };
  }, [scrollToIndex, webglFailed]);

  // Block wheel & touchmove outside open panel/modal/index list
  useEffect(() => {
    const onWheelOrTouch = (e: Event) => {
      if (openIndexRef.current === null && !indexOpenRef.current && !authModalOpenRef.current) {
        return;
      }
      const target = e.target as Node | null;
      if (target) {
        if (panelRef.current && panelRef.current.contains(target)) return;
        if (modalBodyRef.current && modalBodyRef.current.contains(target)) return;
        if (indexListRef.current && indexListRef.current.contains(target)) return;
      }
      e.preventDefault();
    };
    window.addEventListener('wheel', onWheelOrTouch, { passive: false });
    window.addEventListener('touchmove', onWheelOrTouch, { passive: false });
    return () => {
      window.removeEventListener('wheel', onWheelOrTouch);
      window.removeEventListener('touchmove', onWheelOrTouch);
    };
  }, []);

  // Global keyboard handler (Escape closes overlays, case & stage arrow nav)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (authModalMode !== null) return;

      if (e.key === 'Escape') {
        if (contactOpen) setContactOpen(false);
        if (indexOpen) setIndexOpen(false);
        if (openIndex !== null) closeTool();
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      const tag = targetEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (openIndex !== null) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          openTool(openIndex + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          openTool(openIndex - 1);
        }
        return;
      }

      if (indexOpen || contactOpen) return;

      const mainEl = mainRef.current;
      const pinEl = pinRef.current;
      const isHeroPinned =
        mainEl && pinEl
          ? mainEl.getBoundingClientRect().bottom >= pinEl.offsetHeight - 4
          : true;
      if (!isHeroPinned) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        scrollToIndex(Math.min(HERO_TOOLS.length - 1, activeIndex + 1));
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        scrollToIndex(Math.max(0, activeIndex - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        scrollToIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        scrollToIndex(HERO_TOOLS.length - 1);
      } else if (
        (e.key === 'Enter' || e.key === ' ') &&
        (!targetEl ||
          targetEl === document.body ||
          targetEl === document.documentElement ||
          targetEl === stageRef.current)
      ) {
        e.preventDefault();
        openTool(activeIndex);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalMode, contactOpen, indexOpen, openIndex, activeIndex, closeTool, openTool, scrollToIndex]);

  // Close Contact popup when clicking outside
  useEffect(() => {
    if (!contactOpen) return;
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.vx-nav')) {
        setContactOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [contactOpen]);

  // Follow pill smooth tracking loop (only active when hovered)
  useEffect(() => {
    let rafId = 0;
    const step = () => {
      const pillEl = followRef.current;
      const hover = hoverRef.current;
      if (pillEl && hover && openIndexRef.current === null) {
        const tx = hover.clientX + 18;
        const ty = hover.clientY + 18;
        if (!followPosRef.current.initialized) {
          followPosRef.current = { x: tx, y: ty, initialized: true };
        } else {
          followPosRef.current.x += (tx - followPosRef.current.x) * 0.22;
          followPosRef.current.y += (ty - followPosRef.current.y) * 0.22;
        }
        pillEl.style.transform = `translate3d(${followPosRef.current.x.toFixed(1)}px, ${followPosRef.current.y.toFixed(1)}px, 0)`;
        rafId = requestAnimationFrame(step);
      } else {
        followPosRef.current.initialized = false;
      }
    };
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleHoverChange = useCallback((hover: HoverPayload | null) => {
    const prev = hoverRef.current;
    hoverRef.current = hover;
    const pillEl = followRef.current;
    if (!pillEl) return;

    if (!hover || openIndexRef.current !== null) {
      pillEl.classList.remove('is-visible');
      followPosRef.current.initialized = false;
      return;
    }

    const tool = HERO_TOOLS[hover.index] || TOOLS[hover.index];
    if (followDotRef.current) followDotRef.current.style.backgroundColor = tool.color;
    if (followBrandRef.current) followBrandRef.current.textContent = tool.brand;
    pillEl.classList.add('is-visible');

    if (!prev) {
      const tx = hover.clientX + 18;
      const ty = hover.clientY + 18;
      followPosRef.current = { x: tx, y: ty, initialized: true };
      const tickFollow = () => {
        const cur = hoverRef.current;
        if (!cur || openIndexRef.current !== null || !followRef.current) return;
        const targetX = cur.clientX + 18;
        const targetY = cur.clientY + 18;
        followPosRef.current.x += (targetX - followPosRef.current.x) * 0.22;
        followPosRef.current.y += (targetY - followPosRef.current.y) * 0.22;
        followRef.current.style.transform = `translate3d(${followPosRef.current.x.toFixed(1)}px, ${followPosRef.current.y.toFixed(1)}px, 0)`;
        requestAnimationFrame(tickFollow);
      };
      requestAnimationFrame(tickFollow);
    }
  }, []);

  // Update meter fill bar directly every frame (60Hz without React re-renders or layout reads)
  const handleDispTick = useCallback((disp: number) => {
    const fill = barFillRef.current;
    if (!fill) return;
    const ratio = clamp(disp / (HERO_TOOLS.length - 1), 0, 1);
    fill.style.transform = mainMetricsRef.current.isMobile ? `scaleX(${ratio})` : `scaleY(${ratio})`;
  }, []);

  // Stat count-up effect when a tool opens or switches
  useEffect(() => {
    if (openIndex === null) return;
    const tool = TOOLS[openIndex];
    const parsed0 = parseStatValue(tool.stats[0].value);
    const parsed1 = parseStatValue(tool.stats[1].value);

    if (reducedMotion || openIndex >= HERO_TOOLS.length) {
      setStatDisplay([tool.stats[0].value, tool.stats[1].value]);
      return;
    }

    setStatDisplay([formatStatAtProgress(parsed0, 0), formatStatAtProgress(parsed1, 0)]);
    let raf = 0;
    const delayTimer = window.setTimeout(() => {
      const start = performance.now();
      const duration = 900;
      const anim = (now: number) => {
        const t = clamp((now - start) / duration, 0, 1);
        setStatDisplay([
          formatStatAtProgress(parsed0, t),
          formatStatAtProgress(parsed1, t),
        ]);
        if (t < 1) {
          raf = requestAnimationFrame(anim);
        }
      };
      raf = requestAnimationFrame(anim);
    }, 420);

    return () => {
      window.clearTimeout(delayTimer);
      cancelAnimationFrame(raf);
    };
  }, [openIndex, reducedMotion]);

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText('hello@picotools.io');
      setEmailCopied(true);
      window.setTimeout(() => setEmailCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  async function handleCopyToolShare(route: string) {
    try {
      await navigator.clipboard.writeText(`https://www.picotools.tech${route}`);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  const handleSwipeStep = useCallback(
    (direction: -1 | 1) => {
      const nextIdx = clamp(activeIndexRef.current + direction, 0, HERO_TOOLS.length - 1);
      scrollToIndex(nextIdx, false);
    },
    [scrollToIndex]
  );

  const openToolSpec: ToolSpec = TOOLS[openIndex ?? activeIndex] ?? TOOLS[0];

  const jumpToCatalog = useCallback(
    (group: CatalogGroup = 'all') => {
      setSelectedGroup(group);
      setIndexOpen(false);
      setContactOpen(false);
      document.getElementById('catalog')?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    [reducedMotion]
  );

  return (
    <div
      className="tw-shell"
      data-theme={theme}
      data-active-index={activeIndex}
      data-open-tool={openIndex !== null ? TOOLS[openIndex].id : ''}
    >
      <section
        id="top"
        ref={mainRef}
        aria-label="Interactive 3D tool showcase"
        className={`vx ${isHeroCaseOpen ? 'is-case-open' : ''} ${indexOpen ? 'is-index-open' : ''}`}
      >
        <div ref={pinRef} className="vx-pin">
          {/* 1. Stage */}
          <div
            ref={stageRef}
            className="vx-stage"
            tabIndex={0}
            role="group"
            aria-roledescription="carousel"
            aria-label="14 featured tools in 3D spiral. Scroll or swipe to move through them, Enter or tap to open the one in front."
          >
            {!webglFailed ? (
              canvasReady ? (
                <Suspense fallback={null}>
                  <VortexCanvas
                    tools={HERO_TOOLS}
                    targetProgress={targetProgress}
                    theme={theme}
                    openIndex={isHeroCaseOpen ? openIndex : null}
                    reducedMotion={reducedMotion}
                    slotRef={slotRef}
                    stageRef={stageRef}
                    onDispTick={handleDispTick}
                    onActiveIndexChange={setActiveIndex}
                    onHoverChange={handleHoverChange}
                    onCardClick={openTool}
                    onSwipeStep={handleSwipeStep}
                    onWebglUnavailable={() => setWebglFailed(true)}
                  />
                </Suspense>
              ) : null
            ) : (
              <div className="vx-fallback" aria-label="Featured Pico Tools utilities">
                {HERO_TOOLS.map((t) => (
                  <Link
                    key={t.id}
                    to={t.route}
                    state={{ surface: 'modal' }}
                    className="vx-fallback-card"
                    style={{ backgroundColor: t.color, color: t.ink }}
                  >
                    <div className="flex h-full flex-col justify-between p-6 text-left">
                      <span className="text-sm font-bold opacity-75">{t.category}</span>
                      <span className="text-3xl font-extrabold tracking-tight">{t.brand}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* 2. Top bar with Category Header + Sign In */}
          <header className="vx-head">
            <Link
              to="/"
              className="vx-wordmark"
              onClick={() => {
                setIndexOpen(false);
                setContactOpen(false);
                scrollToIndex(0);
              }}
            >
              Pico Tools
            </Link>
            <p className="vx-tagline">{TOOLS.length} free PDF, image, AI, dev &amp; security tools</p>

            <nav className="vx-nav" aria-label="Primary categories and navigation">
              <div className="vx-head-links">
                {CATALOG_FILTER_TABS.slice(1).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => jumpToCatalog(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="vx-pill vx-auth-pill"
                onClick={() => setAuthModalMode('signin')}
              >
                {authUser ? (
                  <>
                    <span className="vx-auth-dot" aria-hidden="true" />
                    <span>{authUser.displayName?.split(' ')[0] || 'Account'}</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>

              <button
                type="button"
                className="vx-pill vx-theme-btn"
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

              <button
                type="button"
                className="vx-pill"
                aria-expanded={indexOpen}
                aria-controls="vx-index-dialog"
                onClick={() => {
                  setContactOpen(false);
                  setIndexOpen((v) => !v);
                }}
              >
                <span>Index</span>
                <sup className="vx-sup">{TOOLS.length}</sup>
              </button>

              <button
                type="button"
                className="vx-pill vx-contact-pill"
                aria-expanded={contactOpen}
                aria-controls="vx-contact-popup"
                onClick={() => {
                  setIndexOpen(false);
                  setContactOpen((v) => !v);
                }}
              >
                Contact
              </button>

              <div
                id="vx-contact-popup"
                role="dialog"
                aria-label="Contact Pico Tools"
                aria-hidden={!contactOpen}
                className={`vx-contact-pop ${contactOpen ? 'is-open' : ''}`}
              >
                <p className="vx-contact-copy">
                  We build fast, free file tools people actually enjoy using. {TOOLS.length} live
                  utilities, zero watermarks: upload, process, download.
                </p>
                <button
                  type="button"
                  className={`vx-copy-btn ${emailCopied ? 'is-copied' : ''}`}
                  onClick={handleCopyEmail}
                >
                  <span>hello@picotools.io</span>
                  <span className="vx-copy-glyph" aria-hidden="true">
                    <svg
                      className="vx-copy-svg"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="7" y="7" width="9" height="9" rx="2" />
                      <path d="M4.5 13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v.5" />
                    </svg>
                    <svg
                      className="vx-check-svg"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path className="vx-check-path" d="M4.5 10.5l3.5 3.5 7.5-8" />
                    </svg>
                  </span>
                </button>
                <span className="sr-only" aria-live="polite">
                  {emailCopied ? 'Email copied' : ''}
                </span>
                <div className="vx-contact-links">
                  <button type="button" onClick={() => jumpToCatalog('pdf')}>
                    PDF Tools
                  </button>
                  <button type="button" onClick={() => jumpToCatalog('image')}>
                    Image Tools
                  </button>
                  <button type="button" onClick={() => jumpToCatalog('ai')}>
                    AI Tools
                  </button>
                </div>
              </div>
            </nav>
          </header>

          {/* 3. Caption block (bottom left) */}
          <section className="vx-caption" aria-label="Current featured tool">
            <div className="vx-counter">
              <span className="vx-roll-win" aria-hidden="true">
                <span
                  className="vx-roll-strip"
                  style={{ transform: `translateY(${-activeIndex * 1.3}em)` }}
                >
                  {HERO_TOOLS.map((t) => (
                    <span key={t.id}>{String(t.index + 1).padStart(2, '0')}</span>
                  ))}
                </span>
              </span>
              <span className="sr-only">
                {String(activeIndex + 1).padStart(2, '0')}
              </span>
              <span>/ {HERO_TOOLS.length}</span>
            </div>

            <div className="vx-meta-stack">
              {HERO_TOOLS.map((t) => (
                <div
                  key={t.id}
                  className={`vx-meta-item ${
                    t.index === activeIndex
                      ? 'is-active'
                      : t.index < activeIndex
                        ? 'is-before'
                        : ''
                  }`}
                >
                  {t.category} · {t.channels} · {t.badge}
                </div>
              ))}
            </div>

            <div className="vx-hint-row">
              <div className={`vx-hint ${hintGone ? 'is-gone' : ''}`}>
                Scroll to travel · click a card to open
              </div>
              <div className="vx-mobile-steps">
                <button
                  type="button"
                  className="vx-mobile-step"
                  aria-label="Previous featured tool"
                  onClick={() => handleSwipeStep(-1)}
                >
                  ←
                </button>
                <button
                  type="button"
                  className="vx-mobile-step"
                  aria-label="Next featured tool"
                  onClick={() => handleSwipeStep(1)}
                >
                  →
                </button>
              </div>
              <button
                type="button"
                className="vx-skip-btn"
                onClick={() => jumpToCatalog('all')}
              >
                <span>All {TOOLS.length} tools</span>
                <span aria-hidden="true">↓</span>
              </button>
            </div>

            <div className="vx-title-stack">
              {HERO_TOOLS.map((t) => (
                <h1
                  key={t.id}
                  className={`vx-title-item ${
                    t.index === activeIndex
                      ? 'is-active'
                      : t.index < activeIndex
                        ? 'is-before'
                        : ''
                  }`}
                  aria-hidden={t.index !== activeIndex}
                >
                  <span
                    className="vx-title-dot"
                    style={{ backgroundColor: t.color }}
                    aria-hidden="true"
                  />
                  <span>{t.brand}</span>
                </h1>
              ))}
            </div>
          </section>

          {/* 4. Vertical progress meter (right edge) */}
          <aside className="vx-meter" aria-label="Tool progress">
            <div className="vx-ticks">
              {HERO_TOOLS.map((t) => {
                const isCurrent = t.index === activeIndex;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`vx-tick ${isCurrent ? 'is-active' : ''}`}
                    aria-label={`Jump to ${t.brand}`}
                    onClick={() => scrollToIndex(t.index)}
                  >
                    <span
                      className="vx-tick-line"
                      style={isCurrent ? { backgroundColor: t.color } : undefined}
                    />
                    <span className="vx-tick-tip">{t.brand}</span>
                  </button>
                );
              })}
            </div>
            <div className="vx-bar" aria-hidden="true">
              <div ref={barFillRef} className="vx-bar-fill" />
            </div>
          </aside>

          {/* 5. Follow pill */}
          <div ref={followRef} className="vx-follow" aria-hidden="true">
            <span className="vx-follow-inner">
              <span ref={followDotRef} className="vx-follow-dot" />
              <span ref={followBrandRef}>Merge PDF</span>
              <span className="vx-follow-view">View</span>
            </span>
          </div>

          {/* 6. Case-study / Tool workspace layer (for 14 spiral tools 0..13) */}
          <div
            role="dialog"
            aria-modal={isHeroCaseOpen}
            aria-label={openToolSpec.brand}
            aria-hidden={!isHeroCaseOpen}
            className={`vx-case ${isHeroCaseOpen ? 'is-open' : ''}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeTool();
            }}
          >
            <div ref={slotRef} className="vx-slot" aria-hidden="true" />

            <button
              type="button"
              className="vx-close-btn"
              aria-label="Close tool"
              tabIndex={isHeroCaseOpen ? 0 : -1}
              onClick={closeTool}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M3 3l10 10M13 3L3 13" />
              </svg>
            </button>

            <div ref={panelRef} className="vx-panel">
              <div className="vx-reveal vx-case-kicker" style={{ '--i': 0 } as React.CSSProperties}>
                <span
                  className="vx-case-dot"
                  style={{ backgroundColor: openToolSpec.color }}
                  aria-hidden="true"
                />
                <span>
                  Tool {String(openToolSpec.index + 1).padStart(2, '0')} / {TOOLS.length} ·{' '}
                  {openToolSpec.badge}
                </span>
              </div>

              <h2 className="vx-reveal vx-case-brand" style={{ '--i': 1 } as React.CSSProperties}>
                {openToolSpec.brand}
              </h2>

              <p className="vx-reveal vx-case-title" style={{ '--i': 2 } as React.CSSProperties}>
                {openToolSpec.title}
              </p>

              <p className="vx-reveal vx-case-desc" style={{ '--i': 3 } as React.CSSProperties}>
                {openToolSpec.description}
              </p>

              <div className="vx-reveal vx-stats" style={{ '--i': 4 } as React.CSSProperties}>
                <div>
                  <div className="vx-stat-val">{statDisplay[0]}</div>
                  <div className="vx-stat-lbl">{openToolSpec.stats[0].label}</div>
                </div>
                <div>
                  <div className="vx-stat-val">{statDisplay[1]}</div>
                  <div className="vx-stat-lbl">{openToolSpec.stats[1].label}</div>
                </div>
              </div>

              <div className="vx-reveal vx-specs" style={{ '--i': 5 } as React.CSSProperties}>
                <div className="vx-spec-row">
                  <span className="vx-spec-k">Category</span>
                  <span className="vx-spec-v">{openToolSpec.category}</span>
                </div>
                <div className="vx-spec-row">
                  <span className="vx-spec-k">Capabilities</span>
                  <span className="vx-spec-v">{openToolSpec.channels}</span>
                </div>
              </div>

              <div className="vx-reveal" style={{ '--i': 6 } as React.CSSProperties}>
                {isHeroCaseOpen && (
                  <Suspense fallback={<div className="vx-tool-box text-[13px] text-[var(--mute)]">Loading workspace…</div>}>
                    <ToolWorkspace tool={openToolSpec} onRunRecorded={handleRunRecorded} />
                  </Suspense>
                )}
              </div>

              <div className="vx-reveal vx-actions" style={{ '--i': 7 } as React.CSSProperties}>
                <button
                  type="button"
                  className="vx-primary-cta"
                  onClick={closeTool}
                >
                  <span>Back to Vortex</span>
                  <span className="vx-cta-arrow" aria-hidden="true">
                    ↗
                  </span>
                </button>
                <button
                  type="button"
                  className="tw-btn-outline"
                  onClick={() => handleCopyToolShare(openToolSpec.route)}
                >
                  {shareCopied ? 'Link Copied' : 'Share Link'}
                </button>
                <button
                  type="button"
                  className="vx-nav-round"
                  aria-label="Previous tool"
                  onClick={() => openTool((openIndex ?? 0) - 1)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M10 3L5 8l5 5" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="vx-nav-round"
                  aria-label="Next tool"
                  onClick={() => openTool((openIndex ?? 0) + 1)}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M6 3l5 5-5 5" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {/* 7. Index list dialog (all 40 tools) */}
          <div
            id="vx-index-dialog"
            role="dialog"
            aria-label={`All ${TOOLS.length} Pico Tools utilities`}
            aria-hidden={!indexOpen}
            className={`vx-index ${indexOpen ? 'is-open' : ''}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setIndexOpen(false);
            }}
          >
            <div ref={indexListRef} className="vx-index-list">
              {TOOLS.map((t, i) => (
                <Link
                  key={t.id}
                  to={t.route}
                  state={{ surface: t.index < HERO_TOOLS.length ? 'hero' : 'modal' }}
                  tabIndex={indexOpen ? 0 : -1}
                  className={`vx-index-row ${t.index === activeIndex ? 'is-current' : ''}`}
                  style={{ '--i': Math.min(i, 16) } as React.CSSProperties}
                  onMouseEnter={() => {
                    if (t.index < HERO_TOOLS.length) scrollToIndex(t.index);
                  }}
                  onFocus={() => {
                    if (t.index < HERO_TOOLS.length) scrollToIndex(t.index);
                  }}
                  onClick={() => {
                    setIndexOpen(false);
                    setContactOpen(false);
                  }}
                >
                  <span className="vx-idx-num">{String(i + 1).padStart(2, '0')}</span>
                  <span
                    className="vx-idx-dot"
                    style={{ backgroundColor: t.color }}
                    aria-hidden="true"
                  />
                  <span className="vx-idx-brand">{t.brand}</span>
                  <span className="vx-idx-title">{t.title}</span>
                  <span className="vx-idx-cat">{t.category}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <WebsiteSections
        tools={TOOLS}
        theme={theme}
        selectedGroup={selectedGroup}
        onSelectGroup={setSelectedGroup}
        onToggleTheme={onToggleTheme}
        onScrollToHero={() => {
          closeTool();
          scrollToIndex(0, false);
        }}
        user={authUser}
        favorites={favorites}
        onToggleFavorite={handleToggleFavorite}
        recentRuns={recentRuns}
        cloudSynced={cloudSynced}
        onOpenAuth={(mode) => setAuthModalMode(mode)}
        onSignOut={() => {
          void signOutUser();
          setAuthUser(null);
          setCloudSynced(false);
          setRecentRuns([]);
        }}
      />

      {/* Dedicated Split-Pane Modal Workbench for tools 15..30 (index 14..29) */}
      {isModalCaseOpen && (
        <div
          className="tw-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={openToolSpec.brand}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeTool();
          }}
        >
          <div ref={modalBodyRef} className="tw-tool-modal">
            <div className="tw-tool-modal-visual">
              <ToolCardThumbnail tool={openToolSpec} />

              <div className="tw-tool-modal-meta">
                <div className="vx-case-kicker">
                  <span
                    className="vx-case-dot"
                    style={{ backgroundColor: openToolSpec.color }}
                    aria-hidden="true"
                  />
                  <span>
                    Tool {String(openToolSpec.index + 1).padStart(2, '0')} / {TOOLS.length} ·{' '}
                    {openToolSpec.badge}
                  </span>
                </div>

                <h2 className="tw-tool-modal-brand">{openToolSpec.brand}</h2>
                <p className="tw-tool-modal-title">{openToolSpec.title}</p>
                <p className="tw-tool-modal-desc">{openToolSpec.description}</p>

                <div className="vx-stats">
                  <div>
                    <div className="vx-stat-val">{statDisplay[0]}</div>
                    <div className="vx-stat-lbl">{openToolSpec.stats[0].label}</div>
                  </div>
                  <div>
                    <div className="vx-stat-val">{statDisplay[1]}</div>
                    <div className="vx-stat-lbl">{openToolSpec.stats[1].label}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="tw-tool-modal-work">
              <div className="tw-tool-modal-bar">
                <span className="tw-tool-modal-cat">
                  {openToolSpec.category} · {openToolSpec.channels}
                </span>
                <div className="tw-tool-modal-bar-actions">
                  <button
                    type="button"
                    className="tw-btn-outline"
                    onClick={() => handleCopyToolShare(openToolSpec.route)}
                  >
                    {shareCopied ? 'Link Copied' : 'Share'}
                  </button>
                  <button
                    type="button"
                    className={`tw-btn-outline tw-modal-fav ${
                      favorites.includes(openToolSpec.id) ? 'is-fav' : ''
                    }`}
                    onClick={() => handleToggleFavorite(openToolSpec.id)}
                  >
                    {favorites.includes(openToolSpec.id) ? '★ Saved' : '☆ Save'}
                  </button>
                  <button
                    type="button"
                    className="tw-modal-close"
                    aria-label="Close tool"
                    onClick={closeTool}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      aria-hidden="true"
                    >
                      <path d="M3 3l10 10M13 3L3 13" />
                    </svg>
                  </button>
                </div>
              </div>

              <Suspense fallback={<div className="vx-tool-box text-[13px] text-[var(--mute)]">Loading workspace…</div>}>
                <ToolWorkspace tool={openToolSpec} onRunRecorded={handleRunRecorded} />
              </Suspense>

              <div className="vx-actions">
                <button type="button" className="vx-primary-cta" onClick={closeTool}>
                  <span>Back to Catalog</span>
                  <span className="vx-cta-arrow" aria-hidden="true">
                    ↗
                  </span>
                </button>
                <button
                  type="button"
                  className="vx-nav-round"
                  aria-label="Previous tool"
                  onClick={() => openTool((openIndex ?? 0) - 1, 'modal')}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M10 3L5 8l5 5" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="vx-nav-round"
                  aria-label="Next tool"
                  onClick={() => openTool((openIndex ?? 0) + 1, 'modal')}
                >
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 3l5 5-5 5" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {authModalMode !== null && (
        <Suspense fallback={null}>
          <AuthModal
            open={authModalMode !== null}
            initialMode={authModalMode}
            onClose={() => setAuthModalMode(null)}
            onLocalSignIn={handleLocalSignIn}
            onServerAuthSuccess={handleServerAuthSuccess}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const location = useLocation();

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Sync theme to document & meta theme-color across all routes
  useEffect(() => {
    const color = theme === 'light' ? '#f5f3f2' : '#0d0809';
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', color);
    try {
      localStorage.setItem('rw-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // Dynamic On-Page & Technical SEO metadata + JSON-LD per permalink route
  useLayoutEffect(() => {
    const pathname = location.pathname.replace(/\/+$/, '') || '/';
    let title = DEFAULT_DOCUMENT_TITLE;
    let description = DEFAULT_META_DESCRIPTION;
    let canonical = 'https://www.picotools.tech/';
    let jsonLd: Record<string, unknown>;

    if (pathname === '/privacy-policy') {
      title = 'Privacy Policy — Zero-Storage Guarantee | Pico Tools';
      description =
        'Pico Tools Privacy Policy: ephemeral in-memory file processing, zero server storage, HTTPS HSTS & strict CSP protection.';
      canonical = 'https://www.picotools.tech/privacy-policy';
      jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebPage',
            name: title,
            url: canonical,
            description,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.picotools.tech/' },
              { '@type': 'ListItem', position: 2, name: 'Privacy Policy', item: canonical },
            ],
          },
        ],
      };
    } else if (pathname === '/about') {
      title = 'About Us — Free PDF, Image & AI Studio | Pico Tools';
      description = `About Pico Tools: ${TOOLS.length} fast online file & AI tools with zero daily limits, zero watermarks, and instant browser exports.`;
      canonical = 'https://www.picotools.tech/about';
      jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'AboutPage',
            name: title,
            url: canonical,
            description,
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.picotools.tech/' },
              { '@type': 'ListItem', position: 2, name: 'About Us', item: canonical },
            ],
          },
        ],
      };
    } else {
      const slugMatch = pathname.match(/^\/(?:tools\/)?([^/]+)$/);
      const matchedTool = slugMatch ? findToolBySlug(TOOLS, slugMatch[1]) : undefined;
      if (matchedTool) {
        title = getDocumentTitleForTool(matchedTool);
        description = getMetaDescriptionForTool(matchedTool);
        canonical = `https://www.picotools.tech${matchedTool.route}`;
        jsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'SoftwareApplication',
              name: matchedTool.brand,
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'All',
              url: canonical,
              description,
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'USD',
              },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.picotools.tech/' },
                { '@type': 'ListItem', position: 2, name: matchedTool.brand, item: canonical },
              ],
            },
          ],
        };
      } else {
        jsonLd = {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'WebApplication',
              name: 'Pico Tools',
              url: canonical,
              applicationCategory: 'UtilitiesApplication',
              operatingSystem: 'All',
              description,
              offers: {
                '@type': 'Offer',
                price: '0',
                priceCurrency: 'USD',
              },
            },
            {
              '@type': 'FAQPage',
              mainEntity: WEBSITE_FAQS.map((faq) => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: faq.answer,
                },
              })),
            },
          ],
        };
      }
    }

    document.title = title;
    setMetaAttr('meta[name="description"]', description);
    setMetaAttr('link[rel="canonical"]', canonical);
    setMetaAttr('meta[property="og:url"]', canonical);
    setMetaAttr('meta[property="og:title"]', title);
    setMetaAttr('meta[property="og:description"]', description);
    setMetaAttr('meta[name="twitter:title"]', title);
    setMetaAttr('meta[name="twitter:description"]', description);
    const ldEl = document.getElementById('pico-jsonld');
    if (ldEl) {
      ldEl.textContent = JSON.stringify(jsonLd);
    }
  }, [location.pathname]);

  return (
    <Routes>
      <Route path="/" element={<PicoToolsShell theme={theme} onToggleTheme={toggleTheme} />} />
      <Route
        path="/privacy-policy"
        element={
          <Suspense fallback={<div className="min-h-screen bg-[var(--bg)]" />}>
            <LegalPage page="privacy" theme={theme} onToggleTheme={toggleTheme} />
          </Suspense>
        }
      />
      <Route
        path="/about"
        element={
          <Suspense fallback={<div className="min-h-screen bg-[var(--bg)]" />}>
            <LegalPage page="about" theme={theme} onToggleTheme={toggleTheme} />
          </Suspense>
        }
      />
      <Route
        path="/tools/:toolSlug"
        element={<PicoToolsShell theme={theme} onToggleTheme={toggleTheme} />}
      />
      <Route
        path="/:toolSlug"
        element={<PicoToolsShell theme={theme} onToggleTheme={toggleTheme} />}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
