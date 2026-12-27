import Link from 'next/link';
import { Compass, Home, SearchX } from 'lucide-react';
import { buttonClasses, Card } from '@roomrenter/ui';

export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#f6f8f7] px-4 py-12">
      <Card className="w-full max-w-md space-y-5 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e6f4f1] text-[#085f55]">
          <SearchX className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#064c44]">
            404 · Not Found
          </p>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950">
            We couldn&apos;t find that page
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            If you opened a room or flat link, the owner may have marked it rented, paused it, or
            saved it as a draft.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Link href="/explore" className={buttonClasses({ size: 'md', variant: 'primary' })}>
            <Compass className="h-4 w-4" />
            Explore Indore Homes
          </Link>
          <Link href="/" className={buttonClasses({ size: 'md', variant: 'secondary' })}>
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </Card>
    </main>
  );
}
