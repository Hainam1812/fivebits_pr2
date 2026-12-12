import React, { useMemo } from 'react';
import {
  BEAT_BGS,
  BEAT_MONSTERS,
  BEAT_PLAYERS,
  BEAT_STAGE_K,
  BEAT_STAGE_POS,
  BEAT_UI_KEYS,
  type BeatStagePlayerSlot,
  type SpriteMetric,
} from '../lib/beatAssets';
import { getStageCharacterFallbackUrls } from '../lib/beatSprites';
import type { ThemeName } from '../types';
import { SafeImg } from './SafeImg';

export interface BeatSceneDescriptor {
  bgIndex: number;
  monsterIndex: number; // -1 = Không có
  mFeet?: number;
  mState?: 'normal' | 'die';
  players: BeatStagePlayerSlot[];
  win?: boolean;
  loser?: boolean;
}

interface BeatStageSceneProps {
  scene: BeatSceneDescriptor;
  theme: ThemeName;
  dieNonce?: number;
  playerBounce?: boolean;
  botBounce?: boolean;
  reducedMotion?: boolean;
}

function getCharStyle(
  spr: SpriteMetric,
  px: number,
  x: number,
  feet: number,
  lift = 0
): React.CSSProperties {
  const k = BEAT_STAGE_K / px;
  return {
    position: 'absolute',
    width: `${spr.w * k}px`,
    height: `${spr.h * k}px`,
    left: `${x * BEAT_STAGE_K - spr.cx * k}px`,
    top: `${(feet - lift) * BEAT_STAGE_K - spr.bottom * k}px`,
    imageRendering: 'pixelated',
  };
}

function getShadowStyle(x: number, feet: number, r: number): React.CSSProperties {
  return {
    position: 'absolute',
    left: `${(x - r) * BEAT_STAGE_K}px`,
    width: `${2 * r * BEAT_STAGE_K}px`,
    top: `${feet * BEAT_STAGE_K - 9}px`,
    height: '18px',
    borderRadius: '50%',
    background: 'rgba(8, 4, 20, 0.45)',
    pointerEvents: 'none',
  };
}

/**
 * Dựng cảnh 1280x720 = background + bóng + đối thủ + chữ WIN + người chơi.
 * Mọi ảnh đều đi qua SafeImg (Image probe + fallback sprite/CSS -> 0 ảnh vỡ).
 */
export const BeatStageScene: React.FC<BeatStageSceneProps> = ({
  scene,
  theme,
  dieNonce = 0,
  playerBounce = false,
  botBounce = false,
  reducedMotion = false,
}) => {
  const fallbacks = useMemo(() => getStageCharacterFallbackUrls(theme), [theme]);

  if (scene.loser) {
    return (
      <div
        className="absolute inset-0 flex flex-col items-center justify-center"
        style={{ backgroundColor: '#0c0a18' }}
      >
        <SafeImg
          assetKey={BEAT_UI_KEYS.loseText}
          decorative={false}
          alt="LOSER"
          fallbackColor="var(--bg-surface)"
          fallbackLabel="LOSER!"
          className="pixelated"
          style={{ width: '661px', maxWidth: '80%', height: 'auto' }}
        />
      </div>
    );
  }

  const bgDef = BEAT_BGS[scene.bgIndex] ?? BEAT_BGS[0];
  const monster =
    scene.monsterIndex >= 0 && scene.monsterIndex < BEAT_MONSTERS.length
      ? BEAT_MONSTERS[scene.monsterIndex]
      : null;
  const mFeet = scene.mFeet ?? BEAT_STAGE_POS.monster.feet;
  const isMonsterDie = Boolean(monster && scene.mState === 'die' && monster.die);
  const monsterSprite = monster
    ? isMonsterDie && monster.die
      ? monster.die
      : monster.normal
    : null;
  const monsterLift = monster ? (isMonsterDie ? 0 : monster.lift) : 0;

  return (
    <div className="absolute inset-0 w-[1280px] h-[720px] overflow-hidden bg-[#000]">
      {/* Lớp 1: Background */}
      <SafeImg
        assetKey={bgDef.key}
        decorative
        fallbackColor={bgDef.fallbackColor}
        className="absolute inset-0 w-[1280px] h-[720px] object-cover pixelated"
      />

      {/* Lớp 2: Đối thủ (nếu có; "Không có" thì ẩn hoàn toàn) */}
      {monster && monsterSprite && (
        <>
          <div style={getShadowStyle(BEAT_STAGE_POS.monster.x, mFeet, monster.human ? 12 : 18)} />
          <div
            className="absolute inset-0 pointer-events-none transition-transform duration-100"
            style={{
              transform:
                !reducedMotion && botBounce && !isMonsterDie
                  ? 'translate3d(0, -6px, 0)'
                  : 'translate3d(0, 0, 0)',
            }}
          >
            <SafeImg
              assetKey={monsterSprite.key}
              decorative
              restartGif={isMonsterDie}
              restartNonce={isMonsterDie ? dieNonce : 0}
              fallbackSprite={isMonsterDie ? fallbacks.botSadUrl : fallbacks.botUrl}
              fallbackColor="var(--accent-danger)"
              style={getCharStyle(
                monsterSprite,
                monster.px,
                BEAT_STAGE_POS.monster.x,
                mFeet,
                monsterLift
              )}
            />
          </div>
        </>
      )}

      {/* Lớp 3: Chữ WIN */}
      {scene.win && (
        <SafeImg
          assetKey={BEAT_UI_KEYS.winText}
          decorative={false}
          alt="WIN"
          fallbackColor="transparent"
          fallbackLabel="WIN!"
          className="absolute left-1/2 top-[70px] w-[584px] -ml-[292px] pixelated pointer-events-none"
          style={{
            animation: reducedMotion ? undefined : 'beatWinPop .6s steps(6) both',
          }}
        />
      )}

      {/* Lớp 4: Người chơi (1 hoặc 2 người ở màn đôi) */}
      {scene.players.map((pl, idx) => {
        const P = BEAT_PLAYERS[pl.p] ?? BEAT_PLAYERS[0];
        const f = pl.feet ?? BEAT_STAGE_POS.player.feet;
        const sprite =
          pl.facing === 'right' && P.faceRight ? P.faceRight : P.faceLeft;

        return (
          <React.Fragment key={`${pl.p}-${idx}`}>
            <div style={getShadowStyle(pl.x, f, 12)} />
            <div
              className="absolute inset-0 pointer-events-none transition-transform duration-100"
              style={{
                transform:
                  !reducedMotion && playerBounce
                    ? 'translate3d(0, -8px, 0)'
                    : 'translate3d(0, 0, 0)',
              }}
            >
              <SafeImg
                assetKey={sprite.key}
                decorative
                fallbackSprite={fallbacks.playerUrl}
                fallbackColor="var(--accent-primary)"
                style={getCharStyle(sprite, P.px, pl.x, f)}
              />
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};
