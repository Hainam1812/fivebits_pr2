import React from 'react';
import { sfx } from '../lib/sfx';

type ButtonVariant = 'yellow' | 'cyan' | 'green' | 'red' | 'purple';

interface PixelButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  silent?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  yellow:
    'bg-[#ffd23f] text-[#1a1033] border-t-[#fff2a6] border-l-[#ffe47a] border-r-[#b88600] border-b-[#8a6200] hover:bg-[#ffe066]',
  cyan:
    'bg-[#4dd0e1] text-[#1a1033] border-t-[#b2f2fa] border-l-[#80e5f2] border-r-[#1f8a99] border-b-[#13606b] hover:bg-[#70dce8]',
  green:
    'bg-[#3ddc84] text-[#0c2618] border-t-[#9effc7] border-l-[#6ef0a6] border-r-[#1d9451] border-b-[#116335] hover:bg-[#5ae899]',
  red:
    'bg-[#ff4d4d] text-[#f8f7ff] border-t-[#ff9e9e] border-l-[#ff7878] border-r-[#a61b1b] border-b-[#730e0e] hover:bg-[#ff6666]',
  purple:
    'bg-[#3b267a] text-[#f8f7ff] border-t-[#7d64cf] border-l-[#654cb8] border-r-[#1c1042] border-b-[#100829] hover:bg-[#493094]',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'px-3 py-2 text-[10px] sm:text-xs min-h-[40px]',
  md: 'px-5 py-3 text-xs sm:text-sm min-h-[44px]',
  lg: 'px-7 py-4 text-sm sm:text-base min-h-[52px]',
};

export const PixelButton: React.FC<PixelButtonProps> = ({
  variant = 'yellow',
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
        'font-pixel inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 select-none',
        'border-4 cursor-pointer transition-transform duration-100',
        'shadow-[4px_4px_0_#000000]',
        'active:translate-x-[3px] active:translate-y-[3px] active:shadow-[1px_1px_0_#000000]',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4dd0e1]',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:active:translate-x-0 disabled:active:translate-y-0',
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
