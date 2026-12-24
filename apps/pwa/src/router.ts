import './styles/20-pages/checkin-venue.css';
import { createNav, setActiveNav } from './components/nav';
import { consumeRouteInvalidation, clearRouteInvalidations } from './route-invalidation';
import { store } from './store/index';
import { createVnDishArt } from './ui/vn-icon';
import { logger } from './utils/logger';
import { THUMB_CACHE_NAME } from './utils/memory-image-loader';

export interface RoutePage {
  element: HTMLElement;
  activate?: () => void;
  deactivate?: () => void;
  destroy?: () => void;
}

type RouteFactory = () => HTMLElement | RoutePage | Promise<HTMLElement | RoutePage>;
type Routes = Record<string, RouteFactory>;

interface CachedPage {
  page: RoutePage;
  container: HTMLElement;
  scrollX: number;
  scrollY: number;
  cachedAt: number;
}

interface AppShell {
  pageHost: HTMLElement;
  navHost: HTMLElement;
}

const AUTO_REVALIDATE_ROUTES = new Set(['/app/home', '/app/memories']);
const AUTO_REVALIDATE_AFTER_MS = 15_000;
const APP_HISTORY_STATE_KEY = '__checkInLoveAppHistory';
const STANDALONE_FLOW_ROUTES = new Set(['/app/onboarding', '/app/google-onboarding']);
const HIDE_NAV_ROUTES = new Set(['/app/recap', '/app/recap-album']);
const CHUNK_RECOVERY_PARAM = '__chunk_recovery';
const CHUNK_RECOVERY_SESSION_KEY = 'lovecheck:chunk-recovery:v1';

function isAppShellRoute(path: string): boolean {
  return path.startsWith('/app/') && !STANDALONE_FLOW_ROUTES.has(path);
}

function shouldShowNavForRoute(path: string): boolean {
  return isAppShellRoute(path) && !HIDE_NAV_ROUTES.has(path);
}

function isDynamicImportFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /failed to fetch dynamically imported module|importing a module script failed|loading chunk|chunk load error|err_aborted/i.test(message);
}

function hasChunkRecoveryMarker(): boolean {
  return new URLSearchParams(window.location.search).has(CHUNK_RECOVERY_PARAM);
}

async function recoverFromDynamicImportFailure(): Promise<boolean> {
  // A broken asset can be caused by a stale service-worker cache after a deploy.
  // Clear only the app shell caches; authentication lives in localStorage and is
  // deliberately untouched here.
  if (hasChunkRecoveryMarker()) return false;

  try {
    if (sessionStorage.getItem(CHUNK_RECOVERY_SESSION_KEY) === window.location.pathname) return false;
    sessionStorage.setItem(CHUNK_RECOVERY_SESSION_KEY, window.location.pathname);
  } catch {
    // The URL marker below still prevents an infinite reload loop when storage is unavailable.
  }

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    await registration?.update();
  } catch {
    // A service worker is optional; a network reload is still useful without one.
  }

  try {
    if ('caches' in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames
        .filter((name) => name.startsWith('lovecheck-') && name !== THUMB_CACHE_NAME)
        .map((name) => caches.delete(name)));
    }
  } catch {
    // Cache Storage can be unavailable in some Android WebViews.
  }

  const url = new URL(window.location.href);
  url.searchParams.set(CHUNK_RECOVERY_PARAM, String(Date.now()));
  window.location.replace(`${url.pathname}${url.search}${url.hash}`);
  return true;
}

function clearChunkRecoveryMarker(): void {
  try {
    sessionStorage.removeItem(CHUNK_RECOVERY_SESSION_KEY);
  } catch {
    // Ignore unavailable session storage.
  }

  const url = new URL(window.location.href);
  if (!url.searchParams.has(CHUNK_RECOVERY_PARAM)) return;
  url.searchParams.delete(CHUNK_RECOVERY_PARAM);
  history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
}

type AppHistoryKind = 'boundary' | 'route' | 'layer';
export type HistoryLayerCloseReason = 'back' | 'replace' | 'navigation';

interface AppHistoryState {
  app: true;
  kind: AppHistoryKind;
  path: string;
  layerId?: string;
}

interface HistoryLayer {
  id: string;
  close: (reason: HistoryLayerCloseReason) => void;
}

