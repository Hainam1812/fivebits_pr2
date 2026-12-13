import React from 'react';
import { sfx } from '../lib/sfx';
import type { GameMode } from '../types';
import {
  PixelBirdIcon,
  PixelFaceIcon,
  PixelGearIcon,
  PixelMusicIcon,
  PixelPoseTestIcon,
} from './PixelIcons';
import { useTheme } from './ThemeProvider';

interface SidebarProps {
  activeMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onOpenSettings: () => void;
}

const MODE_ITEMS: Array<{
  id: GameMode;
  label: string;
  shortLabel: string;
  sublabel: string;
}> = [
  {
    id: 'mimic',
    label: 'Mimic Challenge',
    shortLabel: 'Mimic',
    sublabel: 'Camera 30s',
  },
  {
    id: 'bird',
    label: 'Meme Bird',
    shortLabel: 'Bird',
    sublabel: 'Bay vượt cột',
  },
  {
    id: 'beat',
    label: 'Meme Beat',
    shortLabel: 'Beat',
    sublabel: 'Nhịp điệu',
  },
  {
    id: 'test',
    label: 'Meme Test',
    shortLabel: 'Test',
    sublabel: 'Kiểm tra pose',
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeMode,
  onSelectMode,
  onOpenSettings,
}) => {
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
        className="hidden md:flex flex-col w-56 shrink-0 pt-6 pb-6 pl-4"
      >
        <div className="theme-panel p-3 flex flex-col gap-2 flex-1 justify-between">
          <div className="flex flex-col gap-2">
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
                  ) : item.id === 'bird' ? (
                    <PixelBirdIcon size={20} />
                  ) : item.id === 'beat' ? (
                    <PixelMusicIcon size={20} />
                  ) : (
                    <PixelPoseTestIcon size={20} />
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

          {/* Nút bánh răng ở cuối sidebar mở drawer Nhận diện */}
          <div className="pt-2 mt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                sfx.playClick();
                onOpenSettings();
              }}
              className="w-full text-left px-3 py-2.5 flex items-center gap-3 cursor-pointer transition-all duration-150 rounded-[var(--radius-control)] border-[var(--border-width-sm)] border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-surface-alt)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]"
            >
              <PixelGearIcon size={18} className="text-[var(--accent-info)]" />
              <div className="flex flex-col min-w-0">
                <span className="font-display font-bold text-sm leading-tight truncate">
                  Nhận diện
                </span>
                <span className="font-body text-xs text-[var(--text-secondary)] leading-tight">
                  Cài đặt &amp; Dataset
                </span>
              </div>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Chọn chế độ chơi"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-header)] px-3 py-2"
      >
        <div className="flex items-center gap-2 max-w-md mx-auto">
          <div className="grid grid-cols-4 gap-1 flex-1">
            {MODE_ITEMS.map((item) => {
              const active = activeMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleClick(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'min-h-[44px] px-1 py-1.5 flex items-center justify-center gap-1 cursor-pointer transition-all duration-150',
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
                    <PixelFaceIcon size={15} />
                  ) : item.id === 'bird' ? (
                    <PixelBirdIcon size={15} />
                  ) : item.id === 'beat' ? (
                    <PixelMusicIcon size={15} />
                  ) : (
                    <PixelPoseTestIcon size={15} />
                  )}
                  <span className="font-display font-bold text-[11px] truncate">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              sfx.playClick();
              onOpenSettings();
            }}
            aria-label="Cài đặt nhận diện"
            title="Cài đặt nhận diện"
            className="min-h-[44px] min-w-[44px] px-2.5 flex items-center justify-center cursor-pointer rounded-[var(--radius-control)] border-[var(--border-width-sm)] bg-[var(--bg-surface)] text-[var(--accent-info)] border-[var(--border-subtle)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--accent-info)]"
          >
            <PixelGearIcon size={18} />
          </button>
        </div>
      </nav>
    </>
  );
};
