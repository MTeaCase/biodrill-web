import { appState } from './store.js';
import { clearModal, el, setComponentSoundEnabled } from './ui/components.js';
import { renderHomeScreen } from './screens/home.js';
import { createJudgeSession } from './screens/judge.js';
import { createBlankSession } from './screens/blank.js';
import { renderLessonListScreen } from './screens/lesson_list.js';
import { createResultSession } from './screens/result.js';
import { createRecordsSession } from './screens/records.js';
import { createMistakesSession } from './screens/mistakes.js';
import { createSettingsSession } from './screens/settings.js';
import { renderPrivacyScreen } from './screens/privacy.js';
import { createPointFlashcardSession } from './screens/point_flashcard.js';
import { createSearchSession } from './screens/search.js';

const appRoot = document.getElementById('app');
const themeMeta = document.getElementById('meta-theme-color');
const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

const homeUiState = {
  kind: 'book',
  selectedSeed: '',
  pointSeed: '',
  unitFilter: new Map(),
};

const stack = [];
let activeRoute = null;
let pendingTransition = '';
let themeTimer = null;

function applyTheme(mode) {
  const isDark = mode === 'dark' || (mode === 'system' && darkMedia.matches);
  const nextTheme = isDark ? 'dark' : 'light';
  const prevTheme = document.documentElement.dataset.theme;
  if (prevTheme && prevTheme !== nextTheme) {
    document.documentElement.classList.add('theme-switching');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => {
      document.documentElement.classList.remove('theme-switching');
    }, 260);
  }
  document.documentElement.dataset.theme = nextTheme;
  if (themeMeta) {
    themeMeta.setAttribute('content', isDark ? '#0A100D' : '#F4F8F1');
  }
}

darkMedia.addEventListener('change', () => {
  if (appState.theme === 'system') applyTheme('system');
});

function buildRoute(name, params = {}) {
  switch (name) {
    case 'home':
      return { name, render: () => renderHomeScreen({ state: appState, nav, uiState: homeUiState, onResume: resumePractice }) };
    case 'judge':
      return { name, ...createJudgeSession({ state: appState, nav, ...params }) };
    case 'blank':
      return { name, ...createBlankSession({ state: appState, nav, ...params }) };
    case 'lessons':
      return { name, render: () => renderLessonListScreen({ state: appState, nav, ...params }) };
    case 'result':
      return { name, ...createResultSession({ state: appState, nav, ...params }) };
    case 'records':
      return { name, ...createRecordsSession({ state: appState, nav, ...params }) };
    case 'mistakes':
      return { name, ...createMistakesSession({ state: appState, nav, ...params }) };
    case 'settings':
      return { name, ...createSettingsSession({ state: appState, nav }) };
    case 'privacy':
      return { name, render: () => renderPrivacyScreen({ nav }) };
    case 'point':
      return { name, ...createPointFlashcardSession({ state: appState, nav, ...params }) };
    case 'search':
      return { name, ...createSearchSession({ state: appState, nav, ...params }) };
    default:
      return buildRoute('home');
  }
}

function resumePractice() {
  const cp = appState.practiceCheckpoint;
  if (!cp) return;
  if (cp.kind === 'judge') {
    const book = appState.bookBySeed(cp.bookSeedId);
    const questions = cp.questionKeys.map((k) => appState.questionByKey(k)).filter(Boolean);
    if (book && questions.length > 0) {
      nav.push('judge', { book, questions, checkpoint: cp });
    } else {
      appState.clearPracticeCheckpoint();
    }
    return;
  }
  if (cp.kind === 'blank') {
    const book = appState.bookBySeed(cp.bookSeedId);
    const questions = cp.questionKeys.map((k) => appState.questionByKey(k)).filter(Boolean);
    if (book && questions.length > 0) {
      nav.push('blank', { book, questions, title: cp.title || book.name, markDone: cp.markDone, checkpoint: cp });
    } else {
      appState.clearPracticeCheckpoint();
    }
    return;
  }
  if (cp.kind === 'point') {
    const book = appState.pointBookBySeed(cp.bookSeedId);
    if (book && cp.pointKeys.length > 0) {
      nav.push('point', { book, initialFilter: cp.pointFilter, checkpoint: cp });
    } else {
      appState.clearPracticeCheckpoint();
    }
    return;
  }
  appState.clearPracticeCheckpoint();
}

