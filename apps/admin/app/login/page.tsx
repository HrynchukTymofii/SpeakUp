import type { Metadata } from "next";
import { Mascot } from "@/components/mascot";
import { localPath } from "@/lib/local-path";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in — SpeakUp admin" };

/** The admin app's own sign-in: an email on the API's ADMIN_EMAILS list and the admin password. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { next } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <Mascot mood="happy" size={88} />
        <p className="eyebrow">SpeakUp admin</p>
        <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em]">Sign in</h1>
        <p className="text-muted">
          For the SpeakUp team. Use your work email and the admin password.
        </p>
      </div>
      <div className="card p-6">
        <LoginForm next={localPath(typeof next === "string" ? next : null)} />
      </div>
    </main>
  );
}
