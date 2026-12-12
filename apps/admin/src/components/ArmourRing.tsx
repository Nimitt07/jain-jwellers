import { useEffect, useRef } from "react";

type Vec = [number, number, number];
type Metal = "gold" | "silver" | "gem";
/** One flat face. `plate` is the direction its plate slides when the ring opens. */
type Face = { points: Vec[]; normal: Vec; center: Vec; metal: Metal; plate: Vec };

const PLATES = 18;
const RAMPS: Record<Metal, Vec[]> = {
  gold: [[38, 22, 6], [122, 76, 18], [205, 150, 52], [246, 214, 130], [255, 249, 224]],
  silver: [[18, 22, 27], [74, 84, 95], [150, 161, 173], [220, 227, 234], [255, 255, 255]],
  gem: [[70, 92, 112], [132, 162, 184], [196, 217, 230], [236, 246, 252], [255, 255, 255]]
};

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
};
const average = (points: Vec[]): Vec => [0, 1, 2].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length) as Vec;

/** Makes a face that points away from the middle of its solid. */
function face(points: Vec[], solidCenter: Vec, metal: Metal, plate: Vec): Face {
  const center = average(points);
  let normal = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
  if (dot(normal, sub(center, solidCenter)) < 0) normal = [-normal[0], -normal[1], -normal[2]];
  return { points, normal, center, metal, plate };
}

function buildRing(): Face[] {
  const faces: Face[] = [];
  // Cross-section of the band: distance from the finger, then width.
  const profile: Array<[number, number]> = [[0.86, -0.2], [0.94, -0.27], [1.05, -0.2], [1.1, 0], [1.05, 0.2], [0.94, 0.27], [0.86, 0.2]];
  const at = (angle: number, [radius, z]: [number, number]): Vec => [Math.cos(angle) * radius, Math.sin(angle) * radius, z];

  for (let index = 0; index < PLATES; index += 1) {
    const step = (Math.PI * 2) / PLATES;
    const start = index * step + step * 0.035;
    const end = (index + 1) * step - step * 0.035;
    const middle = (start + end) / 2;
    const solid = at(middle, [0.97, 0]);
    const plate: Vec = [Math.cos(middle), Math.sin(middle), (index % 2 ? 1 : -1) * 0.5];
    const metal: Metal = index % 3 === 1 ? "silver" : "gold";
    for (const [from, to] of [[start, middle], [middle, end]]) {
      profile.forEach((corner, side) => {
        const next = profile[(side + 1) % profile.length];
        faces.push(face([at(from, corner), at(to, corner), at(to, next), at(from, next)], solid, metal, plate));
      });
    }
    faces.push(face(profile.map((corner) => at(start, corner)), solid, metal, plate));
    faces.push(face(profile.map((corner) => at(end, corner)), solid, metal, plate));
  }

  // The stone: a flat top, a faceted crown and a point below.
  const up: Vec = [0, 0.8, 0];
  const circle = (radius: number, y: number, turn: number) => Array.from({ length: 8 }, (_, index): Vec => {
    const angle = ((index + turn) / 8) * Math.PI * 2;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  });
  const table = circle(0.25, 1.7, 0);
  const girdle = circle(0.43, 1.54, 0.5);
  const tip: Vec = [0, 1.14, 0];
  const stone: Vec = [0, 1.5, 0];
  faces.push(face(table, stone, "gem", up));
  for (let index = 0; index < 8; index += 1) {
    const next = (index + 1) % 8;
    faces.push(face([table[index], girdle[index], table[next]], stone, "gem", up));
    faces.push(face([table[next], girdle[index], girdle[next]], stone, "gem", up));
    faces.push(face([girdle[index], girdle[next], tip], stone, "gem", up));
  }

  // Four claws holding it.
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    const out: Vec = [Math.cos(angle), 0, Math.sin(angle)];
    const side: Vec = [-out[2] * 0.045, 0, out[0] * 0.045];
    const spot = (radius: number, y: number, flip: number): Vec => [out[0] * radius + side[0] * flip, y, out[2] * radius + side[2] * flip];
    const low = [spot(0.14, 1.04, 1), spot(0.14, 1.04, -1), spot(0.23, 1.04, -1), spot(0.23, 1.04, 1)];
    const high = [spot(0.38, 1.62, 1), spot(0.38, 1.62, -1), spot(0.47, 1.6, -1), spot(0.47, 1.6, 1)];
    const solid = average([...low, ...high]);
    const plate: Vec = [out[0] * 0.8, 0.9, out[2] * 0.8];
    faces.push(face(high, solid, "silver", plate));
    for (let corner = 0; corner < 4; corner += 1) {
      const next = (corner + 1) % 4;
      faces.push(face([low[corner], low[next], high[next], high[corner]], solid, "silver", plate));
    }
  }
  return faces;
}

/** Polished metal mirrors a studio: two bright lamps, a horizon line and a dark floor. */
function studio(x: number, y: number, z: number, lampX: number, lampY: number) {
  const lamp = Math.exp(-((x - lampX) ** 2 + (y - lampY) ** 2) / 0.16);
  const strip = Math.exp(-((x + 0.65) ** 2) / 0.05) * 0.75;
  return Math.min(1, 0.2 + 0.26 * (y + 1) * 0.6 + lamp * 0.85 + strip + (z > 0.9 ? 0.1 : 0));
}

