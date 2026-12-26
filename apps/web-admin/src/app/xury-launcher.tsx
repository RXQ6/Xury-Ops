import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { XuryBot } from '../design/xury-bot';

const POS_KEY = 'xury-launcher-pos';
const PAD = 14;
const LAUNCHER_W = 68;
const LAUNCHER_H = 74;

type Point = { x: number; y: number };

function defaultPos(): Point {
  if (typeof window === 'undefined') return { x: 1300, y: 780 };
  return {
    x: Math.max(PAD, window.innerWidth - LAUNCHER_W - 20),
    y: Math.max(PAD, window.innerHeight - LAUNCHER_H - 20),
  };
}

function clampPos(p: Point): Point {
  if (typeof window === 'undefined') return p;
  return {
    x: Math.max(PAD, Math.min(window.innerWidth - LAUNCHER_W - PAD, p.x)),
    y: Math.max(PAD, Math.min(window.innerHeight - LAUNCHER_H - PAD, p.y)),
  };
}

function loadPos(): Point {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return defaultPos();
    const parsed = JSON.parse(raw) as Partial<Point>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return clampPos({ x: parsed.x, y: parsed.y });
  } catch {
    /* ignore storage issues */
  }
  return defaultPos();
}

export function XuryLauncher({ onOpen }: { onOpen: () => void }) {
  const [pos, setPos] = useState<Point>(loadPos);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [tilt, setTilt] = useState(0);
  const [justDropped, setJustDropped] = useState(false);
  const [gaze, setGaze] = useState<Point>({ x: 0, y: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number; lastX: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const dropTimer = useRef<number | null>(null);
  const clickTimer = useRef<number | null>(null);

  // Keep launcher safely inside the viewport when the window resizes
  useEffect(() => {
    const onResize = () => setPos((prev) => clampPos(prev));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Subtle global cursor gaze tracking so Xury feels alive and watches the pointer
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    let raf = 0;
    const onMove = (event: PointerEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const rect = btnRef.current?.getBoundingClientRect();
        if (!rect) return;
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dx = event.clientX - cx;
        const dy = event.clientY - cy;
        const dist = Math.hypot(dx, dy) || 1;
        const strength = Math.min(1, dist / 220);
        setGaze({ x: (dx / dist) * 2.2 * strength, y: (dy / dist) * 1.4 * strength });
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (dropTimer.current) window.clearTimeout(dropTimer.current);
      if (clickTimer.current) window.clearTimeout(clickTimer.current);
    };
  }, []);

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: pos.x,
      origY: pos.y,
      lastX: event.clientX,
      moved: false,
    };
    setDragging(true);
    setTilt(0);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragState.current;
    if (!state) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 6) return;
    state.moved = true;
    const vx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    setTilt(Math.max(-14, Math.min(14, vx * 1.4)));
    setPos(clampPos({ x: state.origX + dx, y: state.origY + dy }));
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragState.current;
    if (!state) return;
    dragState.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    setTilt(0);
    if (!state.moved) return;
    suppressClick.current = true;
    const finalPos = clampPos({
      x: state.origX + (event.clientX - state.startX),
      y: state.origY + (event.clientY - state.startY),
    });
    setPos(finalPos);
    try {
      localStorage.setItem(POS_KEY, JSON.stringify(finalPos));
    } catch {
      /* ignore */
    }
    setJustDropped(true);
    if (dropTimer.current) window.clearTimeout(dropTimer.current);
    dropTimer.current = window.setTimeout(() => setJustDropped(false), 420);
  }

  function resetPosition() {
    if (clickTimer.current) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    const home = defaultPos();
    setPos(home);
    setJustDropped(true);
    if (dropTimer.current) window.clearTimeout(dropTimer.current);
    dropTimer.current = window.setTimeout(() => setJustDropped(false), 420);
    try {
      localStorage.removeItem(POS_KEY);
    } catch {
      /* ignore */
    }
  }

  return (
    <button
      ref={btnRef}
      type="button"
      className="xury-launcher"
      data-dragging={dragging}
      aria-label="唤醒 Xury 经营助手（可拖动调整位置）"
      title="点击打开 Xury · 可任意拖动 · 双击回到右下角"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        transform: dragging ? `rotate(${tilt.toFixed(1)}deg) scale(1.06)` : undefined,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        dragState.current = null;
        setDragging(false);
        setTilt(0);
      }}
      onClick={(event) => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        // Keyboard activation (detail === 0) opens immediately; mouse clicks wait briefly so double-click can reset position.
        if (event.detail === 0) {
          onOpen();
          return;
        }
        if (clickTimer.current) window.clearTimeout(clickTimer.current);
        clickTimer.current = window.setTimeout(() => {
          clickTimer.current = null;
          onOpen();
        }, 210);
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onDoubleClick={(event) => {
        event.stopPropagation();
        resetPosition();
      }}
    >
      <span className="xury-launcher-mascot">
        <XuryBot
          size={50}
          animated={!dragging}
          mood={dragging ? 'drag' : hovered ? 'happy' : 'idle'}
          gaze={gaze}
          justDropped={justDropped}
        />
      </span>
      <span className="xury-launcher-pill">
        xury
        <ChevronRight size={12} aria-hidden />
      </span>
    </button>
  );
}