let routes: Routes = {};
let currentPath = '';
let currentElement: HTMLElement | null = null;
let currentPage: RoutePage | null = null;
let shell: AppShell | null = null;
let navigationVersion = 0;
const pageCache = new Map<string, CachedPage>();
let currentHistoryState: AppHistoryState | null = null;
let activeHistoryLayer: HistoryLayer | null = null;
let appBoundarySeeded = false;
let historyLayerSequence = 0;

export function getCurrentPath(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function readAppHistoryState(value: unknown = history.state): AppHistoryState | null {
  if (!value || typeof value !== 'object') return null;
  const wrapped = (value as Record<string, unknown>)[APP_HISTORY_STATE_KEY];
  if (!wrapped || typeof wrapped !== 'object') return null;

  const candidate = wrapped as Partial<AppHistoryState>;
  if (candidate.app !== true || typeof candidate.path !== 'string') return null;
  if (candidate.kind !== 'boundary' && candidate.kind !== 'route' && candidate.kind !== 'layer') return null;
  if (candidate.kind === 'layer' && typeof candidate.layerId !== 'string') return null;
  return candidate as AppHistoryState;
}

function withoutAppHistoryState(value: unknown = history.state): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const next = { ...(value as Record<string, unknown>) };
  delete next[APP_HISTORY_STATE_KEY];
  return next;
}

function createAppHistoryState(kind: AppHistoryKind, path: string, layerId?: string): AppHistoryState {
  return { app: true, kind, path, ...(layerId ? { layerId } : {}) };
}

function writeAppHistoryState(
  method: 'push' | 'replace',
  state: AppHistoryState,
  url = state.path,
): void {
  const next = withoutAppHistoryState();
  next[APP_HISTORY_STATE_KEY] = state;
  if (method === 'replace') history.replaceState(next, '', url);
  else history.pushState(next, '', url);
  currentHistoryState = state;
}

function writeRouteHistory(path: string, replace: boolean): void {
  const target = new URL(path, window.location.origin);
  const nextPath = target.pathname + target.search;
  const state = withoutAppHistoryState();
  const appRoute = isAppShellRoute(target.pathname);
  const appState = appRoute && appBoundarySeeded
    ? createAppHistoryState('route', nextPath)
    : null;

  if (appState) state[APP_HISTORY_STATE_KEY] = appState;
  if (replace) history.replaceState(state, '', nextPath);
  else history.pushState(state, '', nextPath);
  currentHistoryState = appState;
}

function ensureAppHistoryBoundary(path: string): void {
  const target = new URL(path, window.location.origin);
  if (!store.isAuthenticated() || !isAppShellRoute(target.pathname)) return;

  const nextPath = target.pathname + target.search;
  if (appBoundarySeeded) {
    const existing = readAppHistoryState();
    if (!existing || existing.kind === 'boundary') {
      writeAppHistoryState('replace', createAppHistoryState('route', nextPath), nextPath);
    } else {
      currentHistoryState = existing;
    }
    return;
  }

  appBoundarySeeded = true;
  writeAppHistoryState('replace', createAppHistoryState('boundary', nextPath), nextPath);
  writeAppHistoryState('push', createAppHistoryState('route', nextPath), nextPath);
}

function closeActiveHistoryLayerForNavigation(): void {
  const layer = activeHistoryLayer;
  if (!layer) return;
  activeHistoryLayer = null;
  layer.close('navigation');
  writeRouteHistory(getCurrentPath(), true);
}

export function openHistoryLayer(close: (reason: HistoryLayerCloseReason) => void): string {
  const path = getCurrentPath();
  ensureAppHistoryBoundary(path);
  const id = 'layer-' + Date.now() + '-' + (++historyLayerSequence);

  if (activeHistoryLayer) {
    const previous = activeHistoryLayer;
    activeHistoryLayer = null;
    previous.close('replace');
    writeAppHistoryState('replace', createAppHistoryState('layer', path, id), path);
  } else {
    writeAppHistoryState('push', createAppHistoryState('layer', path, id), path);
  }

  activeHistoryLayer = { id, close };
  return id;
}

