import { Monitor, Moon, Sun } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { APPEARANCE_KEY, parseAppearance, resolveAppearance, type Appearance } from '@/lib/appearance';

const AppearanceContext = createContext<{ choice: Appearance; choose: (choice: Appearance) => void }>({ choice: 'system', choose: () => {} });

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<Appearance>('system');
  useEffect(() => {
    try { setChoice(parseAppearance(localStorage.getItem(APPEARANCE_KEY))); } catch { /* System remains the fallback. */ }
  }, []);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const mode = resolveAppearance(choice, media.matches);
      document.documentElement.classList.toggle('dark', mode === 'dark');
      document.documentElement.style.colorScheme = mode;
    };
    apply();
    media.addEventListener('change', apply);
    const storage = (event: StorageEvent) => { if (event.key === APPEARANCE_KEY) setChoice(parseAppearance(event.newValue)); };
    window.addEventListener('storage', storage);
    return () => { media.removeEventListener('change', apply); window.removeEventListener('storage', storage); };
  }, [choice]);
  const choose = (next: Appearance) => {
    setChoice(next);
    try { localStorage.setItem(APPEARANCE_KEY, next); } catch { /* The choice still applies to this session. */ }
  };
  return <AppearanceContext.Provider value={{ choice, choose }}>{children}</AppearanceContext.Provider>;
}

export function AppearanceSwitch() {
  const { choice, choose } = useContext(AppearanceContext);
  return <div role="group" aria-label="مظهر المنصة" className="inline-flex shrink-0 items-center gap-0.5 rounded-[var(--radius-btn)] border border-border bg-card p-1 print:hidden">{([{ value: 'light', name: 'المظهر الفاتح', icon: Sun }, { value: 'dark', name: 'المظهر الداكن', icon: Moon }, { value: 'system', name: 'مظهر الجهاز', icon: Monitor }] as const).map(item => <Button key={item.value} type="button" variant={choice === item.value ? 'secondary' : 'ghost'} size="icon" className="size-11" title={item.name} aria-label={item.name} aria-pressed={choice === item.value} onClick={() => choose(item.value)}><item.icon /></Button>)}</div>;
}