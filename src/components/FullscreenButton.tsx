import React from 'react';
import { PixelButton } from './PixelButton';
import {
  PixelFullscreenCollapseIcon,
  PixelFullscreenExpandIcon,
} from './PixelIcons';

interface FullscreenButtonProps {
  isFullscreen: boolean;
  onToggle: () => void;
}

export const FullscreenButton: React.FC<FullscreenButtonProps> = ({
  isFullscreen,
  onToggle,
}) => {
  return (
    <PixelButton
      variant="outline"
      size="sm"
      onClick={onToggle}
      aria-label={isFullscreen ? 'Thoát toàn màn hình (F)' : 'Toàn màn hình (F)'}
      title={isFullscreen ? 'Thoát toàn màn hình (F)' : 'Toàn màn hình (F)'}
      className="!px-2.5 !min-h-[36px] text-xs"
    >
      {isFullscreen ? (
        <PixelFullscreenCollapseIcon size={15} />
      ) : (
        <PixelFullscreenExpandIcon size={15} />
      )}
      <span className="hidden sm:inline">
        {isFullscreen ? 'THU NHỎ' : 'TOÀN MÀN'}
      </span>
    </PixelButton>
  );
};
