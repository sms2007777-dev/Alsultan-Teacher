import * as React from "react";

import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea"> & { error?: string }>(
  ({ className, error, id, ...props }, ref) => {
    const generatedId = React.useId();
    const errorId = `${id ?? generatedId}-error`;
    return (
      <>
      <textarea
        id={id}
        className={cn(
          "flex min-h-[60px] w-full rounded-[var(--radius-field)] border border-input bg-background px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          className,
        )}
        ref={ref}
        {...props}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={error ? [props['aria-describedby'], errorId].filter(Boolean).join(' ') : props['aria-describedby']}
      />
      {error && <p id={errorId} role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
      </>
    );
  },
);
Textarea.displayName = "Textarea";

export { Textarea };
