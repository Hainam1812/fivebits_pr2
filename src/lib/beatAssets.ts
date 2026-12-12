import type { PlayerVisualPose } from './beatSprites';

export interface BeatCustomAssets {
  background: string | null;
  player: Record<PlayerVisualPose, string | null>;
  opponent: {
    idle: string | null;
    bounce: string | null;
    sad: string | null;
  };
  playerIcon: string | null;
  opponentIcon: string | null;
  hasAnyGif: boolean;
  hasPlayerGif: boolean;
  hasOpponentGif: boolean;
  loadedNames: string[];
}

// Tự động nạp mọi file ảnh/GIF đặt trong src/assets/beat/ để Vite nhúng thẳng vào 1 file HTML khi build
const rawModules = import.meta.glob<string>('../assets/beat/*.{gif,png,webp,jpg,jpeg}', {
  eager: true,
  import: 'default',
});

function buildAssetMap(): Map<string, string> {
  const map = new Map<string, string>();
  for (const [fullPath, url] of Object.entries(rawModules)) {
    const file = fullPath.split('/').pop() ?? '';
    const stem = file.replace(/\.[^.]+$/, '').toLowerCase();
    if (stem && typeof url === 'string') {
      map.set(stem, url);
    }
  }
  return map;
}

function pickFirst(map: Map<string, string>, keys: string[]): string | null {
  for (const k of keys) {
    const hit = map.get(k);
    if (hit) return hit;
  }
  return null;
}

export function loadBeatCustomAssets(): BeatCustomAssets {
  const map = buildAssetMap();

  const background = pickFirst(map, ['background', 'bg', 'stage', 'stage-bg', 'backdrop']);

  const playerIdle = pickFirst(map, ['player-idle', 'player']);
  const player: Record<PlayerVisualPose, string | null> = {
    idle: playerIdle,
    pose1: pickFirst(map, ['player-pose1', 'pose1']) ?? playerIdle,
    pose2: pickFirst(map, ['player-pose2', 'pose2']) ?? playerIdle,
    pose3: pickFirst(map, ['player-pose3', 'pose3']) ?? playerIdle,
    pose4: pickFirst(map, ['player-pose4', 'pose4']) ?? playerIdle,
    pose5: pickFirst(map, ['player-pose5', 'pose5']) ?? playerIdle,
    miss: pickFirst(map, ['player-miss', 'miss']) ?? playerIdle,
  };

  const oppIdle = pickFirst(map, ['opponent-idle', 'opponent', 'bot-idle', 'bot']);
  const opponent = {
    idle: oppIdle,
    bounce: pickFirst(map, ['opponent-bounce', 'bot-bounce', 'opponent-sing']) ?? oppIdle,
    sad: pickFirst(map, ['opponent-sad', 'bot-sad', 'opponent-miss']) ?? oppIdle,
  };

  const playerIcon = pickFirst(map, ['player-icon']) ?? playerIdle;
  const opponentIcon = pickFirst(map, ['opponent-icon', 'bot-icon']) ?? oppIdle;

  const hasPlayerGif = Object.values(player).some(Boolean);
  const hasOpponentGif = Boolean(opponent.idle || opponent.bounce || opponent.sad);

  return {
    background,
    player,
    opponent,
    playerIcon,
    opponentIcon,
    hasAnyGif: Boolean(background || hasPlayerGif || hasOpponentGif),
    hasPlayerGif,
    hasOpponentGif,
    loadedNames: Array.from(map.keys()),
  };
}

export const beatCustomAssets = loadBeatCustomAssets();
