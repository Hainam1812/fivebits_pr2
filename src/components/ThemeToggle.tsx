import React from 'react';
import { sfx } from '../lib/sfx';
import { useTheme } from './ThemeProvider';

export const ThemeToggle: React.FC = () => {
  const { theme, setTheme } = useTheme();

  const handleSelect = (next: 'pixel' | 'navy') => {
    if (next === theme) return;
    sfx.playClick();
    setTheme(next);
  };

  return (
    <div
      className="theme-subpanel inline-flex items-center p-1 gap-1 shrink-0"
      role="group"
      aria-label="Chọn giao diện"
    >
      <button
        type="button"
        onClick={() => handleSelect('pixel')}
        aria-pressed={theme === 'pixel'}
        className={[
          'font-display text-xs sm:text-sm px-2.5 sm:px-3 min-h-[32px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150',
          'rounded-[calc(var(--radius-control)-3px)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-info)]',
          theme === 'pixel'
            ? 'theme-btn-active-tab font-bold'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold',
        ].join(' ')}
      >
        Pixel
      </button>
      <button
        type="button"
        onClick={() => handleSelect('navy')}
        aria-pressed={theme === 'navy'}
        className={[
          'font-display text-xs sm:text-sm px-2.5 sm:px-3 min-h-[32px] whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150',
          'rounded-[calc(var(--radius-control)-3px)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-info)]',
          theme === 'navy'
            ? 'theme-btn-active-tab font-bold'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold',
        ].join(' ')}
      >
        Navy
      </button>
    </div>
  );
};
