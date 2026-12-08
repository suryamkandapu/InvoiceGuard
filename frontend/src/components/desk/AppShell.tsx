"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Home,
  Menu,
  Plus,
  Scale,
  X,
} from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: Home, matchPrefix: "/invoices" },
  { href: "/add-invoice", label: "Add Invoice", icon: Plus },
  { href: "/policy", label: "Policy", icon: BookOpen },
];

function resolvePageMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname.startsWith("/add-invoice")) {
    return {
      title: "Add Invoice",
      subtitle: "Upload vendor invoices for automated audit and verification",
    };
  }
  if (pathname.startsWith("/invoices/")) {
    return {
      title: "Invoice Review",
      subtitle: "Audit and verify invoice details before approval",
    };
  }
  if (pathname.startsWith("/policy")) {
    return {
      title: "Policy & Knowledge Base",
      subtitle: "Access vendor policies, contracts and ask questions",
    };
  }
  return {
    title: "Dashboard",
    subtitle: "Overview of your invoice processing activity",
  };
}

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/dashboard";
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  const pageMeta = resolvePageMeta(pathname);
  const isReviewRoute = pathname.startsWith("/invoices/");

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#1C1B19] text-[#F5F2EB]">
      <div>
        <div className="border-b border-white/10 px-5 py-6">
          <Link
            href="/"
            className="group flex flex-col items-center gap-2.5 text-center"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/40 bg-white/5 text-amber-300 transition group-hover:border-amber-300/70">
              <Scale className="h-5 w-5" />
            </div>
            <span className="font-serif text-lg font-semibold tracking-tight text-[#F7F4ED]">
              InvoiceGuard
            </span>
          </Link>
        </div>

        <nav className="space-y-1.5 px-3 py-5" aria-label="Primary Sidebar">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              pathname.startsWith(`${item.href}/`) ||
              (item.matchPrefix ? pathname.startsWith(item.matchPrefix) : false);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-medium transition ${
                  active
                    ? "bg-white/12 text-white shadow-2xs ring-1 ring-white/15"
                    : "text-stone-300 hover:bg-white/6 hover:text-white"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-amber-300" : "text-stone-400"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-white/10 px-5 py-4">
        <p className="font-serif text-xs text-stone-300">Editorial Audit Desk</p>
        <p className="mt-0.5 font-mono text-[10px] text-stone-500">v1.0.0</p>
      </div>
    </div>
  );

  return (
    <div
      className={`flex bg-[#FAF8F5] text-[#141413] ${
        isReviewRoute
          ? "min-h-screen lg:h-screen lg:overflow-hidden"
          : "min-h-screen"
      }`}
    >
      {/* Desktop Persistent Charcoal Sidebar */}
      <aside className="hidden w-56 shrink-0 border-r border-stone-800/80 lg:block">
        <div className="h-full">{sidebarContent}</div>
      </aside>

      {/* Mobile Slide-Over Navigation */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-stone-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-60 max-w-[80vw] shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3.5 right-3.5 rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Consistent Editorial Top Header */}
        <header className="shrink-0 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-xs">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="mt-0.5 inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white p-2 text-stone-700 hover:bg-stone-100 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div>
                <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#141413]">
                  {pageMeta.title}
                </h1>
                <p className="mt-0.5 text-xs text-stone-500">
                  {pageMeta.subtitle}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main
          className={`mx-auto w-full max-w-[1440px] min-h-0 flex-1 px-5 py-5 sm:px-8 ${
            isReviewRoute ? "flex flex-col lg:overflow-hidden" : "py-6"
          }`}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen bg-[#FAF8F5] text-[#141413]">
          <aside className="hidden w-56 shrink-0 bg-[#1C1B19] lg:block" />
          <div className="flex-1 px-5 py-6 sm:px-8">{children}</div>
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}