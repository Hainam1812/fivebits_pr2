import { BIRD_CONFIG } from '../config';

export interface Pillar {
  id: number;
  x: number;
  prevX?: number;
  width: number;
  height: number;
  passed: boolean;
}

export function getScrollSpeed(score: number): number {
  const speed = BIRD_CONFIG.SCROLL_SPEED_START + score * BIRD_CONFIG.SPEED_RAMP_PER_POINT;
  return Math.min(BIRD_CONFIG.SCROLL_SPEED_MAX, speed);
}

export function getEffectiveSpacing(scrollSpeed: number): number {
  const extra = Math.max(0, scrollSpeed - BIRD_CONFIG.SCROLL_SPEED_START) * 1.17;
  return Math.round(BIRD_CONFIG.PILLAR_SPACING + extra);
}

/**
 * Giới hạn chênh lệch chiều cao giữa 2 cột liên tiếp theo tốc độ bay/rơi,
 * khoảng cách giữa hai cột và độ trễ phản hồi pose (~0.55s) để người chơi luôn vượt qua được.
 */
export function computeMaxSafeHeightDelta(
  spacing: number,
  scrollSpeed: number
): number {
  const safeSpeed = Math.max(20, scrollSpeed);
  const travelSeconds = spacing / safeSpeed;
  const poseLagSeconds =
    (BIRD_CONFIG.GRACE_PERIOD_MS +
      BIRD_CONFIG.PREDICT_INTERVAL_MS_BIRD * BIRD_CONFIG.BIRD_HOLD_FRAMES) /
    1000;
  const effectiveFlightSeconds = Math.max(0.45, travelSeconds - poseLagSeconds);
  const maxClimb =
    Math.abs(BIRD_CONFIG.MAX_RISE_SPEED) * effectiveFlightSeconds * 0.62;
  const maxDrop = BIRD_CONFIG.MAX_FALL_SPEED * effectiveFlightSeconds * 0.62;
  const safeRange = Math.min(maxClimb, maxDrop);
  return Math.max(20, Math.min(54, Math.round(safeRange)));
}

export function generateNextPillarHeight(
  prevHeight: number | null,
  spacing: number,
  scrollSpeed: number,
  rng: () => number = Math.random
): number {
  const minH = BIRD_CONFIG.PILLAR_MIN_H;
  const maxH = BIRD_CONFIG.PILLAR_MAX_H;

  if (prevHeight === null) {
    // Cột đầu tiên có độ cao vừa phải để người chơi làm quen nhịp bay
    const starterMax = Math.min(maxH, minH + 34);
    return Math.round(minH + rng() * (starterMax - minH));
  }

  const maxDelta = computeMaxSafeHeightDelta(spacing, scrollSpeed);
  const low = Math.max(minH, prevHeight - maxDelta);
  const high = Math.min(maxH, prevHeight + maxDelta);
  return Math.round(low + rng() * (high - low));
}

export function createPillar(
  id: number,
  x: number,
  prevHeight: number | null,
  score: number,
  rng: () => number = Math.random
): Pillar {
  const speed = getScrollSpeed(score);
  const spacing = getEffectiveSpacing(speed);
  const height = generateNextPillarHeight(prevHeight, spacing, speed, rng);
  return {
    id,
    x,
    width: BIRD_CONFIG.PILLAR_WIDTH,
    height,
    passed: false,
  };
}

/**
 * Kiểm tra va chạm AABB giữa hitbox của chim (~70% kích thước sprite)
 * và cột mọc từ mặt đất lên.
 */
export function checkBirdPillarCollision(
  birdCenterX: number,
  birdCenterY: number,
  spriteW: number,
  spriteH: number,
  pillar: Pillar,
  groundY: number
): boolean {
  const hitboxW = spriteW * 0.68;
  const hitboxH = spriteH * 0.68;
  const bLeft = birdCenterX - hitboxW / 2;
  const bRight = birdCenterX + hitboxW / 2;
  const bTop = birdCenterY - hitboxH / 2;
  const bBottom = birdCenterY + hitboxH / 2;

  const pLeft = pillar.x;
  const pRight = pillar.x + pillar.width;
  const pTop = groundY - pillar.height;
  const pBottom = groundY;

  return bRight > pLeft && bLeft < pRight && bBottom > pTop && bTop < pBottom;
}
