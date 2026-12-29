/**
 * Flies coins between two elements on screen. The layer is an empty,
 * absolutely positioned div over the stage; coins are plain spans animated
 * with the Web Animations API and removed when they land.
 */

const FLIGHT_MS = 850;
const STAGGER_MS = 45;
const SAMPLES = 16;
const COIN = 18;

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** More money, more coins: up to 16 for a whole deposit, at least 4. */
export function coinsFor(amount: bigint, deposit: bigint): number {
  if (amount <= 0n || deposit <= 0n) return 0;
  const share = Math.min(1, Number((amount * 1000n) / deposit) / 1000);
  return Math.max(4, Math.round(16 * share));
}

interface Point {
  x: number;
  y: number;
}

function pointIn(rect: DOMRect, box: DOMRect): Point {
  return {
    x: rect.left - box.left + rect.width * (0.2 + 0.6 * Math.random()),
    y: rect.top - box.top + rect.height * (0.3 + 0.4 * Math.random()),
  };
}

/** Bend the path upwards, or to the right when the flight is vertical. */
function bend(p0: Point, p2: Point): Point {
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0.01 || (Math.abs(ny) <= 0.01 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  const lift = Math.min(170, len * 0.32) * (0.75 + 0.5 * Math.random());
  return { x: (p0.x + p2.x) / 2 + nx * lift, y: (p0.y + p2.y) / 2 + ny * lift };
}

export class CoinLayer {
  private timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(private root: HTMLElement) {}

  clear() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
    this.root.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    this.root.replaceChildren();
  }

  /** Resolves once the last coin lands. `onFirstLand` fires as the first one does. */
  fly(from: Element, to: Element, count: number, onFirstLand?: () => void): Promise<void> {
    if (count <= 0 || prefersReducedMotion()) {
      onFirstLand?.();
      return Promise.resolve();
    }
    const box = this.root.getBoundingClientRect();
    const src = from.getBoundingClientRect();
    const dst = to.getBoundingClientRect();
    const landed: Promise<void>[] = [];

    for (let i = 0; i < count; i++) {
      const p0 = pointIn(src, box);
      const p2 = pointIn(dst, box);
      const p1 = bend(p0, p2);
      const frames: Keyframe[] = [];
      for (let k = 0; k <= SAMPLES; k++) {
        const t = k / SAMPLES;
        const u = 1 - t;
        const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x - COIN / 2;
        const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y - COIN / 2;
        const scale = 0.7 + 0.45 * Math.sin(Math.PI * t);
        const opacity = t < 0.1 ? t / 0.1 : t > 0.9 ? (1 - t) / 0.1 : 1;
        frames.push({ offset: t, opacity, transform: `translate(${x}px, ${y}px) scale(${scale})` });
      }
      const coin = document.createElement("span");
      coin.className = "coin";
      coin.textContent = "$";
      this.root.append(coin);
      const anim = coin.animate(frames, {
        duration: i === 0 ? FLIGHT_MS : FLIGHT_MS + Math.random() * 220,
        delay: i * STAGGER_MS,
        easing: "cubic-bezier(.45,.05,.3,1)",
        fill: "backwards",
      });
      landed.push(
        anim.finished.then(
          () => coin.remove(),
          () => coin.remove()
        )
      );
    }
    if (onFirstLand) {
      const t = setTimeout(() => {
        this.timers.delete(t);
        onFirstLand();
      }, FLIGHT_MS);
      this.timers.add(t);
    }
    return Promise.all(landed).then(() => undefined);
  }

  /** A short glow on the element that just received money. */
  pulse(el: Element | null, rgb = "244, 183, 64") {
    if (!el || prefersReducedMotion()) return;
    el.animate(
      [
        { boxShadow: `0 0 0 0 rgba(${rgb}, 0)` },
        { boxShadow: `0 0 0 6px rgba(${rgb}, 0.28)` },
        { boxShadow: `0 0 0 0 rgba(${rgb}, 0)` },
      ],
      { duration: 650, easing: "ease-out" }
    );
  }
}
