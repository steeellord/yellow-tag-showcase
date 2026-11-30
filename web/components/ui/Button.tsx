'use client';

import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Loader2 } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'glass' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

// onDrag*/onAnimation* are omitted: framer-motion redefines those handler
// names with gesture/animation signatures that clash with the DOM ones,
// and no Button caller uses them.
export interface ButtonProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onDrag' | 'onDragEnd' | 'onDragStart' | 'onAnimationStart' | 'onAnimationEnd' | 'onAnimationIteration'
  > {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    'bg-brand-500 text-white shadow-lg shadow-brand-500/30 hover:bg-brand-600 active:bg-brand-600 disabled:bg-brand-300',
  // Secondary carries the same visual weight as primary (solid surface,
  // ink text, real border + shadow) so a paired button never reads as a
  // ghost. Used for Sign Up next to Login and for back-to-rides actions.
  secondary:
    'bg-white text-slate-900 border border-slate-200 shadow-sm hover:bg-slate-50 active:bg-slate-100 dark:bg-white/10 dark:text-white dark:border-white/15 dark:hover:bg-white/15 dark:active:bg-white/15',
  glass:
    'glass text-slate-900 dark:text-white hover:bg-white/80 active:bg-white/80 dark:hover:bg-white/15 dark:active:bg-white/15',
  ghost:
    'bg-transparent text-slate-700 dark:text-slate-200 hover:bg-slate-100 active:bg-slate-100 dark:hover:bg-white/10 dark:active:bg-white/10',
  danger:
    'bg-red-600 text-white shadow-lg shadow-red-600/30 hover:bg-red-700 active:bg-red-700 disabled:bg-red-300',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-sm rounded-xl',
  md: 'px-5 py-2.5 text-sm rounded-2xl',
  lg: 'px-8 py-4 text-base rounded-2xl',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className = '', children, ...props },
  ref
) {
  const reduceMotion = useReducedMotion();
  const interactive = !reduceMotion && !disabled && !loading;
  // Commit buttons (primary/danger) get a faint hover lift on top of the
  // tap spring; glass/ghost stay flat so icon buttons never feel twitchy.
  const liftable = interactive && (variant === 'primary' || variant === 'secondary' || variant === 'danger');

  return (
    <motion.button
      ref={ref}
      disabled={disabled || loading}
      whileHover={liftable ? { scale: 1.015 } : undefined}
      whileTap={interactive ? { scale: 0.97 } : undefined}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 size={16} className="animate-spin" aria-hidden />}
      {children}
    </motion.button>
  );
});

export default Button;
