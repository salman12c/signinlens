import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import svelteConfig from './svelte.config.js';

/**
 * Trust rules. SignInLens must never persist or transmit sign-in data, so the APIs that could
 * do either are banned in application code. The browser enforces the network half through
 * CSP (connect-src 'none'); these rules catch mistakes before they reach a build, and the
 * Playwright trust tests check the shipped file at runtime.
 */
const bannedGlobals = [
  ['localStorage', 'No persistent storage: refreshing the tab must wipe everything.'],
  ['sessionStorage', 'No persistent storage: refreshing the tab must wipe everything.'],
  ['indexedDB', 'No persistent storage: refreshing the tab must wipe everything.'],
  ['caches', 'No Cache Storage: refreshing the tab must wipe everything.'],
  ['fetch', 'No network access: sign-in data must never leave the browser.'],
  ['XMLHttpRequest', 'No network access: sign-in data must never leave the browser.'],
  ['WebSocket', 'No network access: sign-in data must never leave the browser.'],
  ['EventSource', 'No network access: sign-in data must never leave the browser.'],
  ['RTCPeerConnection', 'No network access: sign-in data must never leave the browser.'],
].map(([name, message]) => ({ name, message }));

const bannedProperties = [
  ['window', 'localStorage'],
  ['window', 'sessionStorage'],
  ['window', 'indexedDB'],
  ['window', 'fetch'],
  ['globalThis', 'fetch'],
  ['self', 'fetch'],
  ['document', 'cookie'],
  ['navigator', 'serviceWorker'],
  ['navigator', 'sendBeacon'],
].map(([object, property]) => ({
  object,
  property,
  message: 'Banned by the SignInLens trust model (no storage, no network).',
}));

export default ts.config(
  {
    ignores: ['dist/', 'data/build/', 'node_modules/', 'test-results/', 'playwright-report/'],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.worker },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: ['.svelte'],
        parser: ts.parser,
        svelteConfig,
      },
    },
  },
  {
    files: ['src/**/*.ts', 'src/**/*.svelte'],
    rules: {
      'no-restricted-globals': ['error', ...bannedGlobals],
      'no-restricted-properties': ['error', ...bannedProperties],
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: 'Never write data into innerHTML; render through Svelte text bindings.',
        },
        {
          selector: "MemberExpression[property.name='outerHTML']",
          message: 'Never write data into outerHTML.',
        },
        {
          selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
          message: 'Never insert HTML strings built from data.',
        },
        {
          selector: "NewExpression[callee.name='Function']",
          message: 'No dynamic code: the CSP forbids eval-like constructs.',
        },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'svelte/no-at-html-tags': 'error',
    },
  },
  {
    // Node-side code: build scripts, Vite plugins, tests and configs.
    files: ['scripts/**', 'vite/**', 'e2e/**', '*.config.*'],
    languageOptions: { globals: { ...globals.node } },
  },
);
