import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-4 text-center">
      <svg viewBox="0 0 120 80" className="h-28 text-foreground/70">
        <rect x="10" y="10" width="100" height="60" fill="none" stroke="currentColor" strokeWidth="2" />
        <path pathLength={1} className="draw" d="M10 10 L110 70 M110 10 L10 70" fill="none" stroke="hsl(var(--primary))" strokeWidth="1.2" />
      </svg>
      <p className="tick-label mt-6 text-primary">Error 404 · Off the plan</p>
      <h1 className="mt-2 font-display text-5xl">This room was never drawn.</h1>
      <p className="mt-3 text-muted-foreground">The address does not match any sheet in the studio.</p>
      <Link href="/" data-testid="link-404-home" className="mt-6 inline-flex items-center gap-2 rounded bg-secondary px-4 py-2 text-sm text-secondary-foreground hover:brightness-110">
        <ArrowLeft className="h-4 w-4" /> Back to the studio
      </Link>
    </div>
  );
}
