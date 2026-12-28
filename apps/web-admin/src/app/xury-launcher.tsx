import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { XuryBot } from '../design/xury-bot';
import { spawnXuryQuipAt } from '../design/xury-quips';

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

function loadPos(): Point | null {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Point>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return clampPos({ x: parsed.x, y: parsed.y });
  } catch {
    /* ignore storage issues */
  }
  return null;
}

export function XuryLauncher({ onOpen }: { onOpen: () => void }) {
  const [pos, setPos] = useState<Point | null>(loadPos);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [tilt, setTilt] = useState(0);
  const [justDropped, setJustDropped] = useState(false);
  const [gaze, setGaze] = useState<Point>({ x: 0, y: 0 });

  const btnRef = useRef<HTMLButtonElement>(null);
  const posRef = useRef<Point | null>(pos);
  posRef.current = pos;

  const dragState = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastX: number;
    lastSpawnX: number;
    lastSpawnY: number;
    moved: boolean;
    longPressed: boolean;
  } | null>(null);

  const suppressClick = useRef(false);
  const dropTimer = useRef<number | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const quipInterval = useRef<number | null>(null);
  const lastSpawnAt = useRef(0);

  const getCurrentAnchor = useCallback((anchor?: Point): Point => {
    if (anchor) return anchor;
    if (posRef.current) return posRef.current;
    const rect = btnRef.current?.getBoundingClientRect();
    if (rect) return { x: rect.left, y: rect.top };
    return defaultPos();
  }, []);

  const spawnQuip = useCallback((anchor?: Point) => {
    const p = getCurrentAnchor(anchor);
    lastSpawnAt.current = performance.now();
    spawnXuryQuipAt(p.x + LAUNCHER_W / 2, p.y + LAUNCHER_H / 2 - 4);
  }, [getCurrentAnchor]);

  const stopQuipLoop = useCallback(() => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (quipInterval.current) {
      window.clearInterval(quipInterval.current);
      quipInterval.current = null;
    }
  }, []);

  const startQuipLoop = useCallback((initialAnchor?: Point) => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    spawnQuip(initialAnchor);
    if (!quipInterval.current) {
      quipInterval.current = window.setInterval(() => {
        if (!dragState.current) return;
        spawnQuip();
      }, 760);
    }
  }, [spawnQuip]);

  useEffect(() => {
    const onResize = () => setPos((prev) => (prev ? clampPos(prev) : null));
    const onReset = () => {
      setPos(null);
      setJustDropped(true);
      if (dropTimer.current) window.clearTimeout(dropTimer.current);
      dropTimer.current = window.setTimeout(() => setJustDropped(false), 420);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('xury:reset-launcher', onReset);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('xury:reset-launcher', onReset);
    };
  }, []);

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
      stopQuipLoop();
    };
  }, [stopQuipLoop]);

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const origin = pos ?? getCurrentAnchor();
    dragState.current = {
      startX: event.clientX,
      startY: event.clientY,
      origX: origin.x,
      origY: origin.y,
      lastX: event.clientX,
      lastSpawnX: event.clientX,
      lastSpawnY: event.clientY,
      moved: false,
      longPressed: false,
    };
    setDragging(true);
    setTilt(0);

    stopQuipLoop();
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      if (!dragState.current) return;
      dragState.current.longPressed = true;
      startQuipLoop();
    }, 280);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragState.current;
    if (!state) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.moved && Math.hypot(dx, dy) < 6) return;

    const firstMove = !state.moved;
    state.moved = true;
    const vx = event.clientX - state.lastX;
    state.lastX = event.clientX;
    setTilt(Math.max(-14, Math.min(14, vx * 1.4)));
    const nextPos = clampPos({ x: state.origX + dx, y: state.origY + dy });
    setPos(nextPos);

    if (firstMove && !state.longPressed) {
      state.lastSpawnX = event.clientX;
      state.lastSpawnY = event.clientY;
      startQuipLoop(nextPos);
    } else if (
      Math.hypot(event.clientX - state.lastSpawnX, event.clientY - state.lastSpawnY) > 140 &&
      performance.now() - lastSpawnAt.current > 360
    ) {
      state.lastSpawnX = event.clientX;
      state.lastSpawnY = event.clientY;
      spawnQuip(nextPos);
    }
  }

  function onPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const state = dragState.current;
    stopQuipLoop();
    if (!state) return;
    dragState.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
    setTilt(0);
    if (!state.moved && !state.longPressed) return;
    suppressClick.current = true;
    if (state.moved) {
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
  }

  function resetPosition() {
    setPos(null);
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
      data-custom-pos={pos !== null}
      aria-label="唤醒 Xury 经营助手（可拖动调整位置）"
      title="点击打开 Xury · 长按或拖动触发互动 · 右键回到右下角"
      style={{
        ...(pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : {}),
        transform: dragging ? `rotate(${tilt.toFixed(1)}deg) scale(1.06)` : undefined,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        stopQuipLoop();
        dragState.current = null;
        setDragging(false);
        setTilt(0);
      }}
      onClick={(event) => {
        if (suppressClick.current) {
          suppressClick.current = false;
          return;
        }
        event.stopPropagation();
        onOpen();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        resetPosition();
      }}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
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
