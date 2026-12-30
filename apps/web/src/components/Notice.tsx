/**
 * A line that says what is happening or what went wrong, and what to do.
 * Announced to screen readers. No box: a problem is set in a heavier weight.
 * Never amber: amber only means the visitor's money.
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
    <div role={tone === "problem" ? "alert" : "status"} className={`notice ${tone === "problem" ? "problem" : "soft"} ${className}`}>
      {children}
    </div>
  );
}
