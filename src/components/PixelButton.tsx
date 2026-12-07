import React from 'react';
import { sfx } from '../lib/sfx';

type ButtonVariant =
  | 'start'
  | 'gold'
  | 'primary'
  | 'outline'
  | 'yellow'
  | 'cyan'
  | 'green'
  | 'red'
  | 'purple';

interface PixelButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  silent?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  start: 'theme-btn-start',
  gold: 'theme-btn-gold',
  yellow: 'theme-btn-gold',
  primary: 'theme-btn-primary',
  cyan: 'theme-btn-primary',
  green: 'theme-btn-start',
  red: 'theme-btn-gold',
  outline: 'theme-btn-outline',
  purple: 'theme-btn-outline',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'px-3 py-1.5 text-xs sm:text-sm min-h-[40px]',
  md: 'px-5 py-2.5 text-sm sm:text-base min-h-[44px]',
  lg: 'px-8 py-3.5 text-base sm:text-lg min-h-[52px]',
};

export const PixelButton: React.FC<PixelButtonProps> = ({
  variant = 'gold',
  size = 'md',
  silent = false,
  className = '',
  onClick,
  children,
  disabled,
  type = 'button',
  ...rest
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!disabled && !silent) {
      sfx.playClick();
    }
    onClick?.(e);
  };

  return (
    <button
      type={type}
      disabled={disabled}
      onClick={handleClick}
      className={[
        'theme-btn font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 select-none cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  );
};
