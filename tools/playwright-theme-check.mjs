#!/usr/bin/env node
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.argv[2] || 'http://127.0.0.1:8765/_site/';
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ colorScheme: 'dark', viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const theme = page.locator('.theme-toggle');
  await page.goto(base + 'index.html');
  assert.equal(await background(), 'rgb(23, 28, 34)');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
  assert.equal(await background(), 'rgb(255, 255, 255)');
  await theme.click();
  await page.reload();
  assert.equal(await theme.getAttribute('aria-label'), 'Switch to light mode');
  assert.equal(await background(), 'rgb(23, 28, 34)');
  await page.goto(base + 'test/smoke.html');
  await page.waitForFunction(() => [...document.querySelectorAll('x-ocaml')].every(c => c.shadowRoot?.querySelector('[data-nptel-cell-style]')));
  assert.equal(await theme.getAttribute('aria-label'), 'Switch to light mode');
  const editor = page.locator('x-ocaml .cm-editor').first();
  assert.equal(await editor.evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(35, 44, 54)');
  await page.locator('x-ocaml .run_btn button').first().click();
  await page.waitForFunction(() => document.querySelector('x-ocaml').shadowRoot.querySelector('.caml_stdout, .caml_meta'));
  await page.screenshot({ path: '/tmp/nptel-theme-dark.png', fullPage: true });
  assert.equal(await page.locator('x-ocaml .cm-gutters').first().evaluate(e => getComputedStyle(e).backgroundColor), 'rgb(30, 37, 45)');
  await page.evaluate(() => { location.hash = '#slides'; });
  await page.waitForFunction(() => document.body.classList.contains('mode-slides'));
  assert.equal(await background(), 'rgb(255, 255, 255)');
  await page.evaluate(() => { location.hash = '#chapter'; });
  await page.waitForFunction(() => document.body.classList.contains('mode-chapter'));
  assert.equal(await background(), 'rgb(23, 28, 34)');
  await page.emulateMedia({ media: 'print' });
  assert.equal(await background(), 'rgb(255, 255, 255)');
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await theme.isVisible());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: '/tmp/nptel-theme-mobile.png', fullPage: true });
  await theme.click();
  assert.equal(await background(), 'rgb(255, 255, 255)');
  await page.screenshot({ path: '/tmp/nptel-theme-light.png', fullPage: true });
  // A second tab follows preference changes.
  const other = await context.newPage();
  await other.goto(base + 'privacy.html');
  await theme.focus();
  await page.keyboard.press('Enter');
  await other.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  assert.equal(await background(), 'rgb(23, 28, 34)');
  assert.deepEqual(errors, []);
  // Blocked storage must not prevent either initialisation or switching.
  const blocked = await browser.newContext({ colorScheme: 'dark' });
  await blocked.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } });
  });
  const offline = await blocked.newPage();
  await offline.goto(base + 'index.html');
  await offline.getByRole('button', { name: 'Switch to light mode' }).click();
  assert.equal(await offline.evaluate(() => document.documentElement.dataset.theme), 'light');
  console.log('Theme checks passed: system changes, persistence, navigation, editors, slides, print, mobile, cross-tab sync, blocked storage.');
} finally {
  await browser.close();
}
