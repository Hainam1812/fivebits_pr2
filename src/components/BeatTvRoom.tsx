import React, { useEffect, useState } from 'react';
import { BEAT_UI_KEYS } from '../lib/beatAssets';
import { useAsset } from './SafeImg';

interface CssTvRoomBackdropProps {
  endingState: 'none' | 'win' | 'lose';
}

/**
 * Phòng TV dự phòng dựng 100% bằng CSS theo biến theme khi thiếu/hỏng GIF phòng TV.
 */
const CssTvRoomBackdrop: React.FC<CssTvRoomBackdropProps> = ({ endingState }) => {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 w-[1280px] h-[720px] overflow-hidden"
      style={{
        background:
          'linear-gradient(180deg, var(--bg-canvas) 0%, var(--bg-surface) 62%, #090612 100%)',
      }}
    >
      {/* Tường & ánh đèn phòng */}
      <div
        className="absolute inset-x-0 bottom-0 h-[210px]"
        style={{
          background: 'linear-gradient(180deg, #16102b 0%, #0b0718 100%)',
          borderTop: '4px solid var(--border-subtle)',
        }}
      />

      {/* Vỏ TV retro đặt khớp khung #tv (left: 284, top: 140, width: 356, height: 270) */}
      <div
        className="absolute"
        style={{
          left: '248px',
          top: '112px',
          width: '496px',
          height: '332px',
          borderRadius: '28px',
          backgroundColor: 'var(--bg-surface-alt)',
          border: '6px solid var(--border-ink)',
          boxShadow: '10px 14px 0 rgba(5,3,12,0.75)',
        }}
      >
        {/* Núm xoay bên phải TV */}
        <div
          className="absolute right-[24px] top-[52px] w-[42px] h-[42px] rounded-full"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '4px solid var(--border-ink)',
          }}
        />
        <div
          className="absolute right-[24px] top-[112px] w-[42px] h-[42px] rounded-full"
          style={{
            backgroundColor: 'var(--bg-surface)',
            border: '4px solid var(--border-ink)',
          }}
        />
        {/* Khe loa */}
        <div className="absolute right-[22px] bottom-[34px] w-[46px] flex flex-col gap-[6px]">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="h-[4px] w-full"
              style={{ backgroundColor: 'var(--border-ink)' }}
            />
          ))}
        </div>
      </div>

      {/* Bàn đặt TV */}
      <div
        className="absolute"
        style={{
          left: '216px',
          top: '444px',
          width: '560px',
          height: '38px',
          backgroundColor: '#251a48',
          border: '4px solid var(--border-ink)',
        }}
      />

      {/* Đèn trạng thái khi kết thúc trận nếu GIF ending thiếu */}
      {endingState !== 'none' && (
        <div
          className="absolute flex flex-col items-center justify-center gap-2 text-center"
          style={{
            left: '284px',
            top: '140px',
            width: '356px',
            height: '270px',
            borderRadius: '24px',
            backgroundColor: endingState === 'win' ? '#131d3a' : '#140c1c',
            border: '3px solid var(--accent-primary)',
          }}
        >
          <span
            className="font-numeric text-xl font-bold"
            style={{
              color:
                endingState === 'win'
                  ? 'var(--accent-primary)'
                  : 'var(--accent-danger)',
            }}
          >
            {endingState === 'win' ? 'CHAMPION!' : 'NO SIGNAL'}
          </span>
          <span className="font-body text-xs text-white/75">
            {endingState === 'win' ? 'CHIẾN THẮNG RỰC RỠ' : 'TÍN HIỆU MẤT KẾT NỐI'}
          </span>
        </div>
      )}
    </div>
  );
};

interface BeatTvRoomProps {
  zoomed: boolean;
  reducedMotion: boolean;
  endingState: 'none' | 'win' | 'lose';
  endingActive: boolean;
  staticCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  osdCh: string;
  osdName: string;
  mountTvScene: boolean;
  children?: React.ReactNode;
}

/**
 * Khung phòng TV (#cam + #room + #tv + #ending) dùng chung useAsset để tự fallback CSS TV khi hỏng/thiếu GIF.
 */
