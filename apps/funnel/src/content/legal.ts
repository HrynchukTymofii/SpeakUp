/** Legal pages by slug (/legal/<slug>). The pages are placeholders until the real documents exist. */
export const LEGAL_DOCS: Record<string, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  cookies: "Cookie Policy",
  subscription: "Subscription Terms",
};

/**
 * Company details shown in the funnel footer. PLACEHOLDER: the address is invented and the phone
 * uses the fictional 555-01xx range; replace both with the registered entity's details before launch.
 */
export const COMPANY = {
  name: "Unmuted Inc.",
  address: "1250 Mission Street, Suite 400, San Francisco, CA 94103, USA",
  phone: "+1 (415) 555-0142",
  email: "support@unmuted.com",
};
