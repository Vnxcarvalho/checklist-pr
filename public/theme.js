// Tema claro/escuro. Carregado no <head>, antes do CSS pintar, para a página não piscar no tema errado.
// Escolha salva em localStorage ('system', 'light' ou 'dark'); 'system' segue o tema do sistema operacional.
(function () {
  const KEY = 'pr-agenda:theme';
  const media = window.matchMedia('(prefers-color-scheme: light)');
  const read = () => {
    try { return JSON.parse(localStorage.getItem(KEY)) || 'system'; } catch { return 'system'; }
  };
  const apply = () => {
    const pref = read();
    const theme = pref === 'system' ? (media.matches ? 'light' : 'dark') : pref;
    document.documentElement.dataset.theme = theme;
  };
  window.getThemePref = read;
  window.setThemePref = (pref) => {
    try { localStorage.setItem(KEY, JSON.stringify(pref)); } catch { /* sem localStorage: vale só nesta visita */ }
    apply();
  };
  media.addEventListener('change', apply);
  window.addEventListener('storage', (e) => { if (e.key === KEY) apply(); });
  apply();
})();
