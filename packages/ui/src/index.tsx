import * as React from 'react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'accent' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  className,
}: {
  variant?: NonNullable<ButtonProps['variant']>;
  size?: NonNullable<ButtonProps['size']>;
  className?: string;
} = {}): string {
  const variantStyles: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary:
      'bg-[#312e81] text-white shadow-[0_1px_2px_rgba(14,23,38,0.08),0_6px_14px_-6px_rgba(49,46,129,0.58)] ring-1 ring-inset ring-white/15 hover:bg-[#1e1b4b] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985]',
    secondary:
      'bg-white text-slate-900 border border-slate-300 shadow-[0_1px_2px_rgba(14,23,38,0.04)] hover:border-slate-400 hover:bg-[#f7f8fc] hover:-translate-y-[0.5px] active:translate-y-0 active:scale-[0.985]',
    accent:
      'bg-amber-400 text-slate-950 font-semibold shadow-[0_1px_2px_rgba(180,83,9,0.18),0_6px_14px_-6px_rgba(245,158,11,0.55)] ring-1 ring-inset ring-amber-200/60 hover:bg-amber-300 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985]',
    ghost:
      'bg-transparent text-slate-700 hover:bg-slate-900/[0.06] hover:text-slate-950 active:scale-[0.985]',
  };
  const sizeStyles: Record<NonNullable<ButtonProps['size']>, string> = {
    sm: 'h-8 px-3 text-xs rounded-[10px]',
    md: 'h-10 px-4 text-sm rounded-xl',
    lg: 'h-12 px-6 text-[15px] rounded-[14px]',
  };
  return cn(
    'inline-flex items-center justify-center gap-2 font-semibold tracking-[-0.01em] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312e81] disabled:opacity-50 disabled:pointer-events-none',
    variantStyles[variant],
    sizeStyles[size],
    className,
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={buttonClasses({ variant, size, className })}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'verified' | 'live' | 'warning' | 'neutral' | 'danger';
}

export function Badge({ className, tone = 'neutral', ...props }: BadgeProps) {
  const tones: Record<NonNullable<BadgeProps['tone']>, string> = {
    verified: 'bg-[#eef2ff] text-[#312e81] border-[#312e81]/20',
    live: 'bg-amber-50 text-amber-950 border-amber-300/80',
    warning: 'bg-orange-50 text-orange-950 border-orange-300',
    neutral: 'bg-slate-100 text-slate-800 border-slate-300/80',
    danger: 'bg-red-50 text-red-900 border-red-300',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.005em]',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Card({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-slate-900/[0.08] bg-white shadow-[0_1px_2px_rgba(14,23,38,0.04),0_8px_20px_-12px_rgba(14,23,38,0.1)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        className,
      )}
      {...props}
    />
  );
}

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export function Chip({ className, active = false, type = 'button', ...props }: ChipProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold tracking-[-0.005em] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312e81] active:scale-[0.97]',
        active
          ? 'bg-[#312e81] text-white border-[#312e81] shadow-[0_4px_10px_-4px_rgba(49,46,129,0.6)]'
          : 'bg-white text-slate-800 border-slate-300 hover:border-[#312e81]/50 hover:bg-[#eef2ff]/70 hover:text-[#1e1b4b]',
        className,
      )}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-slate-200/75', className)} />;
}
