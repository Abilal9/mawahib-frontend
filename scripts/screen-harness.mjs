/**
 * Selftest-only shallow screen harness. No renderer dependency: real screen
 * source is transpiled with the repo's TypeScript, run against a minimal hooks
 * runtime, and its returned element tree is searched so tests can press the
 * real handlers. Child components, native modules, contexts, and network
 * services are stubs; only the screen's own logic and pure helpers run.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---- hooks runtime -------------------------------------------------------

const FRAGMENT = Symbol.for('harness.fragment');
let current = null;

function depsChanged(prev, next) {
  if (!prev || !next) return true;
  if (prev.length !== next.length) return true;
  return next.some((value, i) => !Object.is(value, prev[i]));
}

function slot() {
  if (!current) throw new Error('hook called outside a harness render');
  const index = current.index++;
  return { instance: current, index };
}

const React = {
  Fragment: FRAGMENT,
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) };
    if (children.length) merged.children = children.length === 1 ? children[0] : children;
    return { type, props: merged, key: props?.key ?? null };
  },
  useState(initial) {
    const { instance, index } = slot();
    if (!(index in instance.hooks)) {
      const hook = { value: typeof initial === 'function' ? initial() : initial };
      hook.set = (update) => {
        const next = typeof update === 'function' ? update(hook.value) : update;
        if (Object.is(next, hook.value)) return;
        hook.value = next;
        instance.schedule();
      };
      instance.hooks[index] = hook;
    }
    const hook = instance.hooks[index];
    return [hook.value, hook.set];
  },
  useReducer(reducer, initialArg, init) {
    const [state, setState] = React.useState(() => (init ? init(initialArg) : initialArg));
    return [state, (action) => setState((prev) => reducer(prev, action))];
  },
  useRef(initial) {
    const { instance, index } = slot();
    if (!(index in instance.hooks)) instance.hooks[index] = { current: initial };
    return instance.hooks[index];
  },
  useMemo(factory, deps) {
    const { instance, index } = slot();
    const hook = instance.hooks[index];
    if (!hook || depsChanged(hook.deps, deps)) {
      instance.hooks[index] = { value: factory(), deps };
    }
    return instance.hooks[index].value;
  },
  useCallback(fn, deps) {
    return React.useMemo(() => fn, deps);
  },
  useEffect(effect, deps) {
    const { instance, index } = slot();
    const hook = instance.hooks[index];
    if (!hook || depsChanged(hook.deps, deps)) {
      instance.hooks[index] = { deps, cleanup: hook?.cleanup };
      instance.pendingEffects.push({ index, effect });
    }
  },
  useLayoutEffect(effect, deps) {
    React.useEffect(effect, deps);
  },
  useContext(context) {
    return context?._currentValue;
  },
  createContext(value) {
    return { _currentValue: value, Provider: stubComponent('Provider'), Consumer: stubComponent('Consumer') };
  },
  memo: (component) => component,
  forwardRef: (component) => component,
  isValidElement: (value) => Boolean(value && typeof value === 'object' && 'type' in value && 'props' in value),
  Children: {
    toArray: (children) => (Array.isArray(children) ? children.flat(Infinity) : children == null ? [] : [children]),
    map: (children, fn) => React.Children.toArray(children).map(fn),
    forEach: (children, fn) => React.Children.toArray(children).forEach(fn),
    count: (children) => React.Children.toArray(children).length,
  },
};
React.default = React;

const jsxRuntime = {
  Fragment: FRAGMENT,
  jsx: (type, props, key) => ({ type, props: props ?? {}, key: key ?? null }),
  jsxs: (type, props, key) => ({ type, props: props ?? {}, key: key ?? null }),
};

export function mount(Component, props) {
  const instance = {
    hooks: [],
    index: 0,
    pendingEffects: [],
    tree: null,
    dirty: false,
    scheduled: false,
    renders: 0,
    history: [],
    schedule() {
      instance.dirty = true;
      if (instance.scheduled) return;
      instance.scheduled = true;
      queueMicrotask(() => {
        instance.scheduled = false;
        instance.flush();
      });
    },
    renderOnce() {
      instance.dirty = false;
      instance.index = 0;
      instance.pendingEffects = [];
      current = instance;
      try {
        instance.tree = Component(props);
      } finally {
        current = null;
      }
      instance.renders += 1;
      // Committed output before its effects run: what a user could tap in that frame.
      instance.history.push(instance.tree);
      for (const { index, effect } of instance.pendingEffects) {
        const hook = instance.hooks[index];
        if (typeof hook.cleanup === 'function') hook.cleanup();
        const cleanup = effect();
        hook.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
      }
    },
    flush() {
      let guard = 0;
      do {
        if (++guard > 100) throw new Error('render loop did not settle');
        instance.renderOnce();
      } while (instance.dirty);
    },
  };
  instance.flush();
  return {
    get tree() {
      return instance.tree;
    },
    get renders() {
      return instance.renders;
    },
    get history() {
      return instance.history;
    },
  };
}

/** Lets pending promises, timers, and re-renders finish. */
export async function settle(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolveTick) => setImmediate(resolveTick));
  }
}

