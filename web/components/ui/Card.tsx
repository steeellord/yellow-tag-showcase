import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  glass?: boolean;
  children: ReactNode;
}

export default function Card({ glass = false, className = '', children, ...props }: CardProps) {
  return (
    <div
      className={
        glass
          ? `glass rounded-2xl transition-shadow duration-300 ${className}`
          : `rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow duration-300 dark:border-white/10 dark:bg-white/5 ${className}`
      }
      {...props}
    >
      {children}
    </div>
  );
}
