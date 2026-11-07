import type { ReactNode } from "react";
import { BadgeCheck, BriefcaseBusiness, Mail } from "lucide-react";

export function DirectoryIdentity({ name, email, tasks, dualRole }: { name: string; email: string | null; tasks: string[]; dualRole?: string | undefined }) {
  return (
    <div className="min-w-0 space-y-3">
      <div className="min-w-0 space-y-2">
        <div className="break-words text-base font-bold leading-7 text-foreground">{name}</div>
        {dualRole && <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-gold/15 px-2 py-1 text-xs font-medium text-foreground"><BadgeCheck className="size-3.5 shrink-0 text-gold" />{dualRole}</span>}
      </div>
      {email && <div className="flex min-w-0 items-start gap-2 text-xs text-muted-foreground"><Mail className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0 break-all leading-5" dir="ltr">{email}</span></div>}
      {tasks.length > 0 && <div className="space-y-1.5 border-t border-border pt-3">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><BriefcaseBusiness className="size-3.5 shrink-0" />التكليفات</div>
        <div className="flex min-w-0 flex-wrap gap-1.5">{tasks.map((task) => <span key={task} className="inline-flex max-w-full rounded-md border border-primary/10 bg-primary/5 px-2 py-1 text-xs leading-5 text-primary [overflow-wrap:anywhere]">{task}</span>)}</div>
      </div>}
    </div>
  );
}

export function DirectoryCard({ number, control, children, footer }: { number: string; control?: ReactNode; children: ReactNode; footer: ReactNode }) {
  return <article data-directory-card className="min-w-0 rounded-lg border border-border border-t-2 border-t-gold bg-card">
    <div className="space-y-4 p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <span className="text-xs font-bold text-primary">{number.padStart(2, "٠")}</span>
        <div className="shrink-0">{control}</div>
      </div>
      {children}
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-4 py-3">{footer}</div>
  </article>;
}

export function DirectoryField({ label, value, numeric = false }: { label: string; value: string; numeric?: boolean }) {
  return <div className="min-w-0"><dt className="mb-1 text-[11px] text-muted-foreground">{label}</dt><dd className="break-words text-sm font-medium leading-6" dir={numeric ? "ltr" : undefined}>{value || "—"}</dd></div>;
}