import type { Settings } from '../domain/model';
import { appearance, isAndroid } from '../native';

export function paintTheme(dark: boolean) {
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  const surface = getComputedStyle(root).getPropertyValue('--surface').trim();
  if (surface) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', surface);
}

export function followTheme(theme: Settings['theme'], reportError: (message: string) => void = () => {}) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const applyBrowser = () => paintTheme(theme === 'dark' || (theme === 'system' && media.matches));
  applyBrowser();
  if (!isAndroid) {
    if (theme === 'system') media.addEventListener('change', applyBrowser);
    return () => media.removeEventListener('change', applyBrowser);
  }

  let active = true;
  const apply = ({ dark }: { dark: boolean }) => { if (active) paintTheme(dark); };
  const failed = () => { if (active) reportError('Android system bar appearance could not be updated.'); };
  const subscription = appearance.addListener('appearanceChanged', apply);
  void subscription.catch(failed);
  void appearance.set({ theme }).then(apply, failed);
  return () => {
    active = false;
    void subscription.then((handle) => handle.remove()).catch(() => undefined);
  };
}
