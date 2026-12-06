import React from 'react';
import { sfx } from '../lib/sfx';
import { PixelButton } from './PixelButton';
import { PixelSoundOffIcon, PixelSoundOnIcon } from './PixelIcons';

interface SoundToggleProps {
  muted: boolean;
  onToggle: () => void;
}

export const SoundToggle: React.FC<SoundToggleProps> = ({ muted, onToggle }) => {
  const handlePress = () => {
    const nextMuted = !muted;
    sfx.setMuted(nextMuted);
    if (!nextMuted) {
      sfx.playClick();
    }
    onToggle();
  };

  return (
    <PixelButton
      variant={muted ? 'purple' : 'cyan'}
      size="sm"
      silent
      onClick={handlePress}
      aria-label={muted ? 'Bật âm thanh 8-bit' : 'Tắt âm thanh 8-bit'}
    >
      {muted ? <PixelSoundOffIcon size={16} /> : <PixelSoundOnIcon size={16} />}
      <span className="hidden sm:inline">{muted ? 'ÂM: TẮT' : 'ÂM: BẬT'}</span>
    </PixelButton>
  );
};
