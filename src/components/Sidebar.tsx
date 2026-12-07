import React from 'react';
import { sfx } from '../lib/sfx';
import type { GameMode } from '../types';
import { PixelBirdIcon, PixelFaceIcon } from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface SidebarProps {
  activeMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
}

const MODE_ITEMS: Array<{
  id: GameMode;
  label: string;
  sublabel: string;
}> = [
  {
    id: 'mimic',
    label: 'Mimic Challenge',
    sublabel: 'Camera 30s',
  },
  {
    id: 'bird',
    label: 'Meme Bird',
    sublabel: 'Bay vượt cột',
  },
];

export const Sidebar: React.FC<SidebarProps> = ({ activeMode, onSelectMode }) => {
  const { theme } = useTheme();

  const handleClick = (mode: GameMode) => {
    if (mode === activeMode) return;
    sfx.playClick();
    onSelectMode(mode);
  };

  return (
    <>
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Chọn chế độ chơi"
        className="hidden md:flex flex-col w-56 shrink-0 pt-6 pl-4"
      >
        <div className="theme-panel p-3 flex flex-col gap-2">
          <p
            className={[
              'font-display font-bold text-xs text-[var(--text-secondary)] px-2 pt-1 pb-1',
              theme === 'navy' ? 'uppercase tracking-[0.07em]' : '',
            ].join(' ')}
          >
            CHẾ ĐỘ CHƠI
          </p>

          {MODE_ITEMS.map((item) => {
            const active = activeMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleClick(item.id)}
                aria-current={active ? 'page' : undefined}
                className={[
                  'w-full text-left px-3 py-2.5 flex items-center gap-3 cursor-pointer transition-all duration-150',
                  'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                  active
                    ? theme === 'pixel'
                      ? 'bg-[#E8C27A] text-[#070A15] border-[#070A15] shadow-[3px_3px_0_#070A15]'
                      : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white border-[rgba(192,132,252,0.5)] shadow-[0_6px_20px_rgba(99,102,241,0.38)]'
                    : 'bg-transparent text-[var(--text-primary)] border-transparent hover:bg-[var(--bg-surface-alt)]',
                ].join(' ')}
              >
                {item.id === 'mimic' ? (
                  <PixelFaceIcon size={20} />
                ) : (
                  <PixelBirdIcon size={20} />
                )}
                <div className="flex flex-col min-w-0">
                  <span className="font-display font-bold text-sm leading-tight truncate">
                    {item.label}
                  </span>
                  <span
                    className={[
                      'font-body text-xs leading-tight',
                      active
                        ? theme === 'pixel'
                          ? 'text-[#070A15]/80 font-semibold'
                          : 'text-white/85'
                        : 'text-[var(--text-secondary)]',
                    ].join(' ')}
                  >
                    {item.sublabel}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (zero horizontal squeeze) */}
      <nav
        aria-label="Chọn chế độ chơi"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 py-2"
      >
        <div className="grid grid-cols-2 gap-2 max-w-md mx-auto">
          {MODE_ITEMS.map((item) => {
            const active = activeMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleClick(item.id)}
                aria-current={active ? 'page' : undefined}
                className={[
                  'min-h-[44px] px-3 py-2 flex items-center justify-center gap-2 cursor-pointer transition-all duration-150',
                  'rounded-[var(--radius-control)] border-[var(--border-width-sm)]',
                  'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]',
                  active
                    ? theme === 'pixel'
                      ? 'bg-[#E8C27A] text-[#070A15] border-[#070A15] shadow-[2px_3px_0_#070A15]'
                      : 'bg-gradient-to-r from-[#6366F1] to-[#8B5CF6] text-white border-[rgba(192,132,252,0.5)] shadow-[0_4px_14px_rgba(99,102,241,0.35)]'
                    : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-subtle)]',
                ].join(' ')}
              >
                {item.id === 'mimic' ? (
                  <PixelFaceIcon size={18} />
                ) : (
                  <PixelBirdIcon size={18} />
                )}
                <span className="font-display font-bold text-xs whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
