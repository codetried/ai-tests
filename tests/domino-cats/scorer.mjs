import { chromium } from 'playwright-core';

export const reported = true;
export const format = n => n + '/300';
export const valid = n => n <= 300;
export function parse(source) {
  if (!/<html\b/i.test(source) || !/<script\b/i.test(source) || !/window\.domino/.test(source))
    throw Error('Expected HTML with window.domino');
}

export async function score(source) {
  const browser = await chromium.launch({
    channel: 'chrome', chromiumSandbox: true, env: browserEnv(),
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1080, height: 1920 }, serviceWorkers: 'block',
      acceptDownloads: false, permissions: [],
    });
    const url = 'https://entry.invalid/';
    await page.context().route('**/*', route => {
      const request = route.request();
      if (request.url() === url)
        return route.fulfill({ contentType: 'text/html', body: source });
      if (request.url().startsWith('https://cdn.jsdelivr.net/') && request.method() === 'GET')
        return route.fetch({ maxRedirects: 0 }).then(response =>
          response.ok() ? route.fulfill({ response }) : route.abort(), () => route.abort());
      return route.abort();
    });
    await page.context().routeWebSocket('**/*', socket => socket.close());
    await page.goto(url, { waitUntil: 'commit' });
    const result = await page.waitForFunction(() => {
      const d = window.domino;
      if (d?.total === 300 && Number.isInteger(d.fallen) && d.fallen >= 0 &&
          d.fallen <= 300 && Number.isFinite(d.seconds) && d.seconds >= 0 &&
          d.seconds <= 40 && (d.fallen === 300 || d.seconds === 40))
        return { count: d.fallen };
    }, null, { timeout: 120000 });
    return (await result.jsonValue()).count;
  } finally {
    await browser.close();
  }
}

function browserEnv() {
  const keep = ['systemroot', 'path', 'temp', 'tmp', 'home', 'localappdata', 'userprofile'];
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => keep.includes(k.toLowerCase())));
}
