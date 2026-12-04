import { triggerHaptic } from '../ui/haptics';
import { setUiTheme } from '../ui/theme/index';
import { createThemeSwitch } from '../ui/theme-switch';

/** Animated sun/moon switch for unauthenticated entry screens. */
export function createThemeToggleButton(): HTMLButtonElement {
  const ctrl = createThemeSwitch({
    isDark: document.documentElement.dataset.theme === 'dark',
    className: 'btn-icon c-icon-btn auth-theme-toggle',
    onToggle: (nextIsDark) => {
      triggerHaptic('tap');
      setUiTheme(nextIsDark ? 'dark' : 'light');
    },
  });
  return ctrl.element;
}