export const BeatTvRoom: React.FC<BeatTvRoomProps> = ({
  zoomed,
  reducedMotion,
  endingState,
  endingActive,
  staticCanvasRef,
  osdCh,
  osdName,
  mountTvScene,
  children,
}) => {
  const roomAsset = useAsset(BEAT_UI_KEYS.room);
  const endingKey =
    endingState === 'win'
      ? BEAT_UI_KEYS.endWin
      : endingState === 'lose'
        ? BEAT_UI_KEYS.endLose
        : null;
  const endingAsset = useAsset(endingActive ? endingKey : null);

  const [roomDomErr, setRoomDomErr] = useState(false);
  const [endingDomErr, setEndingDomErr] = useState(false);

  useEffect(() => {
    setRoomDomErr(false);
  }, [roomAsset.src]);

  useEffect(() => {
    setEndingDomErr(false);
  }, [endingAsset.src, endingState]);

  const showRoomImg = roomAsset.tier === 'original' && Boolean(roomAsset.src) && !roomDomErr;
  const showEndingImg =
    endingActive &&
    endingAsset.tier === 'original' &&
    Boolean(endingAsset.src) &&
    !endingDomErr;

  return (
    <>
      <div
        id="cam"
        className="absolute left-0 top-0 w-[1280px] h-[720px]"
        style={{
          transformOrigin: '0 0',
          transition: reducedMotion
            ? 'transform 50ms linear'
            : 'transform 1.3s cubic-bezier(.65,0,.35,1)',
          transform: zoomed ? 'translate(-1023px, -630px) scale(3.6)' : 'none',
        }}
      >
        {showRoomImg && roomAsset.src ? (
          <img
            src={roomAsset.src}
            alt="Phòng tivi"
            referrerPolicy="no-referrer"
            onError={() => setRoomDomErr(true)}
            className="absolute left-0 top-0 w-[1280px] h-[720px] object-cover pixelated"
          />
        ) : (
          <CssTvRoomBackdrop endingState="none" />
        )}

        {/* Khung màn hình TV */}
        <div
          id="tv"
          className="absolute overflow-hidden bg-[#000]"
          style={{
            left: '284px',
            top: '140px',
            width: '356px',
            height: '270px',
            borderRadius: '24px',
          }}
        >
          {mountTvScene && (
            <div
              id="tvScene"
              className="absolute w-[1280px] h-[720px] overflow-hidden bg-[#000]"
              style={{
                left: '-62px',
                top: 0,
                transform: 'scale(0.375)',
                transformOrigin: '0 0',
              }}
            >
              {children}
            </div>
          )}

          {/* Nhiễu sóng CRT (dùng ở màn hình chờ) */}
          <canvas
            ref={staticCanvasRef}
            width={120}
            height={90}
            className="absolute inset-0 w-full h-full pixelated pointer-events-none"
            style={{ opacity: 0 }}
          />

          {/* Scanlines tĩnh */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0 2px, transparent 2px 4px)',
            }}
          />

          {/* OSD kênh / màn */}
          <div
            className="absolute left-[22px] top-[16px] text-[9px] text-[#7aff8c]"
            style={{
              fontFamily: "'Press Start 2P', monospace",
              textShadow: '1px 1px 0 #0a1e0e',
            }}
          >
            {osdCh}
          </div>
          <div
            className="absolute left-[22px] bottom-[16px] px-[6px] py-[3px] text-[10px] font-bold tracking-[1px] text-white"
            style={{ background: 'rgba(0,0,0,0.55)' }}
          >
            {osdName}
          </div>
        </div>
      </div>

      {/* Màn hình kết thúc (TV cup / TV rè) phủ 1280x720 khi zoom out xong */}
      {endingActive && (
        <div
          className="absolute inset-0 w-[1280px] h-[720px] pointer-events-none transition-opacity duration-500"
          style={{ opacity: 1 }}
        >
          {showEndingImg && endingAsset.src ? (
            <img
              src={endingAsset.src}
              alt={endingState === 'win' ? 'TV chiến thắng' : 'TV nhiễu sau khi thua'}
              referrerPolicy="no-referrer"
              onError={() => setEndingDomErr(true)}
              className="w-[1280px] h-[720px] object-cover pixelated"
            />
          ) : (
            <CssTvRoomBackdrop endingState={endingState} />
          )}
        </div>
      )}
    </>
  );
};
