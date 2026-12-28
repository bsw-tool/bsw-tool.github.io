// Apply the palette before the first paint, including while offline data loads.
(() => {
  const key = 'cpns.theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'system';

  function apply(value) {
    choice = value === 'dark' || value === 'light' ? value : 'system';
    const dark = choice === 'system' ? system.matches : choice === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    for (const select of document.querySelectorAll('theme-picker select')) select.value = choice;
  }

  let saved;
  try { saved = localStorage.getItem(key); } catch { /* Storage may be blocked. */ }
  apply(saved);
  system.addEventListener('change', () => apply(choice));
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });

  customElements.define('theme-picker', class extends HTMLElement {
    connectedCallback() {
      this.innerHTML = `
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path class="moon" d="M21 13a9 9 0 1 1-10-10 7.5 7.5 0 0 0 10 10Z"/>
          <g class="sun"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></g>
        </svg>
        <select aria-label="Tema tampilan" title="Tema tampilan">
          <option value="system">Sistem</option>
          <option value="light">Terang</option>
          <option value="dark">Gelap</option>
        </select>`;
      const select = this.querySelector('select');
      select.value = choice;
      select.addEventListener('change', () => {
        apply(select.value);
        try { localStorage.setItem(key, choice); } catch { /* Keep the in-page selection. */ }
      });
    }
  });
})();
