/**
 * A line that says what is happening or what went wrong, and what to do.
 * Announced to screen readers. No box or rule, as the design plan asks:
 * a problem is set in a heavier weight. Never amber: amber only means the
 * backer's money.
 */
export function Notice({
  children,
  tone = "info",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "info" | "problem";
  className?: string;
}) {
  return (
    <div
      role={tone === "problem" ? "alert" : "status"}
      className={`max-w-[60ch] text-body ${tone === "problem" ? "font-[620]" : "text-slate"} ${className}`}
    >
      {children}
    </div>
  );
}
