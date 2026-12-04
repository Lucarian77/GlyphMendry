const themes = Object.freeze(['light', 'dark', 'system']);
export const themeChoice = value => themes.includes(value) ? value : 'system';

export function mountTheme(control, root) {
  function applyTheme() {
    const theme = themeChoice(control.value);
    control.value = theme;
    root.dataset.theme = theme;
  }
  control.addEventListener('change', applyTheme);
  control.value = 'system';
  applyTheme();
}