export function closeHistoryLayer(id: string): void {
  if (activeHistoryLayer?.id !== id) return;
  activeHistoryLayer = null;
  const state = readAppHistoryState();
  if (state?.kind === 'layer' && state.layerId === id) history.back();
}

export function navigate(path: string, replace = false): void {
  const target = new URL(path, window.location.origin);
  const nextPath = `${target.pathname}${target.search}`;

  closeActiveHistoryLayerForNavigation();

  if (nextPath === getCurrentPath()) {
    void renderRoute(target.pathname, nextPath);
    return;
  }

  writeRouteHistory(nextPath, replace);
  void renderRoute(target.pathname, nextPath);
}

/** Removes authenticated DOM and its in-memory UI state. */
export function clearPageCache(): void {
  for (const cached of pageCache.values()) {
    cached.page.destroy?.();
    cached.container.remove();
  }
  pageCache.clear();
  clearRouteInvalidations();
  if (currentPath.startsWith('/app/')) {
    currentElement = null;
    currentPage = null;
  }
}

export function initRouter(nextRoutes: Routes): void {
  routes = nextRoutes;
  ensureShell();
  currentHistoryState = readAppHistoryState();
  ensureAppHistoryBoundary(getCurrentPath());

  window.addEventListener('popstate', (event) => {
    const previousState = currentHistoryState;
    let nextState = readAppHistoryState(event.state);
    currentHistoryState = nextState;

    // Leaving the placeholder entry pushed while the native camera is open: the page on
    // screen never changed, and rendering it again could rebuild it and drop the new photo.
    if (
      previousState?.kind === 'route'
      && nextState?.kind === 'route'
      && previousState.path === nextState.path
      && nextState.path === currentPath
    ) {
      return;
    }

    if (previousState?.kind === 'layer') {
      const layer = activeHistoryLayer;
      activeHistoryLayer = null;
      if (layer && layer.id === previousState.layerId) layer.close('back');
    }

    if (nextState?.kind === 'layer' && activeHistoryLayer?.id !== nextState.layerId) {
      writeRouteHistory(getCurrentPath(), true);
      nextState = currentHistoryState;
    }

    if (
      nextState?.kind === 'boundary'
      && store.isAuthenticated()
      && window.location.pathname.startsWith('/app/')
    ) {
      const fallbackPath = previousState?.path?.startsWith('/app/')
        ? previousState.path
        : '/app/home';
      const fallback = new URL(fallbackPath, window.location.origin);
      const normalized = fallback.pathname + fallback.search;
      writeAppHistoryState('replace', createAppHistoryState('boundary', normalized), normalized);
      writeAppHistoryState('push', createAppHistoryState('route', normalized), normalized);
      void renderRoute(fallback.pathname, normalized);
      return;
    }

    void renderRoute(window.location.pathname, getCurrentPath());
  });

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a');
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return;

    const href = anchor.getAttribute('href');
    if (!href || href.startsWith('#') || /^(?:https?:|mailto:|tel:|data:)/i.test(href)) return;

    const target = new URL(href, window.location.origin);
    if (target.origin !== window.location.origin) return;

    event.preventDefault();
    navigate(`${target.pathname}${target.search}`);
  });

  void renderRoute(window.location.pathname, getCurrentPath());
}

function ensureShell(): AppShell | null {
  if (shell) return shell;

  const app = document.getElementById('app');
  if (!app) return null;

  const appShell = document.createElement('div');
  appShell.id = 'app-shell';
  appShell.className = 'app-shell';

  const pageHost = document.createElement('main');
  pageHost.id = 'page-host';
  pageHost.setAttribute('aria-live', 'polite');

  const navHost = document.createElement('div');
  navHost.id = 'navigation-root';
  navHost.appendChild(createNav());

  const modalRoot = document.createElement('div');
  modalRoot.id = 'modal-root';

  const toastRoot = document.createElement('div');
  toastRoot.id = 'toast-root';

  appShell.append(pageHost, navHost, modalRoot, toastRoot);
  app.replaceChildren(appShell);
  shell = { pageHost, navHost };
  return shell;
}

function resolveRoute(path: string): string {
  if (routes[path]) return path;
  const normalized = path.endsWith('/') && path !== '/' ? path.slice(0, -1) : path;
  return routes[normalized] ? normalized : '/';
}

