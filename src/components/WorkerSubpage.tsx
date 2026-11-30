import Link from "next/link";

export function WorkerSubpage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col bg-[#f5f7f6]">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-brand-700 px-4 py-3 text-white">
        <Link href="/worker" className="text-lg" aria-label="Back">
          ←
        </Link>
        <p className="font-semibold">{title}</p>
      </header>
      <main className="flex-1 space-y-4 p-4 pb-10">{children}</main>
    </div>
  );
}
