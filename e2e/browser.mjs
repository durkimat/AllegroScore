// Playwright for the browser tests. A new browser starts with the built-in demo answering Prof and the welcome already seen, so a test
// that is about something else is not stopped by either. A test of the first run passes firstRun: true to get a browser as a new composer has it.
import { chromium as real } from 'playwright';

const seen = () => {
  try {
    if (localStorage.getItem('allegroscore:prof-source') === null) localStorage.setItem('allegroscore:prof-source', 'model');
    if (localStorage.getItem('allegroscore:welcomed') === null) localStorage.setItem('allegroscore:welcomed', '1');
  } catch { /* no storage on this page */ }
};

export const chromium = {
  async launch(options) {
    const browser = await real.launch(options);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async ({ firstRun = false, ...o } = {}) => {
      const context = await newContext(o);
      if (!firstRun) await context.addInitScript(seen);
      return context;
    };
    browser.newPage = async (o) => (await browser.newContext(o)).newPage();
    return browser;
  },
};

/** Opens a section of the toolbar ('marks' is More, 'edit' is Bars), if it is not open already. */
export const tools = (page, id) => page.evaluate((id) => { const t = document.querySelector(`[data-testid="pal-tab-${id}"]`); if (t?.getAttribute('aria-expanded') === 'false') t.click(); }, id);
