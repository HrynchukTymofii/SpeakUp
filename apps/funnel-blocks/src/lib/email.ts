/**
 * Email helpers shared by every funnel's email step. Pure: no React, no DOM.
 *
 * Suggestions follow the v1 spec (screen 26, after RiseGuide 34): from the first character, each row is what the
 * visitor typed + "@" + a common domain; once they type "@", the part after it filters the list.
 */

/** Order = expected share of sign-ups. Reorder from real data (BigQuery) once we have it. */
export const EMAIL_DOMAINS = [
  "gmail.com",
  "icloud.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "aol.com",
];

/** Common domain typos → the domain meant. Applied on submit and offered as "Did you mean…". */
export const EMAIL_TYPOS: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gamil.com": "gmail.com",
  "gnail.com": "gmail.com",
  "gmail.con": "gmail.com",
  "icloud.co": "icloud.com",
  "iclod.com": "icloud.com",
  "hotmial.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "outlok.com": "outlook.com",
  "yahoo.co": "yahoo.com",
  "yaho.com": "yahoo.com",
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function emailSuggestions(input: string, domains: string[] = EMAIL_DOMAINS): string[] {
  const v = input.trim();
  const parts = v.split("@");
  const local = parts[0];
  if (!local || parts.length > 2) return [];
  const typed = (parts[1] ?? "").toLowerCase();
  // A finished domain needs no dropdown; a domain that matches none (a work email) hides it.
  if (domains.includes(typed)) return [];
  return domains.filter((d) => d.startsWith(typed)).map((d) => `${local}@${d}`);
}

/** The domain the visitor probably meant, or null. */
export function typoFix(email: string): string | null {
  const domain = email.split("@")[1]?.toLowerCase();
  return (domain && EMAIL_TYPOS[domain]) || null;
}

export function fixEmailTypo(email: string): string {
  const fix = typoFix(email);
  return fix ? `${email.split("@")[0]}@${fix}` : email;
}
