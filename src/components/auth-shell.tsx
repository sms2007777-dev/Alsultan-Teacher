import type { ReactNode } from 'react';
import { AppearanceSwitch } from '@/components/appearance-switch';
import { Logo } from '@/components/school-logo';

export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return <main className="auth-shell auth-page-layout text-foreground" dir="rtl">
    <div className="absolute end-4 top-4"><AppearanceSwitch /></div>
    <section className="auth-panel w-full max-w-md border border-border bg-surface p-6 shadow-brand sm:p-8">
      <div className="mx-auto mb-6 w-full max-w-56"><Logo /></div>
      <h1 className="text-center text-2xl font-bold leading-relaxed">{title}</h1>
      {subtitle && <p className="mb-7 mt-3 text-center text-base font-medium leading-8 text-foreground/80">{subtitle}</p>}
      <div className={subtitle ? '' : 'mt-7'}>{children}</div>
    </section>
  </main>;
}

export function PublicPageShell({ children }: { children: ReactNode }) {
  return <div className="public-page-shell min-h-screen bg-background text-foreground" dir="rtl">
    <header className="public-brand-header flex items-center justify-between gap-5 px-4 py-4 sm:px-8">
      <div className="w-40 sm:w-48"><Logo onBrand /></div>
      <AppearanceSwitch />
    </header>
    <div className="public-page-content">{children}</div>
  </div>;
}