function getRedirect(path: string): string | null {
  const authenticated = store.isAuthenticated();
  const appRoute = path.startsWith('/app/');
  const authRoute = path === '/onboarding' || path === '/login' || path === '/';

  if (appRoute && !authenticated) return '/onboarding';
  if (authRoute && authenticated) return '/app/home';
  return null;
}

function saveCurrentScroll(): void {
  const cached = pageCache.get(currentPath);
  if (cached) {
    cached.scrollX = window.scrollX;
    cached.scrollY = window.scrollY;
  }
}

function createPageContainer(path: string, page: RoutePage): HTMLElement {
  const container = document.createElement('section');
  container.className = 'route-page';
  container.dataset.routePage = path;
  setPageVisibility(container, false);
  container.appendChild(page.element);
  return container;
}

function setPageVisibility(container: HTMLElement, visible: boolean): void {
  container.hidden = !visible;
  container.toggleAttribute('inert', !visible);
  container.setAttribute('aria-hidden', visible ? 'false' : 'true');
  container.classList.toggle('is-active', visible);
}

function setOnlyActivePage(host: HTMLElement, activeContainer: HTMLElement): void {
  host.querySelectorAll<HTMLElement>('[data-route-page]').forEach((container) => {
    setPageVisibility(container, container === activeContainer);
  });
}

function shouldRevalidateCachedRoute(path: string, cached: CachedPage): boolean {
  if (consumeRouteInvalidation(path)) return true;
  return AUTO_REVALIDATE_ROUTES.has(path) && Date.now() - cached.cachedAt >= AUTO_REVALIDATE_AFTER_MS;
}

function evictCachedRoute(path: string, cached: CachedPage): void {
  cached.page.destroy?.();
  cached.container.remove();
  pageCache.delete(path);

  if (currentPage === cached.page) {
    currentPage = null;
    currentElement = null;
  }
}

function isPromiseLike<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof value === 'object' && value !== null && typeof (value as Promise<T>).then === 'function';
}

function createRouteLoader(): HTMLElement {
  const loader = document.createElement('div');
  loader.className = 'p-route-loader';
  loader.setAttribute('role', 'status');
  loader.setAttribute('aria-live', 'polite');
  loader.setAttribute('aria-label', 'Đang tải trang...');
  loader.appendChild(createVnDishArt('pho-bo', { size: 56, bounce: true }));
  const label = document.createElement('span');
  label.className = 'p-route-loader__label';
  label.textContent = 'Đang mở trang...';
  loader.appendChild(label);
  return loader;
}

function clearRouteLoaders(host: HTMLElement): void {
  host.querySelectorAll('.p-route-loader').forEach((el) => el.remove());
}

