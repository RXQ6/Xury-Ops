import { useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { readLocalStorage, writeLocalStorage } from '../lib/storage';

const QUIPS_PREF_KEY = 'xury-quips-enabled';

export function isXuryQuipsEnabled(): boolean {
  return readLocalStorage(QUIPS_PREF_KEY) !== 'off';
}

export function setXuryQuipsEnabled(enabled: boolean): void {
  writeLocalStorage(QUIPS_PREF_KEY, enabled ? 'on' : 'off');
  if (!enabled) {
    quipsSnapshot = [];
    emitChange();
  }
}

export const XURY_QUIPS = [
  '你要带我去哪~',
  '哎呀~',
  '嘻嘻~',
  '厉害~',
  '把我放下~',
  '牛逼呗~',
  '六六六~',
  '八嘎~',
  '我的脑袋可不是面团捏的~',
  '哎哟喂~',
  '西巴~',
  '他哥的~',
  '冰冰冰~',
  '打响指~',
  'night night~',
] as const;

const QUIP_TONES = ['gold', 'indigo', 'rose', 'sky'] as const;

export type FloatingQuip = {
  id: number;
  text: string;
  tone: (typeof QUIP_TONES)[number];
  cx: number;
  cy: number;
  dx0: number;
  dy0: number;
  dx1: number;
  dy1: number;
  tilt: number;
};

let quipsSnapshot: FloatingQuip[] = [];
let quipSeq = 0;
let lastQuipIdx = -1;
let lastAngle: number | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return quipsSnapshot;
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

export function spawnXuryQuipAt(cx: number, cy: number, radiusScale = 1) {
  if (typeof window === 'undefined' || !isXuryQuipsEnabled()) return;

  let idx = Math.floor(Math.random() * XURY_QUIPS.length);
  if (idx === lastQuipIdx && XURY_QUIPS.length > 1) {
    idx = (idx + 1 + Math.floor(Math.random() * (XURY_QUIPS.length - 1))) % XURY_QUIPS.length;
  }
  lastQuipIdx = idx;
  const text = XURY_QUIPS[idx];

  const halfW = Math.max(42, Math.min(108, Math.round(text.length * 6.8 + 18)));
  const halfH = 16;
  const pad = Math.round(14 * radiusScale);
  const rx0 = halfW + pad;
  const ry0 = halfH + pad + 2;
  const rx1 = rx0 + Math.round((28 + Math.random() * 14) * radiusScale);
  const ry1 = ry0 + Math.round((26 + Math.random() * 14) * radiusScale);

  const marginX = halfW + 10;
  const marginY = halfH + 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let chosen = Math.random() * Math.PI * 2;
  for (let attempt = 0; attempt < 28; attempt++) {
    const candidate = Math.random() * Math.PI * 2;
    const c = Math.cos(candidate);
    const s = Math.sin(candidate);
    const startX = cx + c * rx0;
    const startY = cy + s * ry0;
    const endX = cx + c * rx1;
    const endY = cy + s * ry1 - 6;
    const inBounds =
      startX >= marginX &&
      startX <= vw - marginX &&
      startY >= marginY &&
      startY <= vh - marginY &&
      endX >= marginX &&
      endX <= vw - marginX &&
      endY >= marginY &&
      endY <= vh - marginY;
    const wellSpaced = lastAngle === null || angleDiff(candidate, lastAngle) > 0.68;
    if (inBounds && (wellSpaced || attempt > 14)) {
      chosen = candidate;
      break;
    }
    if (inBounds) chosen = candidate;
  }
  lastAngle = chosen;

  const cos = Math.cos(chosen);
  const sin = Math.sin(chosen);
  let dx0 = cos * rx0;
  let dy0 = sin * ry0;
  let dx1 = cos * rx1;
  let dy1 = sin * ry1 - 6;

  if (cx + dx1 < marginX) dx1 = marginX - cx;
  if (cx + dx1 > vw - marginX) dx1 = vw - marginX - cx;
  if (cy + dy1 < marginY) dy1 = marginY - cy;
  if (cy + dy1 > vh - marginY) dy1 = vh - marginY - cy;

  if (cx + dx0 < marginX) dx0 = marginX - cx;
  if (cx + dx0 > vw - marginX) dx0 = vw - marginX - cx;
  if (cy + dy0 < marginY) dy0 = marginY - cy;
  if (cy + dy0 > vh - marginY) dy0 = vh - marginY - cy;

  // Guarantee the bubble never sits directly over Xury's face after edge clamping
  if (Math.abs(dx0) < rx0 * 0.72 && Math.abs(dy0) < ry0 * 0.78) {
    dy0 = cy + ry0 <= vh - marginY ? ry0 : -ry0;
    if (Math.abs(dy1) < Math.abs(dy0)) dy1 = dy0 * 1.35;
  }

  const id = ++quipSeq;
  const tone = QUIP_TONES[id % QUIP_TONES.length];
  const tilt = (Math.random() - 0.5) * 8;

  quipsSnapshot = [
    ...quipsSnapshot.slice(-6),
    { id, text, tone, cx, cy, dx0, dy0, dx1, dy1, tilt },
  ];
  emitChange();

  window.setTimeout(() => {
    quipsSnapshot = quipsSnapshot.filter((item) => item.id !== id);
    emitChange();
  }, 1700);
}

export function XuryQuipsHost() {
  const quips = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (!quips.length || typeof document === 'undefined') return null;

  return createPortal(
    <div className="xury-quips-layer" aria-hidden="true">
      {quips.map((q) => (
        <span
          key={q.id}
          className="xury-quip-bubble"
          data-tone={q.tone}
          style={
            {
              left: `${q.cx.toFixed(1)}px`,
              top: `${q.cy.toFixed(1)}px`,
              '--qx0': `${q.dx0.toFixed(1)}px`,
              '--qy0': `${q.dy0.toFixed(1)}px`,
              '--qx1': `${q.dx1.toFixed(1)}px`,
              '--qy1': `${q.dy1.toFixed(1)}px`,
              '--qtilt': `${q.tilt.toFixed(1)}deg`,
            } as CSSProperties
          }
        >
          {q.text}
        </span>
      ))}
    </div>,
    document.body,
  );
}
