import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { BIRD_CONFIG } from '../config';
import {
  drawBird,
  drawGround,
  drawPillar,
  drawPoolParticles,
  drawSceneBackground,
  type PoolParticle,
} from '../lib/birdSprites';
import {
  checkBirdPillarCollision,
  createPillar,
  getEffectiveSpacing,
  getScrollSpeed,
  type Pillar,
} from '../lib/pillars';
import { sfx } from '../lib/sfx';
import type { BirdGamePhase, ThemeName } from '../types';

export interface BirdDebugStats {
  fps: number;
  vy: number;
  scrollSpeed: number;
  holdingSpace: boolean;
}

interface UseBirdGameLoopOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  theme: ThemeName;
  debugMode: boolean;
  onPillarPassed?: (newScore: number) => void;
  onPhaseChange?: (phase: BirdGamePhase) => void;
}

const FIXED_DT = 1 / 60;
const PARTICLE_POOL_SIZE = 28;
const BIRD_SPRITE_W = 16;
const BIRD_SPRITE_H = 12;

export function useBirdGameLoop({
  canvasRef,
  theme,
  debugMode,
  onPillarPassed,
  onPhaseChange,
}: UseBirdGameLoopOptions) {
  const [phase, setPhase] = useState<BirdGamePhase>('READY');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState<number>(BIRD_CONFIG.LIVES);
  const [countdownLabel, setCountdownLabel] = useState<'3' | '2' | '1' | 'GO!' | null>(
    null
  );
  const [isShaking, setIsShaking] = useState(false);
  const [debugStats, setDebugStats] = useState<BirdDebugStats>({
    fps: 60,
    vy: 0,
    scrollSpeed: BIRD_CONFIG.SCROLL_SPEED_START,
    holdingSpace: false,
  });

  const themeRef = useRef<ThemeName>(theme);
  themeRef.current = theme;

  const debugModeRef = useRef(debugMode);
  debugModeRef.current = debugMode;

  const onPillarPassedRef = useRef(onPillarPassed);
  onPillarPassedRef.current = onPillarPassed;

  const onPhaseChangeRef = useRef(onPhaseChange);
  onPhaseChangeRef.current = onPhaseChange;

  const phaseRef = useRef<BirdGamePhase>('READY');
  const holdingRef = useRef(false);
  const prevHoldingRef = useRef(false);

  // Mutable simulation state (zero allocations per frame)
  const simRef = useRef({
    birdX: BIRD_CONFIG.LOGICAL_WIDTH * BIRD_CONFIG.BIRD_X_RATIO,
    birdY: (BIRD_CONFIG.LOGICAL_HEIGHT - BIRD_CONFIG.GROUND_HEIGHT) * 0.5,
    prevBirdX: BIRD_CONFIG.LOGICAL_WIDTH * BIRD_CONFIG.BIRD_X_RATIO,
    prevBirdY: (BIRD_CONFIG.LOGICAL_HEIGHT - BIRD_CONFIG.GROUND_HEIGHT) * 0.5,
    vy: 0,
    liftBlend: 0,
    angleDeg: 0,
    prevAngleDeg: 0,
    scaleX: 1,
    scaleY: 1,
    prevScaleX: 1,
    prevScaleY: 1,
    knockbackX: 0,
    wingTimer: 0,
    wingFrame: 1,
    score: 0,
    lives: BIRD_CONFIG.LIVES as number,
    scrollDistance: 0,
    prevScrollDistance: 0,
    elapsedSec: 0,
    invincibleTimer: 0,
    hitStopTimer: 0,
    shakeTimer: 0,
    flashTimer: 0,
    plusOneTimer: 0,
    plusOneX: 0,
    plusOneY: 0,
    countdownTimer: 0,
    countdownStepIndex: -1,
    nextPillarId: 1,
    lastPillarHeight: null as number | null,
    pillars: [] as Pillar[],
  });

  // Pre-allocated particle pool
  const poolRef = useRef<PoolParticle[]>(
    Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.4,
      size: 2,
      color: '#E8C27A',
    }))
  );

  const reducedMotionRef = useRef(false);

  const updatePhase = useCallback((next: BirdGamePhase) => {
    phaseRef.current = next;
    setPhase(next);
    onPhaseChangeRef.current?.(next);
  }, []);

  const spawnParticle = useCallback(
    (x: number, y: number, vx: number, vy: number, color: string, size = 2) => {
      if (reducedMotionRef.current) return;
      const pool = poolRef.current;
      let target = pool[0];
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) {
          target = pool[i];
          break;
        }
      }
      target.active = true;
      target.x = x;
      target.y = y;
      target.vx = vx;
      target.vy = vy;
      target.maxLife = 0.38;
      target.life = 0.38;
      target.size = size;
      target.color = color;
    },
    []
  );

  const resetSimulation = useCallback((targetPhase: BirdGamePhase) => {
    const s = simRef.current;
    const midY = (BIRD_CONFIG.LOGICAL_HEIGHT - BIRD_CONFIG.GROUND_HEIGHT) * 0.5;
    const targetX = BIRD_CONFIG.LOGICAL_WIDTH * BIRD_CONFIG.BIRD_X_RATIO;

    s.birdX = targetPhase === 'COUNTDOWN' ? -16 : targetX;
    s.birdY = midY;
    s.prevBirdX = s.birdX;
    s.prevBirdY = s.birdY;
    s.vy = 0;
    s.liftBlend = 0;
    s.angleDeg = 0;
    s.prevAngleDeg = 0;
    s.scaleX = 1;
    s.scaleY = 1;
    s.prevScaleX = 1;
    s.prevScaleY = 1;
    s.knockbackX = 0;
    s.wingTimer = 0;
    s.wingFrame = 1;
    s.score = 0;
    s.lives = BIRD_CONFIG.LIVES;
    s.scrollDistance = 0;
    s.prevScrollDistance = 0;
    s.invincibleTimer = 0;
    s.hitStopTimer = 0;
    s.shakeTimer = 0;
    s.flashTimer = 0;
    s.plusOneTimer = 0;
    s.countdownTimer = 0;
    s.countdownStepIndex = -1;
    s.nextPillarId = 1;
    s.lastPillarHeight = null;
    s.pillars.length = 0;

    const pool = poolRef.current;
    for (let i = 0; i < pool.length; i++) {
      pool[i].active = false;
    }

    holdingRef.current = false;
    prevHoldingRef.current = false;
    setScore(0);
    setLives(BIRD_CONFIG.LIVES);
    setIsShaking(false);
    setCountdownLabel(null);
    updatePhase(targetPhase);
  }, [updatePhase]);

  const startGame = useCallback(() => {
    resetSimulation('COUNTDOWN');
  }, [resetSimulation]);

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'PLAYING') {
      holdingRef.current = false;
      updatePhase('PAUSED');
    } else if (phaseRef.current === 'PAUSED') {
      updatePhase('PLAYING');
    }
  }, [updatePhase]);

  const setFlappingInput = useCallback((flapping: boolean) => {
    holdingRef.current = flapping;
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      reducedMotionRef.current = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
    }

    const handleVisibility = () => {
      if (document.hidden && phaseRef.current === 'PLAYING') {
        holdingRef.current = false;
        updatePhase('PAUSED');
      }
    };

    const handleBlur = () => {
      if (phaseRef.current === 'PLAYING') {
        holdingRef.current = false;
        updatePhase('PAUSED');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let fpsCounter = 0;
    let fpsTimer = 0;
    let currentFps = 60;
    let debugSyncTimer = 0;

    const groundY = BIRD_CONFIG.LOGICAL_HEIGHT - BIRD_CONFIG.GROUND_HEIGHT;
    const targetBirdX = BIRD_CONFIG.LOGICAL_WIDTH * BIRD_CONFIG.BIRD_X_RATIO;

    const triggerHit = () => {
      const s = simRef.current;
      if (s.invincibleTimer > 0) return;

      s.lives = Math.max(0, s.lives - 1);
      setLives(s.lives);

      s.hitStopTimer = reducedMotionRef.current ? 0 : 0.08;
      s.shakeTimer = reducedMotionRef.current ? 0 : 0.22;
      if (s.shakeTimer > 0) setIsShaking(true);
      s.knockbackX = -6;
      s.vy = -78;
      sfx.playCollision();
      for (let i = 0; i < 6; i++) {
        spawnParticle(
          s.birdX,
          s.birdY,
          (Math.random() - 0.5) * 90,
          (Math.random() - 0.7) * 90,
          themeRef.current === 'pixel' ? '#FF8C6B' : '#38BDF8',
          2
        );
      }

      if (s.lives <= 0) {
        holdingRef.current = false;
        s.vy = Math.min(s.vy, -85);
        sfx.playBirdGameOver();
        updatePhase('GAMEOVER');
      } else {
        s.invincibleTimer = BIRD_CONFIG.INVINCIBLE_MS / 1000;
        sfx.playLoseLife();
      }
    };

    const stepPhysics = (dt: number) => {
      const s = simRef.current;
      s.elapsedSec += dt;

      if (s.flashTimer > 0) s.flashTimer = Math.max(0, s.flashTimer - dt);
      if (s.plusOneTimer > 0) {
        s.plusOneTimer = Math.max(0, s.plusOneTimer - dt);
        s.plusOneY -= 22 * dt;
      }

      if (s.shakeTimer > 0) {
        s.shakeTimer = Math.max(0, s.shakeTimer - dt);
        if (s.shakeTimer === 0) {
          setIsShaking(false);
        }
      }

      // Update pooled particles
      const pool = poolRef.current;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 180 * dt;
      }

      const currentPhase = phaseRef.current;

      if (currentPhase === 'READY') {
        s.scrollDistance += 26 * dt;
        s.birdX = targetBirdX;
        s.birdY = groundY * 0.5 + Math.sin(s.elapsedSec * 4) * 4;
        s.angleDeg = 0;
        s.scaleX = 1;
        s.scaleY = 1;
        s.wingTimer += dt;
        if (s.wingTimer >= 0.14) {
          s.wingTimer = 0;
          s.wingFrame = (s.wingFrame + 1) % 3;
        }
        return;
      }

      if (currentPhase === 'COUNTDOWN') {
        s.countdownTimer += dt;
        s.scrollDistance += 42 * dt;

        // Chim bay từ ngoài mép trái vào vị trí 25% và nhấp nhô nhịp nhàng
        const flyInProgress = Math.min(1, s.countdownTimer / 0.85);
        const easedX = 1 - Math.pow(1 - flyInProgress, 3);
        s.birdX = -16 + (targetBirdX + 16) * easedX;
        s.birdY = groundY * 0.5 + Math.sin(s.elapsedSec * 5.2) * 4.5;
        s.angleDeg = -4;
        s.wingTimer += dt;
        if (s.wingTimer >= 0.11) {
          s.wingTimer = 0;
          s.wingFrame = (s.wingFrame + 1) % 3;
        }

        const stepIdx = Math.min(3, Math.floor(s.countdownTimer / 0.65));
        if (stepIdx !== s.countdownStepIndex) {
          s.countdownStepIndex = stepIdx;
          const labels: Array<'3' | '2' | '1' | 'GO!'> = ['3', '2', '1', 'GO!'];
          const lbl = labels[stepIdx];
          setCountdownLabel(lbl);
          sfx.playCountdownBeep(lbl === 'GO!');
        }

        if (s.countdownTimer >= 2.25) {
          setCountdownLabel(null);
          s.birdX = targetBirdX;
          s.vy = -42;
          // Sinh cột đầu tiên ngoài mép phải
          const firstPillar = createPillar(
            s.nextPillarId++,
            BIRD_CONFIG.LOGICAL_WIDTH + 30,
            null,
            0
          );
          firstPillar.prevX = firstPillar.x;
          s.lastPillarHeight = firstPillar.height;
          s.pillars.push(firstPillar);
          updatePhase('PLAYING');
        }
        return;
      }

      if (currentPhase === 'PAUSED') {
        return;
      }

      if (currentPhase === 'GAMEOVER') {
        // Chim xoay tròn và rơi xuống mặt đất
        s.vy = Math.min(BIRD_CONFIG.MAX_FALL_SPEED * 1.2, s.vy + BIRD_CONFIG.GRAVITY * dt);
        s.birdY += s.vy * dt;
        s.angleDeg += 380 * dt;
        s.wingFrame = 3;
        const floorY = groundY - BIRD_SPRITE_H * 0.45;
        if (s.birdY >= floorY) {
          s.birdY = floorY;
          s.vy = 0;
        }
        return;
      }

      // === PLAYING ===
      if (s.hitStopTimer > 0) {
        s.hitStopTimer = Math.max(0, s.hitStopTimer - dt);
        return;
      }

      if (s.invincibleTimer > 0) {
        s.invincibleTimer = Math.max(0, s.invincibleTimer - dt);
      }

      // Hồi phục độ giật lùi khi va cột
      s.knockbackX += (0 - s.knockbackX) * Math.min(1, 14 * dt);

      const isHolding = holdingRef.current;
      const justPressed = isHolding && !prevHoldingRef.current;
      const justReleased = !isHolding && prevHoldingRef.current;
      prevHoldingRef.current = isHolding;

      // Làm mượt chuyển tiếp lực nâng / rơi (LIFT_RAMP_UP / LIFT_RAMP_DOWN) để chim không giật cục
      if (isHolding) {
        s.liftBlend = Math.min(1, s.liftBlend + BIRD_CONFIG.LIFT_RAMP_UP * dt);
      } else {
        s.liftBlend = Math.max(0, s.liftBlend - BIRD_CONFIG.LIFT_RAMP_DOWN * dt);
      }
      const netAccel =
        BIRD_CONFIG.GRAVITY -
        (BIRD_CONFIG.GRAVITY + BIRD_CONFIG.FLAP_THRUST) * s.liftBlend;
      s.vy = Math.max(
        BIRD_CONFIG.MAX_RISE_SPEED,
        Math.min(BIRD_CONFIG.MAX_FALL_SPEED, s.vy + netAccel * dt)
      );

      if (isHolding) {
        s.wingTimer += dt;
        if (s.wingTimer >= 0.085) {
          s.wingTimer = 0;
          s.wingFrame = (s.wingFrame + 1) % 3;
        }
        sfx.playFlap();

        if (justPressed && !reducedMotionRef.current) {
          s.scaleX = 0.86;
          s.scaleY = 1.18;
        }
        s.angleDeg += (-22 - s.angleDeg) * Math.min(1, 10 * dt);
      } else {
        s.wingFrame = 3; // Cánh cụp

        if (justReleased && !reducedMotionRef.current) {
          s.scaleX = 1.14;
          s.scaleY = 0.88;
        }
        const targetPitch = Math.max(-16, Math.min(48, (s.vy / BIRD_CONFIG.MAX_FALL_SPEED) * 48));
        s.angleDeg += (targetPitch - s.angleDeg) * Math.min(1, 8 * dt);
      }

      // Easing squash & stretch về (1, 1)
      s.scaleX += (1 - s.scaleX) * Math.min(1, 12 * dt);
      s.scaleY += (1 - s.scaleY) * Math.min(1, 12 * dt);

      s.birdY += s.vy * dt;

      // Chạm trần: bật nhẹ xuống
      const topLimit = BIRD_SPRITE_H * 0.5 + 2;
      if (s.birdY < topLimit) {
        s.birdY = topLimit;
        s.vy = Math.max(24, Math.abs(s.vy) * 0.35);
      }

      // Chạm đất: không mất máu, nảy giảm dần biên độ rồi lướt êm trên mặt đất
      const floorY = groundY - BIRD_SPRITE_H * 0.48;
      if (s.birdY >= floorY) {
        s.birdY = floorY;
        const impactSpeed = Math.max(0, s.vy);
        if (!isHolding && impactSpeed >= 36) {
          s.vy = -impactSpeed * BIRD_CONFIG.BOUNCE_RESTITUTION;
          if (!reducedMotionRef.current) {
            s.scaleX = 1.24;
            s.scaleY = 0.78;
          }
          sfx.playGroundBounce();
          for (let i = 0; i < 6; i++) {
            spawnParticle(
              s.birdX + (Math.random() - 0.5) * 8,
              groundY - 2,
              (Math.random() - 0.5) * 65 - 20,
              -25 - Math.random() * 45,
              themeRef.current === 'pixel' ? '#34D3A0' : '#38BDF8',
              2
            );
          }
        } else if (!isHolding) {
          s.vy = 0;
          s.angleDeg += (0 - s.angleDeg) * Math.min(1, 16 * dt);
        }
      }

      // Cuộn cột & kiểm tra vượt cột / va chạm
      const speed = getScrollSpeed(s.score);
      s.scrollDistance += speed * dt;

      for (let i = s.pillars.length - 1; i >= 0; i--) {
        const p = s.pillars[i];
        p.x -= speed * dt;

        // Mép phải cột nằm hẳn sau chim -> cộng điểm & phát onPillarPassed
        if (!p.passed && p.x + p.width < s.birdX - BIRD_SPRITE_W * 0.3) {
          p.passed = true;
          s.score += 1;
          s.flashTimer = 0.14;
          s.plusOneTimer = 0.65;
          s.plusOneX = s.birdX + 10;
          s.plusOneY = s.birdY - 12;
          setScore(s.score);
          sfx.playScore(s.score);
          onPillarPassedRef.current?.(s.score);
        }

        // Va chạm cột
        if (
          s.invincibleTimer <= 0 &&
          checkBirdPillarCollision(
            s.birdX + s.knockbackX,
            s.birdY,
            BIRD_SPRITE_W,
            BIRD_SPRITE_H,
            p,
            groundY
          )
        ) {
          triggerHit();
          if (phaseRef.current !== 'PLAYING') return;
        }

        // Xóa cột đã trôi khỏi mép trái
        if (p.x + p.width < -16) {
          s.pillars.splice(i, 1);
        }
      }

      // Sinh cột mới khi cột cuối cùng đủ khoảng cách
      const spacing = getEffectiveSpacing(speed);
      const lastPillar = s.pillars[s.pillars.length - 1];
      const spawnThresholdX = BIRD_CONFIG.LOGICAL_WIDTH - spacing + 24;
      if (!lastPillar || lastPillar.x <= spawnThresholdX) {
        const nextX = lastPillar
          ? Math.max(BIRD_CONFIG.LOGICAL_WIDTH + 12, lastPillar.x + spacing)
          : BIRD_CONFIG.LOGICAL_WIDTH + 24;
        const created = createPillar(
          s.nextPillarId++,
          nextX,
          s.lastPillarHeight,
          s.score
        );
        created.prevX = created.x;
        s.lastPillarHeight = created.height;
        s.pillars.push(created);
      }
    };

    const snapshotPrevState = () => {
      const s = simRef.current;
      s.prevScrollDistance = s.scrollDistance;
      s.prevBirdX = s.birdX + s.knockbackX;
      s.prevBirdY = s.birdY;
      s.prevAngleDeg = s.angleDeg;
      s.prevScaleX = s.scaleX;
      s.prevScaleY = s.scaleY;
      for (let i = 0; i < s.pillars.length; i++) {
        s.pillars[i].prevX = s.pillars[i].x;
      }
    };

    const render = (alpha: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.imageSmoothingEnabled = false;
      const s = simRef.current;
      const currentTheme = themeRef.current;
      const t = phaseRef.current === 'PAUSED' ? 1 : alpha;

      const interpScroll =
        s.prevScrollDistance + (s.scrollDistance - s.prevScrollDistance) * t;
      const currBirdX = s.birdX + s.knockbackX;
      const interpBirdX = s.prevBirdX + (currBirdX - s.prevBirdX) * t;
      const interpBirdY = s.prevBirdY + (s.birdY - s.prevBirdY) * t;
      const interpAngle = s.prevAngleDeg + (s.angleDeg - s.prevAngleDeg) * t;
      const interpScaleX = s.prevScaleX + (s.scaleX - s.prevScaleX) * t;
      const interpScaleY = s.prevScaleY + (s.scaleY - s.prevScaleY) * t;

      drawSceneBackground(
        ctx,
        currentTheme,
        interpScroll,
        s.elapsedSec,
        reducedMotionRef.current
      );

      // Vẽ cột (nội suy vị trí theo alpha để mượt ở mọi tần số quét)
      for (let i = 0; i < s.pillars.length; i++) {
        const p = s.pillars[i];
        const px = p.prevX !== undefined ? p.prevX + (p.x - p.prevX) * t : p.x;
        drawPillar(ctx, p, currentTheme, px);
      }

      // Vẽ mặt đất cuộn
      drawGround(ctx, currentTheme, interpScroll);

      // Vẽ hạt bụi / va chạm từ pool
      drawPoolParticles(ctx, poolRef.current);

      // Nhấp nháy khi đang bất tử
      const blinkHidden =
        s.invincibleTimer > 0 && Math.floor(s.invincibleTimer * 16) % 2 === 0;

      drawBird(
        ctx,
        interpBirdX,
        interpBirdY,
        s.wingFrame,
        interpAngle,
        interpScaleX,
        interpScaleY,
        currentTheme,
        blinkHidden
      );

      // Hiệu ứng "+1" nảy lên cạnh chim khi vượt cột
      if (s.plusOneTimer > 0) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, s.plusOneTimer * 2);
        ctx.font = 'bold 9px monospace';
        ctx.fillStyle = currentTheme === 'pixel' ? '#070A15' : '#0B1126';
        ctx.fillText('+1', Math.round(s.plusOneX) + 1, Math.round(s.plusOneY) + 1);
        ctx.fillStyle = currentTheme === 'pixel' ? '#E8C27A' : '#34D399';
        ctx.fillText('+1', Math.round(s.plusOneX), Math.round(s.plusOneY));
        ctx.restore();
      }

      // Flash nhẹ khi ghi điểm
      if (s.flashTimer > 0 && !reducedMotionRef.current) {
        ctx.fillStyle =
          currentTheme === 'pixel'
            ? 'rgba(232, 194, 122, 0.14)'
            : 'rgba(52, 211, 153, 0.14)';
        ctx.fillRect(0, 0, BIRD_CONFIG.LOGICAL_WIDTH, BIRD_CONFIG.LOGICAL_HEIGHT);
      }
    };

    const tick = (now: number) => {
      const frameDt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      accumulator = Math.min(accumulator + frameDt, FIXED_DT * 4);

      fpsCounter += 1;
      fpsTimer += frameDt;
      if (fpsTimer >= 0.5) {
        currentFps = Math.round(fpsCounter / fpsTimer);
        fpsCounter = 0;
        fpsTimer = 0;
      }

      while (accumulator >= FIXED_DT) {
        snapshotPrevState();
        stepPhysics(FIXED_DT);
        accumulator -= FIXED_DT;
      }

      render(accumulator / FIXED_DT);

      if (debugModeRef.current) {
        debugSyncTimer += frameDt;
        if (debugSyncTimer >= 0.2) {
          debugSyncTimer = 0;
          const s = simRef.current;
          setDebugStats({
            fps: currentFps,
            vy: Math.round(s.vy),
            scrollSpeed: Math.round(getScrollSpeed(s.score)),
            holdingSpace: holdingRef.current,
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
    };
  }, [canvasRef, spawnParticle, updatePhase]);

  return {
    phase,
    score,
    lives,
    countdownLabel,
    isShaking,
    debugStats,
    startGame,
    togglePause,
    setFlappingInput,
    setHoldingInput: setFlappingInput,
  };
}