function colour(metal: Metal, light: number) {
  const ramp = RAMPS[metal];
  const place = Math.max(0, Math.min(0.999, light)) * (ramp.length - 1);
  const index = Math.floor(place);
  const mix = place - index;
  const [r, g, b] = ramp[index].map((value, channel) => Math.round(value + (ramp[index + 1][channel] - value) * mix));
  return `rgb(${r},${g},${b})`;
}

/** The ring of interlocking plates. Drag to turn it, click or press Enter to open and close the plates. */
export function ArmourRing() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const faces = buildRing();
    let turn = -0.55;
    let tilt = 0.3;
    let spin = still ? 0 : 0.0045;
    // Starts open, so the first thing a visitor sees is the plates locking together.
    let open = still ? 0 : 1;
    let target = 0;
    let lampX = 0.35;
    let lampY = 0.55;
    let frame = 0;
    let visible = true;
    let drag: { x: number; y: number; moved: boolean } | null = null;

    function draw() {
      const size = canvas!.clientWidth;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      const pixels = Math.round(size * ratio);
      if (!pixels) return;
      if (canvas!.width !== pixels) {
        canvas!.width = pixels;
        canvas!.height = pixels;
      }
      const ctx = context!;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size, size);
      const [cy, sy, cx, sx] = [Math.cos(turn), Math.sin(turn), Math.cos(tilt), Math.sin(tilt)];
      const rotate = ([x, y, z]: Vec): Vec => {
        const x1 = x * cy + z * sy;
        const z1 = z * cy - x * sy;
        return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
      };
      const scale = size * (0.285 - open * 0.035);
      const slide = open * 0.42;
      const shown = faces.flatMap((item) => {
        const offset: Vec = [item.plate[0] * slide, item.plate[1] * slide - 0.3, item.plate[2] * slide];
        const center = rotate([item.center[0] + offset[0], item.center[1] + offset[1], item.center[2] + offset[2]]);
        const normal = rotate(item.normal);
        if (dot(normal, [-center[0], -center[1], 5 - center[2]]) <= 0) return [];
        const points = item.points.map((point) => {
          const [x, y, z] = rotate([point[0] + offset[0], point[1] + offset[1], point[2] + offset[2]]);
          const depth = 5 / (5 - z);
          return [size / 2 + x * scale * depth, size / 2 - y * scale * depth];
        });
        // Reflect the viewing direction to see which part of the studio this face mirrors.
        const light = studio(2 * normal[2] * normal[0], 2 * normal[2] * normal[1], 2 * normal[2] ** 2 - 1, lampX, lampY);
        return [{ depth: center[2], points, fill: colour(item.metal, light) }];
      }).sort((a, b) => a.depth - b.depth);

      ctx.lineJoin = "round";
      ctx.lineWidth = 0.8;
      for (const { points, fill } of shown) {
        ctx.beginPath();
        points.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.strokeStyle = fill;
        ctx.fill();
        ctx.stroke();
      }
    }

    function tick() {
      frame = 0;
      if (!drag) turn += spin;
      if (!still) spin += (0.0045 - spin) * 0.03;
      open = still ? target : open + (target - open) * 0.055;
      draw();
      if (visible && !still) schedule();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(tick);
    }

    function pointerDown(event: PointerEvent) {
      drag = { x: event.clientX, y: event.clientY, moved: false };
      canvas!.setPointerCapture(event.pointerId);
    }
    function pointerMove(event: PointerEvent) {
      const box = canvas!.getBoundingClientRect();
      lampX = ((event.clientX - box.left) / box.width) * 2 - 1;
      lampY = 1 - ((event.clientY - box.top) / box.height) * 2;
      if (drag) {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
        turn += dx * 0.009;
        tilt = Math.max(-0.9, Math.min(1.1, tilt + dy * 0.006));
        if (!still) spin = dx * 0.004;
        drag.x = event.clientX;
        drag.y = event.clientY;
      }
      schedule();
    }
    function pointerUp() {
      if (drag && !drag.moved) toggle();
      drag = null;
    }
    function pointerCancel() {
      drag = null;
    }
    function toggle() {
      target = target ? 0 : 1;
      schedule();
    }
    function keyDown(event: KeyboardEvent) {
      if (event.key === "Enter" || event.key === " ") toggle();
      else if (event.key === "ArrowLeft") turn -= 0.2;
      else if (event.key === "ArrowRight") turn += 0.2;
      else return;
      event.preventDefault();
      schedule();
    }

    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) schedule();
    });
    const resized = new ResizeObserver(schedule);
    seen.observe(canvas);
    resized.observe(canvas);
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerCancel);
    canvas.addEventListener("keydown", keyDown);
    return () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      resized.disconnect();
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerCancel);
      canvas.removeEventListener("keydown", keyDown);
    };
  }, []);

  return (
    <div className="ring">
      <canvas aria-label="Gold and silver ring made of interlocking plates. Press Enter to open or close it, and the arrow keys to turn it." ref={canvasRef} role="button" tabIndex={0} />
      <p aria-hidden="true">Drag to turn. Tap to open the plates.</p>
    </div>
  );
}
