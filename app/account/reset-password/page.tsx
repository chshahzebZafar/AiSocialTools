"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Check, AlertCircle, ArrowLeft } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase";

/**
 * Setting a new password after following a reset link.
 *
 * This is the half of the flow that was missing. "Forgot?" already sent the
 * email and Supabase already delivered it, but the link pointed at /account,
 * which has no way to change a password - so the link signed you in on a
 * short-lived recovery session, showed you your listings, and left you exactly
 * as locked out as before.
 *
 * How the recovery session arrives is worth knowing, because it decides what
 * this page has to wait for. Supabase puts the user in a session as soon as the
 * link is opened and fires a PASSWORD_RECOVERY event. That event can land
 * before this component mounts, so waiting only for the event would hang
 * forever on a fast load; this also checks getSession() on mount and accepts
 * either. The two races are why `ready` is set from both paths.
 *
 * Deliberately not guessing whether a session is "really" a recovery one. If
 * somebody signed in normally and visits this URL, letting them change their
 * password is correct behaviour, not a bug.
 */
export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = supabaseBrowser();
    if (!supabase) {
      setChecking(false);
      return;
    }

    // The event may already have fired by the time this mounts.
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
      setChecking(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) {
        setReady(true);
        setChecking(false);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    // Checked here as well as by Supabase so the message is specific. Supabase
    // rejects a short password with its own wording, which is less useful than
    // saying which rule was missed.
    if (password.length < 8) {
      setError("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Those two do not match.");
      return;
    }

    setBusy(true);
    try {
      const supabase = supabaseBrowser();
      if (!supabase) throw new Error("Sign-in is not available right now.");
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) throw err;
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set that password.");
    } finally {
      setBusy(false);
    }
  }

  const field =
    "w-full px-3 h-10 text-sm rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500";

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-white dark:bg-zinc-950">
      <div className="w-full max-w-sm">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 mb-8"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to aisocialtools.co
        </Link>

        {checking ? (
          <p className="text-sm text-zinc-500">Checking your link…</p>
        ) : done ? (
          <>
            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center mb-5">
              <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h1 className="text-2xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-2">
              Password changed
            </h1>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
              You are signed in already — there is nothing else to do.
            </p>
            <Link
              href="/account"
              className="inline-flex items-center justify-center h-10 px-4 rounded-md bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
            >
              Go to your listings
            </Link>
          </>
        ) : !ready ? (
          <>
            <h1 className="text-2xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-2">
              This link has expired
            </h1>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
              Reset links only work once, and not for long. Ask for a new one and open it
              from the same device.
            </p>
            <Link
              href="/account"
              className="inline-flex items-center justify-center h-10 px-4 rounded-md bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 transition-colors"
            >
              Request another
            </Link>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-zinc-950 dark:text-white tracking-tight mb-2">
              Choose a new password
            </h1>
            <p className="text-zinc-600 dark:text-zinc-400 leading-relaxed mb-6">
              Eight characters or more. You will stay signed in afterwards.
            </p>

            <form onSubmit={save} className="space-y-4">
              <div>
                <label htmlFor="pw" className="block text-sm font-medium text-zinc-900 dark:text-zinc-200 mb-1.5">
                  New password
                </label>
                <input
                  id="pw"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={field}
                  required
                />
              </div>
              <div>
                <label htmlFor="pw2" className="block text-sm font-medium text-zinc-900 dark:text-zinc-200 mb-1.5">
                  Again
                </label>
                <input
                  id="pw2"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={field}
                  required
                />
              </div>

              {error && (
                <p className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 rounded-md bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-medium hover:bg-zinc-800 dark:hover:bg-zinc-200 disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {busy ? "Saving…" : "Set new password"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
