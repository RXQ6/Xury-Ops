import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { spawnXuryQuipAt } from './xury-quips';
import './xury-bot.css';

/**
 * Custom Xury mascot buddy: sculpted warm-golden rounded triangle with round glasses,
 * relaxed smiling eyes that open brightly when engaged, subtle cursor gaze tracking,
 * squash-and-stretch idle bounce, and a wiggling dark bowtie.
 */
export function XuryBot({
  size = 28,
  animated = false,
  mood = 'idle',
  gaze,
  justDropped = false,
  interactive = false,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  mood?: 'idle' | 'happy' | 'drag';
  gaze?: { x: number; y: number };
  justDropped?: boolean;
  interactive?: boolean;
  className?: string;
}) {
  const uid = useId();
  const [poked, setPoked] = useState(false);
  const pokeTimer = useRef<number | null>(null);
  const pokeFrame = useRef<number | null>(null);
  const gx = Math.max(-2.4, Math.min(2.4, gaze?.x ?? 0));
  const gy = Math.max(-1.8, Math.min(1.8, gaze?.y ?? 0));
  const effectiveMood = poked && mood === 'idle' ? 'happy' : mood;
  const eyesOpen = effectiveMood === 'happy' || effectiveMood === 'drag';

  useEffect(() => {
    return () => {
      if (pokeFrame.current !== null) cancelAnimationFrame(pokeFrame.current);
      if (pokeTimer.current !== null) window.clearTimeout(pokeTimer.current);
    };
  }, []);

  function handleClick(event: MouseEvent<SVGSVGElement>) {
    if (!interactive) return;
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    spawnXuryQuipAt(rect.left + rect.width / 2, rect.top + rect.height / 2, size < 34 ? 0.85 : 1);
    setPoked(false);
    if (pokeFrame.current !== null) cancelAnimationFrame(pokeFrame.current);
    pokeFrame.current = requestAnimationFrame(() => {
      pokeFrame.current = null;
      setPoked(true);
      if (pokeTimer.current !== null) window.clearTimeout(pokeTimer.current);
      pokeTimer.current = window.setTimeout(() => setPoked(false), 460);
    });
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      onClick={interactive ? handleClick : undefined}
      className={[
        'xury-bot',
        animated ? 'animated' : '',
        interactive ? 'interactive' : '',
        effectiveMood !== 'idle' ? `mood-${effectiveMood}` : '',
        justDropped || poked ? 'just-dropped' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <defs>
        <radialGradient id={`body-${uid}`} cx="38%" cy="30%" r="72%" fx="36%" fy="26%">
          <stop offset="0%" stopColor="#FFE564" />
          <stop offset="48%" stopColor="#F6BD16" />
          <stop offset="86%" stopColor="#D8920A" />
          <stop offset="100%" stopColor="#B87606" />
        </radialGradient>
        <radialGradient id={`shine-${uid}`} cx="35%" cy="22%" r="48%">
          <stop offset="0%" stopColor="#FFF8C4" stopOpacity="0.68" />
          <stop offset="100%" stopColor="#FFE156" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`bow-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#464A58" />
          <stop offset="55%" stopColor="#1B1D24" />
          <stop offset="100%" stopColor="#090A0D" />
        </linearGradient>
      </defs>

      {interactive && <rect width="64" height="64" fill="transparent" />}

      {/* Rounded sculpted triangle body */}
      <path
        d="M25.2 10.6C28.2 5.4 35.8 5.4 38.8 10.6L55.2 39.2C58.3 44.6 54.4 51.3 48.2 51.3H15.8C9.6 51.3 5.7 44.6 8.8 39.2L25.2 10.6Z"
        fill={`url(#body-${uid})`}
      />
      <path
        d="M25.2 10.6C28.2 5.4 35.8 5.4 38.8 10.6L55.2 39.2C58.3 44.6 54.4 51.3 48.2 51.3H15.8C9.6 51.3 5.7 44.6 8.8 39.2L25.2 10.6Z"
        fill={`url(#shine-${uid})`}
      />

      {/* Blush cheeks when happy / dragged */}
      {eyesOpen && (
        <g opacity="0.55">
          <ellipse cx="19.5" cy="36.5" rx="3.4" ry="2" fill="#F97316" />
          <ellipse cx="44.5" cy="36.5" rx="3.4" ry="2" fill="#F97316" />
        </g>
      )}

      {/* Glasses + eyes follow cursor gaze subtly */}
      <g className="xury-face" style={{ transform: `translate(${gx.toFixed(2)}px, ${gy.toFixed(2)}px)` }}>
        <ellipse cx="25.5" cy="27.5" rx="7.2" ry="9.2" stroke="#181920" strokeWidth="2.4" fill="rgba(255,255,255,0.12)" />
        <ellipse cx="40.5" cy="27.5" rx="6.6" ry="9.0" stroke="#181920" strokeWidth="2.4" fill="rgba(255,255,255,0.12)" />
        <path d="M32.6 26.8C33.1 26.1 33.9 26.1 34.4 26.8" stroke="#181920" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="47.2" y1="26.5" x2="50.4" y2="25.8" stroke="#181920" strokeWidth="2.1" strokeLinecap="round" />

        {eyesOpen ? (
          <g>
            <circle cx={25.5 + gx * 0.45} cy={28 + gy * 0.45} r="2.7" fill="#181920" />
            <circle cx={26.4 + gx * 0.45} cy={27 + gy * 0.45} r="0.95" fill="#FFFFFF" />
            <circle cx={40.4 + gx * 0.45} cy={28 + gy * 0.45} r="2.6" fill="#181920" />
            <circle cx={41.3 + gx * 0.45} cy={27 + gy * 0.45} r="0.92" fill="#FFFFFF" />
          </g>
        ) : (
          <g className="xury-eyes">
            <path d="M22.2 27.6C23.5 29.2 27.4 29.2 28.7 27.6" stroke="#181920" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M37.4 27.6C38.6 29.2 42.3 29.2 43.5 27.6" stroke="#181920" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        )}
      </g>

      {/* Cute little happy smile when dragging or hovered */}
      {eyesOpen && (
        <path
          d="M28.6 39.2C30.4 41.2 33.6 41.2 35.4 39.2"
          stroke="#181920"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}

      {/* Sleek 3D black bowtie with secondary wiggle */}
      <g className="xury-bowtie">
        <path
          d="M32 51.5L19.5 46.2C18.2 45.7 17 46.7 17.2 48.1L17.9 53.9C18.1 55.2 19.4 56 20.6 55.4L32 51.5Z"
          fill={`url(#bow-${uid})`}
        />
        <path
          d="M32 51.5L44.5 46.2C45.8 45.7 47 46.7 46.8 48.1L46.1 53.9C45.9 55.2 44.6 56 43.4 55.4L32 51.5Z"
          fill={`url(#bow-${uid})`}
        />
        <rect x="29.4" y="48.5" width="5.2" height="5.8" rx="2.2" fill="#23252E" stroke="#0B0C10" strokeWidth="0.9" />
      </g>
    </svg>
  );
}
