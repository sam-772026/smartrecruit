import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { maskEmail } from "@/lib/member-auth";
import { AuthShell, CodeForm, FormMessage } from "@/components/AuthShell";
import { joinVerify } from "../actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Enter your code · CareMatch" };

export default async function JoinCode({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const row = sp.c ? await db.loginCode.findUnique({ where: { id: sp.c }, select: { id: true, purpose: true, destination: true } }) : null;
  if (!row || row.purpose !== "student") redirect("/join");
  return (
    <AuthShell eyebrow="Sign in or join" title="Check your email">
      <FormMessage error={sp.error} />
      <CodeForm action={joinVerify} hidden={{ c: row.id }} email={maskEmail(row.destination)} demoCode={sp.d} restartHref="/join" />
    </AuthShell>
  );
}
