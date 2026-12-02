import { SignOutButton } from "./sign-out-button";

/** The top row of the admin app's pages (funnels, plans): where you are, and signing out. */
export function AdminHeader() {
  return (
    <header className="flex items-center justify-between gap-3">
      <p className="eyebrow">SpeakUp admin</p>
      <SignOutButton />
    </header>
  );
}
