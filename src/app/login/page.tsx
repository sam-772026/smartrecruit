import { redirect } from "next/navigation";
import { getStaff } from "@/lib/staff";
import { Icon } from "@/components/icons";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff sign-in · CareMatch" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getStaff()) redirect("/");
  const { next } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-12">
      <span aria-hidden="true" className="mb-5 grid size-10 place-items-center rounded-[10px] bg-accent text-on-accent"><Icon name="heart" size={20} /></span>
      <h1 className="text-[26px] font-semibold tracking-tight">Staff sign-in</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Use your own CareMatch account. Ask an admin if you don&apos;t have one yet.</p>
      <LoginForm next={next ?? ""} />
      <p className="mt-8 text-xs text-faint">Candidates: please use the link in your invitation email instead.</p>
    </main>
  );
}
