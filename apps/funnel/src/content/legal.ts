/** Legal pages by slug (/legal/<slug>). The pages are placeholders until the real documents exist. */
export const LEGAL_DOCS: Record<string, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  cookies: "Cookie Policy",
  subscription: "Subscription Terms",
};

/**
 * Short company address and phone for the funnel footer, kept to one line on a 375 px screen.
 * PLACEHOLDER: the address is invented and the phone uses the fictional 555-01xx range; replace
 * both with the registered entity's details before launch.
 */
export const COMPANY = {
  address: "1250 Mission St, San Francisco, CA",
  phone: "+1 (415) 555-0142",
};

export const companyLine = () => `${COMPANY.address} · ${COMPANY.phone}`;
