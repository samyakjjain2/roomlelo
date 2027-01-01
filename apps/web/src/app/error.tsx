'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';
import { Button, buttonClasses, Card } from '@roomrenter/ui';
import { reportClientError } from '../lib/sentry-client';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('KamraLelo UI error:', error);
    reportClientError(error, { boundary: 'app_error' });
  }, [error]);

  return (
    <main className="flex min-h-[70vh] items-center justify-center bg-[#f6f7fb] px-4 py-12">
      <Card className="w-full max-w-md space-y-5 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950">
            Something went wrong
          </h1>
          <p className="text-sm leading-relaxed text-slate-600">
            This page hit an unexpected error. Your account and listings are safe — try reloading
            this section.
          </p>
          {error.digest && (
            <p className="font-mono text-[11px] text-slate-500">Ref: {error.digest}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Button size="md" variant="primary" onClick={() => reset()}>
            <RefreshCw className="h-4 w-4" />
            Try Again
          </Button>
          <Link href="/" className={buttonClasses({ size: 'md', variant: 'secondary' })}>
            <Home className="h-4 w-4" />
            Back to Home
          </Link>
        </div>
      </Card>
    </main>
  );
}
