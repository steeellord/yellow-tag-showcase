'use client';

import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import Button from './Button';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
}

export default function EmptyState({ icon, title, description, actionLabel, onAction, actionHref }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 bg-white/50 px-6 py-10 text-center dark:border-white/10 dark:bg-white/5"
    >
      <div className="empty-float mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-b from-brand-50 to-slate-100 text-brand-500 shadow-inner dark:from-brand-500/15 dark:to-white/5 dark:text-brand-300">
        {icon}
      </div>
      <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
      {description && <p className="mt-1 max-w-xs text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>}
      {actionLabel && onAction && (
        <Button variant="primary" size="md" className="mt-5" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
      {actionLabel && actionHref && !onAction && (
        <a href={actionHref} className="mt-5">
          <Button variant="primary" size="md" type="button">
            {actionLabel}
          </Button>
        </a>
      )}
    </motion.div>
  );
}
