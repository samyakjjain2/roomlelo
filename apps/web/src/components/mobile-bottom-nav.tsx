'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Calendar, Compass, Heart, MessageSquare, UserCircle2 } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/saved', label: 'Saved', icon: Heart },
  { href: '/visits', label: 'Visits', icon: Calendar },
  { href: '/inbox', label: 'Inbox', icon: MessageSquare },
  { href: '/account', label: 'Account', icon: UserCircle2 },
];

const HIDDEN_PREFIXES = ['/login', '/landlord/new'];

export function MobileBottomNav() {
  const pathname = usePathname();
  if (!pathname || HIDDEN_PREFIXES.some((p) => pathname.startsWith(p))) {
    return null;
  }

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-900/[0.09] bg-white/95 backdrop-blur-md md:hidden pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid h-16 grid-cols-5 items-center">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={`flex h-full flex-col items-center justify-center gap-1 text-[10px] font-semibold transition ${
                active ? 'text-[#312e81]' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
