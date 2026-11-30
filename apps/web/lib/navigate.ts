/**
 * Leaves the app for another page (Stripe's checkout). Its own module so tests can stand in for
 * a full-page navigation, which jsdom can't do.
 */
export function goTo(url: string): void {
  window.location.assign(url);
}
