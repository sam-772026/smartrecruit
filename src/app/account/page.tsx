import Link from "next/link";
import { requireStaff } from "@/lib/staff";
import { signOutStaff } from "@/app/staff-actions";
import { Card, Notice } from "@/components/ui";
import { PasswordForm } from "./PasswordForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your account · CareMatch" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const s = await requireStaff();
  const { first } = await searchParams;
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      {!s.mustChangePassword && <Link href="/" className="text-sm text-accent-ink">← Back</Link>}
      <h1 className="mb-1 mt-2 text-[24px] font-semibold tracking-tight">Your account</h1>
      <p className="mb-6 text-sm text-muted">{s.name} · {s.email}{s.isAdmin ? " · admin" : ""}</p>
      {(first || s.mustChangePassword) && (
        <div className="mb-4">
          <Notice tone="amber">Welcome. Your password was set by someone else, so choose your own before going on. Use 12 or more characters; a short sentence works well.</Notice>
        </div>
      )}
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Change password</h2>
        <PasswordForm />
      </Card>
      <form action={signOutStaff} className="mt-6">
        <button className="text-sm font-medium text-muted hover:text-ink">Sign out</button>
      </form>
    </main>
  );
}
