import { cloneElement, isValidElement, type ComponentProps, type ReactNode } from "react";
import { Slot } from "@radix-ui/react-slot";
import { ArrowUpLeft, Check, Clock, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type PersonTone = "royal" | "tech" | "gold";
export type PresenceStatus = "present" | "absent" | "late";

export function PersonIdentity({ name, role, badge, tone = "royal", note }: { name: string; role?: ReactNode; badge?: ReactNode; tone?: PersonTone; note?: ReactNode }) {
  return <div className="person-identity"><span aria-hidden="true" className="person-avatar" data-tone={tone}>{Array.from(name.replace(/\s/g, "")).slice(0, 2).join("")}</span><div className="person-copy"><div className="person-name">{name}</div>{(role || badge) && <div className="person-role">{role}{badge && <span className="person-badge" data-tone={tone}>{badge}</span>}</div>}{note && <div className="person-note">{note}</div>}</div></div>;
}

export function PersonRow({ name, role, badge, tone, note, actions, children, className, ...props }: Omit<ComponentProps<"div">, "role"> & { name: string; role?: ReactNode; badge?: ReactNode; tone?: PersonTone; note?: ReactNode; actions?: ReactNode }) {
  return <div {...props} className={cn("person-row", className)}><PersonIdentity name={name} {...(role ? { role } : {})} {...(badge ? { badge } : {})} {...(tone ? { tone } : {})} {...(note ? { note } : {})} /><div className="person-actions">{actions}</div>{children && <div className="person-row-extra">{children}</div>}</div>;
}

const statuses = { present: { icon: Check, label: "حاضر" }, absent: { icon: X, label: "غائب" }, late: { icon: Clock, label: "متأخر" } };
/** Controlled presentation: only show statuses that the caller already supports. */
export function StatusSegment({ value, options = ["present", "absent", "late"], onChange, disabled = false, name }: { value: PresenceStatus; options?: readonly PresenceStatus[]; onChange: (status: PresenceStatus) => void; disabled?: boolean; name: string }) {
  return <div className="status-segment" role="group" aria-label={name}>{options.map(status => { const { icon: Icon, label } = statuses[status]; return <Button key={status} type="button" variant="ghost" size="icon" className="status-segment-button" data-status={status} data-selected={value === status} aria-pressed={value === status} aria-label={`${label} ${name}`} title={label} disabled={disabled} onClick={() => onChange(status)}><Icon /></Button>; })}</div>;
}

export function RecordRow({ name, role, badge, tone, status, statusLabel, time, children, actions, className }: { name: string; role?: ReactNode; badge?: ReactNode; tone?: PersonTone; status?: PresenceStatus; statusLabel?: ReactNode; time?: ReactNode; children?: ReactNode; actions?: ReactNode; className?: string }) {
  return <PersonRow name={name} {...(role ? { role } : {})} {...(badge ? { badge } : {})} {...(tone ? { tone } : {})} className={cn("record-row", className)} actions={<><div className="record-status">{statusLabel && <span className="record-status-badge" data-status={status}>{statusLabel}</span>}{time && <div className="record-time">{time}</div>}</div>{actions}</>}>{children}</PersonRow>;
}

export function StatCard({ label, value, icon, tone = "royal", status, children, asChild = false, className, ...props }: ComponentProps<"div"> & { label: ReactNode; value: number; icon?: ReactNode; tone?: PersonTone | PresenceStatus; status?: ReactNode; asChild?: boolean }) {
  const Comp = asChild ? Slot : "div";
  const body = <><div className="stat-heading"><span className="stat-icon">{icon ?? <span className="stat-dot" />}</span><span>{label}</span></div><div className={cn("stat-value", value === 0 && "stat-zero")}>{value === 0 ? <><Check /><span>لا حالات</span></> : value.toLocaleString("ar-SA", { useGrouping: false })}</div><div className="stat-track" aria-hidden="true"><span data-empty={value === 0} /></div>{status && <div className="stat-status">{status}</div>}{!asChild && children}</>;
  if (asChild) return <Comp {...props} data-tone={tone} className={cn("stat-card", className)}>{children}</Comp>;
  return <Comp {...props} data-tone={tone} className={cn("stat-card", className)}>{body}</Comp>;
}

export function StatCardContent({ label, value, icon, status, children }: { label: ReactNode; value: number; icon: ReactNode; status?: ReactNode; children?: ReactNode }) {
  return <><div className="stat-heading"><span className="stat-icon">{icon}</span><span>{label}</span></div><div className={cn("stat-value", value === 0 && "stat-zero")}>{value === 0 ? <><Check /><span>لا حالات</span></> : value.toLocaleString("ar-SA", { useGrouping: false })}</div><div className="stat-track" aria-hidden="true"><span data-empty={value === 0} /></div>{status && <div className="stat-status">{status}</div>}{children}</>;
}

export function ServiceTile({ children, asChild = false, legacy = false, className, ...props }: ComponentProps<"div"> & { asChild?: boolean; legacy?: boolean }) {
  const Comp = asChild ? Slot : "div";
  const appendArrow = (node: ReactNode): ReactNode => {
    if (!isValidElement<{ children?: ReactNode; asChild?: boolean }>(node)) return node;
    if (node.props.asChild) return cloneElement(node, {}, appendArrow(node.props.children));
    return cloneElement(node, {}, <>{node.props.children}<span className="service-arrow" aria-hidden="true"><ArrowUpLeft /></span></>);
  };
  return <Comp {...props} className={cn("service-tile", legacy && "service-legacy", className)}>{legacy && asChild ? appendArrow(children) : children}</Comp>;
}
export function ServiceTileContent({ icon, title, description, number }: { icon: ReactNode; title: ReactNode; description?: ReactNode; number?: ReactNode }) {
  return <>{number && <span className="service-number" aria-hidden="true">{number}</span>}<span className="service-icon">{icon}</span><span className="service-copy"><span className="service-title">{title}</span>{description && <span className="service-description">{description}</span>}</span><span className="service-arrow" aria-hidden="true"><ArrowUpLeft /></span></>;
}