// ---- element queries -----------------------------------------------------

export function typeName(element) {
  const type = element?.type;
  if (type === FRAGMENT) return 'Fragment';
  if (typeof type === 'string') return type;
  return type?.displayName ?? type?.name ?? 'Unknown';
}

export function* walk(node) {
  if (node == null || typeof node === 'boolean') return;
  if (Array.isArray(node)) {
    for (const child of node) yield* walk(child);
    return;
  }
  if (typeof node !== 'object') return;
  if (!('props' in node)) return;
  yield node;
  yield* walk(node.props.children);
}

export function findAll(tree, predicate) {
  return [...walk(tree)].filter(predicate);
}

export function find(tree, predicate, label = 'element') {
  const hits = findAll(tree, predicate);
  if (hits.length === 0) throw new Error(`no ${label} in the rendered tree`);
  return hits[0];
}

export function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object' && 'props' in node) return textOf(node.props.children);
  return '';
}

// ---- module loading ------------------------------------------------------

export function stubComponent(name) {
  const component = () => null;
  Object.defineProperty(component, 'name', { value: name });
  component.displayName = name;
  return component;
}

function genericModule(label) {
  const cache = new Map();
  return new Proxy(
    {},
    {
      get(_target, key) {
        if (key === '__esModule') return true;
        if (key === 'then') return undefined;
        if (typeof key === 'symbol') return undefined;
        if (!cache.has(key)) {
          cache.set(key, stubComponent(key === 'default' ? label : String(key)));
        }
        return cache.get(key);
      },
    },
  );
}

function withFallback(label, values) {
  const fallback = genericModule(label);
  return new Proxy(values, {
    get(target, key) {
      if (key in target) return target[key];
      return fallback[key];
    },
  });
}

export const alerts = [];

const reactNative = withFallback('react-native', {
  StyleSheet: {
    create: (styles) => styles,
    flatten: (style) => style,
    hairlineWidth: 1,
    absoluteFill: {},
    absoluteFillObject: {},
  },
  Platform: { OS: 'ios', select: (options) => options.ios ?? options.default, Version: 17 },
  Alert: { alert: (...args) => alerts.push(args) },
  Dimensions: { get: () => ({ width: 375, height: 812, scale: 2, fontScale: 1 }), addEventListener: () => ({ remove() {} }) },
  I18nManager: { isRTL: false },
  Keyboard: { dismiss() {}, addListener: () => ({ remove() {} }) },
  Linking: { openURL: async () => undefined, canOpenURL: async () => true },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  useWindowDimensions: () => ({ width: 375, height: 812, scale: 2, fontScale: 1 }),
  Animated: withFallback('Animated', {
    Value: class {
      constructor(value) {
        this.value = value;
      }
      setValue(value) {
        this.value = value;
      }
      interpolate() {
        return this;
      }
    },
    timing: () => ({ start: (done) => done?.({ finished: true }) }),
    spring: () => ({ start: (done) => done?.({ finished: true }) }),
    event: () => () => undefined,
  }),
});

const BARE = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  'react/jsx-dev-runtime': { ...jsxRuntime, jsxDEV: jsxRuntime.jsx },
  'react-native': reactNative,
};

function resolveSource(fromDir, specifier) {
  const base = resolve(fromDir, specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  throw new Error(`cannot resolve ${specifier} from ${relative(root, fromDir)}`);
}

/**
 * `overrides` maps repo-relative paths without extension (e.g.
 * 'src/context/AuthContext') or package names (e.g. 'expo-linking') to module
 * objects. Paths matching `stubPrefixes`
 * become generic component stubs.
 */
export function createLoader({ overrides = {}, stubPrefixes = [] } = {}) {
  const cache = new Map();

  function requireFrom(fromDir) {
    return (specifier) => {
      if (specifier in BARE) return BARE[specifier];
      if (!specifier.startsWith('.')) {
        return specifier in overrides ? overrides[specifier] : genericModule(specifier);
      }
      const file = resolveSource(fromDir, specifier);
      const key = relative(root, file).replace(/\.(tsx?|js)$/, '').replace(/\/index$/, '');
      if (key in overrides) return overrides[key];
      if (stubPrefixes.some((prefix) => key.startsWith(prefix))) {
        return genericModule(key.split('/').pop());
      }
      return load(file);
    };
  }

  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const source = readFileSync(file, 'utf8');
    const output = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
        verbatimModuleSyntax: false,
      },
    }).outputText;
    const module = { exports: {} };
    cache.set(file, module);
    new Function('require', 'module', 'exports', '__filename', '__dirname', output)(
      requireFrom(dirname(file)),
      module,
      module.exports,
      file,
      dirname(file),
    );
    return module.exports;
  }

  return {
    load: (path) => load(join(root, path)),
  };
}
