// Read only after the visible CV picker appears and its loading note clears.
const group = document.querySelector('[role="group"][aria-label="Where you are applying"]');
const feedURL = new URL('../jobs/manifest.json', location.href).href;
const loadedFeed = performance.getEntriesByName(feedURL).some(r => r.responseEnd > 0);
if (!group || group.querySelector('.cv-dest-note') || !loadedFeed) {
  throw new Error('The rendered picker or its own feed is not ready');
}
const entry = [...document.querySelectorAll('script[src]')]
  .map(s => s.src).find(u => /\/assets\/index-[\w-]+\.js$/.test(u));
const buttons = [...group.querySelectorAll('button[aria-pressed]')]
  .filter(b => b.getClientRects().length && getComputedStyle(b).visibility === 'visible')
  .map(b => ({name: b.innerText.trim(), code: b.getAttribute('data-country-code')}));
const response = await fetch(feedURL, {cache: 'no-store', credentials: 'omit', redirect: 'error'});
if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
const feed = await response.json();
if (!Array.isArray(feed.countries) || feed.countries.some(c => !Number.isInteger(c.count))) {
  throw new Error('Unknown jobs feed format');
}
return {
  page: location.href, ready: true, entry, buttons,
  feed: {url: response.url, generated_at: feed.generated_at,
         countries: feed.countries.map(c => ({code: c.code, name: c.name,
           posted: c.count > 0}))}
};
