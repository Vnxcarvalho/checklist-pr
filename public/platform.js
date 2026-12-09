// Camada que adapta o app ao ambiente: app Tauri (desktop) ou navegador comum.
const T = window.__TAURI__;
const invoke = (cmd, args) => T.core.invoke(cmd, args);

export const isTauri = !!T;

export const platform = {
  isTauri,

  /** No Tauri o token fica no Gerenciador de Credenciais do Windows; no navegador, no localStorage. */
  async getToken() {
    return isTauri ? invoke('get_token') : null;
  },
  async setToken(token) {
    if (isTauri) await invoke('set_token', { token });
  },

  async ensureNotificationPermission() {
    if (isTauri) {
      if (await invoke('plugin:notification|is_permission_granted')) return true;
      return (await invoke('plugin:notification|request_permission')) === 'granted';
    }
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    return (await Notification.requestPermission()) === 'granted';
  },

  /** Notificação nativa. No navegador, clicar nela chama onClick. */
  async notify(title, body, onClick) {
    if (isTauri) {
      await invoke('plugin:notification|notify', { options: { title, body } });
      return;
    }
    if ('Notification' in window && Notification.permission === 'granted') {
      const n = new Notification(title, { body, icon: 'icon.svg' });
      n.onclick = () => { window.focus(); onClick?.(); n.close(); };
    }
  },

  /** Abre o PR no navegador padrão (no Tauri) ou numa nova aba. */
  openUrl(url) {
    if (isTauri) return invoke('plugin:opener|open_url', { url });
    window.open(url, '_blank', 'noopener');
  },

  setUnseenCount(count) {
    if (isTauri) invoke('set_unseen', { count }).catch(() => {});
  },

  onTraySync(fn) {
    if (isTauri) T.event.listen('tray-sync', () => fn());
  },

  async getAutostart() {
    return isTauri ? invoke('plugin:autostart|is_enabled') : false;
  },
  async setAutostart(on) {
    if (isTauri) await invoke(on ? 'plugin:autostart|enable' : 'plugin:autostart|disable');
  },
};