const nav = {
  push(name, params) {
    clearModal();
    if (activeRoute) activeRoute._savedScrollY = window.scrollY;
    activeRoute?.onUnmount?.();
    const route = buildRoute(name, params);
    route._savedScrollY = 0;
    stack.push(route);
    activeRoute = route;
    pendingTransition = 'push';
    route.onMount?.();
    history.pushState({ depth: stack.length - 1 }, '');
    this.rerender();
    window.scrollTo({ top: 0, behavior: 'instant' });
  },

  replace(name, params) {
    clearModal();
    activeRoute?.onUnmount?.();
    const route = buildRoute(name, params);
    route._savedScrollY = 0;
    if (stack.length > 0) stack[stack.length - 1] = route;
    else stack.push(route);
    activeRoute = route;
    pendingTransition = 'replace';
    route.onMount?.();
    this.rerender();
    window.scrollTo({ top: 0, behavior: 'instant' });
  },

  pop() {
    clearModal();
    if (stack.length <= 1) return;
    activeRoute?.onUnmount?.();
    stack.pop();
    activeRoute = stack[stack.length - 1];
    pendingTransition = 'pop';
    activeRoute.onMount?.();
    this.rerender();
    window.scrollTo({ top: activeRoute._savedScrollY ?? 0, behavior: 'instant' });
  },

  popToRoot() {
    clearModal();
    if (stack.length <= 1) return;
    activeRoute?.onUnmount?.();
    stack.splice(1);
    activeRoute = stack[0];
    pendingTransition = 'pop';
    activeRoute.onMount?.();
    this.rerender();
    window.scrollTo({ top: activeRoute._savedScrollY ?? 0, behavior: 'instant' });
  },

  rerender() {
    if (!activeRoute || !appRoot) return;
    const node = activeRoute.render();
    if (pendingTransition) {
      node.classList.add(`page-enter-${pendingTransition}`);
      pendingTransition = '';
    }
    appRoot.innerHTML = '';
    appRoot.appendChild(node);
  },
};

window.addEventListener('popstate', () => {
  if (stack.length > 1) {
    nav.pop();
  }
});

let lastWide = window.innerWidth >= 1000;
window.addEventListener('resize', () => {
  const wide = window.innerWidth >= 1000;
  if (wide !== lastWide) {
    lastWide = wide;
    if (activeRoute && (activeRoute.name === 'records' || activeRoute.name === 'mistakes')) {
      nav.rerender();
    }
  }
});

function renderBootError(error) {
  if (!appRoot) return;
  appRoot.innerHTML = '';
  appRoot.appendChild(
    el(
      'div',
      { className: 'page-shell', style: { paddingTop: '36px' } },
      el('div', { style: { fontSize: '22px', fontWeight: '800', marginBottom: '12px' } }, '启动失败'),
      el(
        'div',
        { className: 'card-body-text', style: { marginBottom: '12px' } },
        '题库或页面资源加载失败，请检查部署路径与静态资源目录是否完整。'
      ),
      el(
        'pre',
        {
          style: {
            whiteSpace: 'pre-wrap',
            fontSize: '12.5px',
            color: 'var(--judge-false)',
            background: 'var(--card-bg)',
            padding: '14px',
            borderRadius: '14px',
          },
        },
        String(error?.stack ?? error)
      )
    )
  );
}

async function boot() {
  applyTheme(appState.theme);
  try {
    await appState.init();
    applyTheme(appState.theme);
    setComponentSoundEnabled(appState.soundEnabled);
    appState.subscribe((st) => {
      applyTheme(st.theme);
      setComponentSoundEnabled(st.soundEnabled);
      // 避免设置页、笔记弹窗或记录/错题页内搜索框输入时整页重绘导致焦点丢失
      const activeEl = document.activeElement;
      const isEditingInput =
        activeEl &&
        ((activeEl.tagName === 'INPUT' &&
          (activeRoute?.name === 'settings' || activeEl.classList.contains('inline-search-input'))) ||
          activeEl.tagName === 'TEXTAREA');
      if (!isEditingInput) {
        nav.rerender();
      }
    });
    const home = buildRoute('home');
    stack.push(home);
    activeRoute = home;
    history.replaceState({ depth: 0 }, '');
    nav.rerender();
  } catch (error) {
    renderBootError(error);
  }
}

boot();
