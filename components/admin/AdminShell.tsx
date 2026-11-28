"use client";

import { useState } from "react";
import {
  LayoutDashboard,
  Inbox,
  Image as ImageIcon,
  Users,
  Menu,
  X,
  LogOut,
  ExternalLink,
} from "lucide-react";

/**
 * The frame around /admin.
 *
 * It was a row of pill buttons above an 800-line page, which worked while there
 * were two views and stopped working at four. A sidebar costs nothing on a
 * desktop-only screen and makes the shape of the thing legible: where you are,
 * what else there is, and which sections are asking for attention.
 *
 * The badge on a nav item is the point of the sidebar, not decoration - a
 * reviewer should see "6 waiting" without opening the tab. Badges are only
 * rendered for counts above zero, because a row of grey noughts trains you to
 * stop reading them.
 *
 * Off-canvas below lg. /admin is used from a phone more than you would expect,
 * usually to approve one thing.
 */

export type AdminSection = "overview" | "submissions" | "screenshots" | "users";

interface NavItem {
  id: AdminSection;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
}

export function AdminShell({
  section,
  onSection,
  badges,
  onSignOut,
  children,
}: {
  section: AdminSection;
  onSection: (s: AdminSection) => void;
  badges?: Partial<Record<AdminSection, number>>;
  onSignOut?: () => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  const nav: NavItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "submissions", label: "Submissions", icon: Inbox, badge: badges?.submissions },
    { id: "screenshots", label: "Screenshots", icon: ImageIcon, badge: badges?.screenshots },
    { id: "users", label: "Accounts", icon: Users, badge: badges?.users },
  ];

  function pick(s: AdminSection) {
    onSection(s);
    setOpen(false);
  }

  return (
    <div className="min-h-screen bg-zinc-50">
      {/* Mobile bar */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center gap-3 h-14 px-4 bg-white border-b border-zinc-200">
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="p-2 -ml-2 text-zinc-600 hover:text-zinc-950"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="font-semibold text-zinc-950 capitalize">{section}</span>
      </div>

      {open && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-zinc-950/40"
          onClick={() => setOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-60 bg-white border-r border-zinc-200 flex flex-col transition-transform lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between h-14 px-5 border-b border-zinc-200">
          <span className="font-semibold text-zinc-950 tracking-tight">Admin</span>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="lg:hidden p-1 text-zinc-500 hover:text-zinc-950"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-0.5">
          {nav.map((n) => {
            const active = section === n.id;
            const Icon = n.icon;
            return (
              <button
                key={n.id}
                onClick={() => pick(n.id)}
                aria-current={active ? "page" : undefined}
                className={`w-full flex items-center gap-3 h-9 px-3 rounded-md text-sm font-medium transition-colors ${
                  active
                    ? "bg-zinc-100 text-zinc-950"
                    : "text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="flex-1 text-left">{n.label}</span>
                {/* Only when there is something to act on. */}
                {typeof n.badge === "number" && n.badge > 0 && (
                  <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold tabular-nums">
                    {n.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-zinc-200 space-y-0.5">
          <a
            href="/ai-directory"
            target="_blank"
            rel="noopener"
            className="w-full flex items-center gap-3 h-9 px-3 rounded-md text-sm text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            View directory
          </a>
          {onSignOut && (
            <button
              onClick={onSignOut}
              className="w-full flex items-center gap-3 h-9 px-3 rounded-md text-sm text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              Sign out
            </button>
          )}
        </div>
      </aside>

      <main className="lg:pl-60">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</div>
      </main>
    </div>
  );
}