async function renderRoute(path: string, locationPath = getCurrentPath()): Promise<void> {
  const activeShell = ensureShell();
  if (!activeShell) return;

  const version = ++navigationVersion;
  const redirect = getRedirect(path);
  if (redirect) {
    navigate(redirect, true);
    return;
  }

  const resolvedPath = resolveRoute(path);
  const location = new URL(locationPath, window.location.origin);
  const pageKey = `${resolvedPath}${location.search}`;
  if (isAppShellRoute(resolvedPath)) ensureAppHistoryBoundary(getCurrentPath());
  const factory = routes[resolvedPath];
  if (!factory) {
    renderMessage(activeShell.pageHost, 'Không tìm thấy trang', 'Trang này không tồn tại.');
    return;
  }

  const isAppRoute = isAppShellRoute(resolvedPath);
  saveCurrentScroll();

  try {
    let nextPage: RoutePage;
    let nextContainer: HTMLElement;
    let restoredScroll: Pick<CachedPage, 'scrollX' | 'scrollY'> | undefined;
    let cachedPage: CachedPage | undefined;

    if (isAppRoute) {
      cachedPage = pageCache.get(pageKey);
      if (cachedPage && shouldRevalidateCachedRoute(resolvedPath, cachedPage)) {
        restoredScroll = { scrollX: cachedPage.scrollX, scrollY: cachedPage.scrollY };
        evictCachedRoute(pageKey, cachedPage);
        cachedPage = undefined;
      } else if (!cachedPage) {
        // Consume an invalidation created before the page was mounted.
        consumeRouteInvalidation(resolvedPath);
      }
    }

    if (cachedPage) {
      nextPage = cachedPage.page;
      nextContainer = cachedPage.container;
      restoredScroll = cachedPage;
    } else {
      const rawResult = factory();
      let resolvedResult: HTMLElement | RoutePage;
      if (isPromiseLike(rawResult)) {
        clearRouteLoaders(activeShell.pageHost);
        const loader = createRouteLoader();
        activeShell.pageHost.appendChild(loader);
        try {
          resolvedResult = await rawResult;
        } finally {
          loader.remove();
        }
      } else {
        resolvedResult = rawResult;
      }
      if (version !== navigationVersion) return;

      nextPage = normalizeRoutePage(resolvedResult);

      nextContainer = createPageContainer(pageKey, nextPage);

      if (isAppRoute) {
        pageCache.set(pageKey, {
          page: nextPage,
          container: nextContainer,
          scrollX: restoredScroll?.scrollX ?? 0,
          scrollY: restoredScroll?.scrollY ?? 0,
          cachedAt: Date.now(),
        });
      }
    }

    if (version !== navigationVersion) return;

    const previousRoutePath = currentPath;
    const commitDomSwap = () => {
      clearRouteLoaders(activeShell.pageHost);
      if (isAppRoute && currentElement && !previousRoutePath.startsWith('/app/')) {
        currentElement.remove();
        currentElement = null;
      }
      if (!isAppRoute) {
        clearPageCache();
        activeShell.pageHost.replaceChildren();
      }
      if (currentPage && currentPage !== nextPage) currentPage.deactivate?.();

      const showNav = shouldShowNavForRoute(resolvedPath);
      activeShell.navHost.hidden = !showNav;
      if (showNav) {
        document.documentElement.removeAttribute('data-fullscreen-route');
      } else {
        document.documentElement.setAttribute('data-fullscreen-route', 'true');
      }
      const devHelper = document.getElementById('dev-helper-root');
      // Dev Helper is a global development overlay. It must remain available
      // on standalone auth/setup pages as well as regular app routes.
      if (devHelper) devHelper.style.display = '';
      if (showNav) setActiveNav(resolvedPath);
      if (!nextContainer.isConnected) activeShell.pageHost.appendChild(nextContainer);
      setOnlyActivePage(activeShell.pageHost, nextContainer);

      currentPath = pageKey;
      currentElement = nextContainer;
      currentPage = nextPage;
      nextPage.activate?.();
      clearChunkRecoveryMarker();
    };

    commitDomSwap();

    const nextLeft = restoredScroll?.scrollX ?? 0;
    const nextTop = restoredScroll?.scrollY ?? 0;
    if (window.scrollX !== nextLeft || window.scrollY !== nextTop) {
      window.scrollTo({
        left: nextLeft,
        top: nextTop,
        behavior: 'auto',
      });
    }
  } catch (error) {
    if (version !== navigationVersion) return;
    logger.error(`[Router] Failed to render route: ${resolvedPath}`, error);
    if (isDynamicImportFailure(error)) {
      if (await recoverFromDynamicImportFailure()) return;
      renderMessage(activeShell.pageHost, 'Ứng dụng vừa được cập nhật', 'Hãy tải lại trang để dùng phiên bản mới nhất.');
      return;
    }
    renderMessage(activeShell.pageHost, 'Có lỗi xảy ra', 'Vui lòng thử lại.');
  }
}

function normalizeRoutePage(result: HTMLElement | RoutePage): RoutePage {
  if (!(result instanceof HTMLElement)) return result;

  const page = result as HTMLElement & Partial<Omit<RoutePage, 'element'>>;
  return {
    element: page,
    activate: page.activate,
    deactivate: page.deactivate,
    destroy: page.destroy,
  };
}

function renderMessage(host: HTMLElement, title: string, description: string): void {
  clearPageCache();
  const page = document.createElement('div');
  page.className = 'page page-no-nav route-message';
  const heading = document.createElement('h1');
  heading.textContent = title;
  const copy = document.createElement('p');
  copy.textContent = description;
  page.append(heading, copy);
  const container = createPageContainer('route-error', { element: page });
  host.replaceChildren(container);
  setOnlyActivePage(host, container);
  currentElement = container;
  currentPage = { element: page };
}
