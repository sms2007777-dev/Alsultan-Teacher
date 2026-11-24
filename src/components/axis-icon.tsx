import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AxisIcon({ icon: Icon, axis, className }: { icon: LucideIcon; axis: string; className?: string }) {
  return <span className={cn('axis-icon', className)} data-axis={axis}><Icon strokeWidth={1.75} aria-hidden="true" /><span className="axis-icon-dot" /></span>;
}