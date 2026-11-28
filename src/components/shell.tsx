"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { BarChart3, BookOpen, Home, Library, LogOut, Plus, TimerReset } from "lucide-react";
import { Toaster } from "sonner";
import { MotionConfig } from "framer-motion";
import { DataProvider, useData } from "@/lib/client/data";
import { cn } from "@/lib/cn";
import { ThemeToggle } from "./theme";
import { MiniTimer } from "./mini-timer";
import { Button } from "./ui/button";

const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/library", label: "Library", icon: Library },
  { href: "/add", label: "Add", icon: Plus },
  { href: "/stats", label: "Stats", icon: BarChart3 },
  { href: "/log", label: "Log", icon: TimerReset },
] as const;

const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));

function Shortcuts() {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "/") {
        e.preventDefault();
        router.push("/library?focus=1");
      } else if (e.key === "n") {
        e.preventDefault();
        router.push("/add");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return null;
}

function Banner() {
  const { data, error, refresh } = useData();
  if (error && !data)
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md space-y-4 rounded-card border border-line bg-surface p-6 text-center shadow-soft">
        <h2 className="text-xl font-semibold">Can’t reach your Sheet</h2>
        <p className="text-muted">{error}</p>
        <Button onClick={() => void refresh()}>Try again</Button>
      </div>
    );
  if (data?.warnings.length)
    return (
      <div className="mb-4 rounded-2xl border border-line bg-accent-soft px-4 py-3 text-sm text-accent" role="status">
        {data.warnings[0]}
        {data.warnings.length > 1 && ` (+${data.warnings.length - 1} more)`}
      </div>
    );
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const logout = async () => {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/login");
  };
  return (
    <DataProvider>
      <MotionConfig reducedMotion="user">
      <Shortcuts />
      <div className="mx-auto flex min-h-dvh max-w-[1400px]">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line px-4 py-8 md:flex">
          <Link href="/" className="mb-10 flex items-center gap-3 px-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-accent-soft text-accent"><BookOpen className="size-5" /></span>
            <span className="font-serif text-2xl font-semibold">Shelf</span>
          </Link>
          <nav className="flex flex-col gap-1" aria-label="Main">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={active(path, href) ? "page" : undefined}
                className={cn("flex h-11 items-center gap-3 rounded-2xl px-3 text-[0.95rem] font-medium transition-colors hover:bg-surface-2", active(path, href) && "bg-accent-soft text-accent")}
              >
                <Icon className="size-5" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex items-center justify-between px-1">
            <ThemeToggle />
            <Button variant="ghost" size="icon" onClick={logout} aria-label="Sign out"><LogOut className="size-5" /></Button>
          </div>
          <p className="mt-4 px-3 text-xs text-muted">Press <kbd className="rounded bg-surface-2 px-1">/</kbd> to search, <kbd className="rounded bg-surface-2 px-1">n</kbd> to add</p>
        </aside>

        <div className="min-w-0 flex-1 pb-40 md:pb-16">
          <header className="safe-t sticky top-0 z-20 flex items-center justify-between bg-bg/85 px-5 py-3 backdrop-blur md:hidden">
            <Link href="/" className="font-serif text-2xl font-semibold">Shelf</Link>
            <div className="flex items-center"><ThemeToggle /><Button variant="ghost" size="icon" onClick={logout} aria-label="Sign out"><LogOut className="size-5" /></Button></div>
          </header>
          <main className="px-5 pb-8 pt-4 md:px-10 md:pt-10">
            <Banner />
            {children}
          </main>
        </div>
      </div>

      {/* Mobile: mini timer + tab bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 md:inset-x-auto md:bottom-6 md:right-6 md:w-96">
        <MiniTimer />
        <nav aria-label="Main" className="safe-b grid grid-cols-5 border-t border-line bg-bg/90 px-2 pt-1 backdrop-blur md:hidden">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={active(path, href) ? "page" : undefined}
              className={cn("flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[0.7rem] font-medium text-muted", active(path, href) && "text-accent")}
            >
              <Icon className="size-6" />
              {label}
            </Link>
          ))}
        </nav>
      </div>
      <Toaster position="top-center" offset={{ top: 12 }} mobileOffset={{ top: 12 }} toastOptions={{ style: { borderRadius: "1rem" } }} />
      </MotionConfig>
    </DataProvider>
  );
}
