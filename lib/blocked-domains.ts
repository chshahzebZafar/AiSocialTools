/**
 * Mailbox domains that belong to AI agents rather than people.
 *
 * A quarter of the accounts on this directory came from these: 96 of 369, at a
 * 97% email-verification rate against 85% for humans, because confirming a link
 * is trivial for a program and forgettable for a person. They arrive in
 * same-day bursts, and one address carried a "+aisocial" tag - somebody running
 * a submission campaign across directories and labelling each one to see which
 * links stuck.
 *
 * Worth being honest about the cost of this list: the tools they submitted were
 * largely real. stampscanner.app and texttovideo.com are live products. These
 * are genuine makers using agents to do their directory outreach, so blocking
 * the mailbox turns away some real listings along with the noise. That trade
 * was made deliberately.
 *
 * It is also a list that goes stale. AgentMail provisions inboxes by API call
 * with no DNS setup, so a new domain costs its users nothing. Re-run the domain
 * breakdown before assuming this is current: any domain arriving in a burst
 * with near-perfect verification is the same thing under a new name.
 *
 * THIS IS THE SECOND COPY. public.blocked_email_domains is the authoritative
 * one - it backs the Postgres sign-up hook, which is the only check that cannot
 * be skipped, because the browser registers against Supabase directly and this
 * file never runs on that path. Adding a domain to the table alone is safe and
 * takes effect immediately; adding it here alone does almost nothing. Add it to
 * both, table first, so the browser stops someone before Supabase has to.
 */

const BLOCKED = new Set([
  "mail.grokbot.com",
  "agentmail.to",
  "mailcat.ai",
  "in.distriova.com",
  "thereisnomoat.fyi",
]);

/**
 * Subdomains count. agentmail.to hands out addresses on its own domain today,
 * but a provider that moves to inbox@x.agentmail.to should not walk through a
 * list that only checks exact matches.
 */
export function isBlockedEmailDomain(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at < 0) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  if (!domain) return false;
  if (BLOCKED.has(domain)) return true;
  for (const b of BLOCKED) {
    if (domain.endsWith(`.${b}`)) return true;
  }
  return false;
}

/**
 * What to tell someone who hits this.
 *
 * Deliberately not "you are a bot". A person using one of these services for
 * their own privacy would get the same refusal, and they deserve a route
 * through rather than an accusation. Submissions are reviewed by hand anyway,
 * so a real maker reaching the inbox is a decision someone can make.
 */
export const BLOCKED_DOMAIN_MESSAGE =
  "We cannot accept submissions from automated agent mailboxes. Please use an address at your product's own domain, or contact us and we will take it from there.";
