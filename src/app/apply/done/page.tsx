import { Card } from "@/components/ui";

export default async function DonePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <main className="mx-auto max-w-xl px-4 py-10">
      <Card>
        {sp.withdrawn ? (
          <>
            <h1 className="text-xl font-semibold tracking-tight">You&apos;ve withdrawn</h1>
            <p className="mt-2 text-sm text-muted">Your answers and any recordings have been deleted. Thanks for your interest.</p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold tracking-tight">Thanks, your answers are in</h1>
            <p className="mt-2 text-sm text-muted">
              Our hiring team will read them and be in touch about next steps. A person makes every decision; the AI only helps us read answers consistently. You can close this page.
            </p>
          </>
        )}
      </Card>
    </main>
  );
}
