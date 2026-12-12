import { useEffect, useRef, useState } from "react";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Light that follows the pointer over anything marked data-tilt, and a flash where a button is pressed.
 * One set of listeners covers the whole page, so new cards and buttons need no extra code.
 */
export function usePointerEffects() {
  useEffect(() => {
    let current: HTMLElement | null = null;
    const release = () => {
      current?.style.removeProperty("--rx");
      current?.style.removeProperty("--ry");
      current = null;
    };

    function move(event: PointerEvent) {
      if (event.pointerType === "touch" || !(event.target instanceof Element)) return;
      const card = event.target.closest<HTMLElement>("[data-tilt]");
      if (card !== current) release();
      if (!card) return;
      current = card;
      const box = card.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      card.style.setProperty("--mx", `${x * 100}%`);
      card.style.setProperty("--my", `${y * 100}%`);
      if (reduced()) return;
      const strength = Number(card.dataset.tilt) || 8;
      card.style.setProperty("--ry", `${(x - 0.5) * strength}deg`);
      card.style.setProperty("--rx", `${(0.5 - y) * strength}deg`);
    }

    function press(event: PointerEvent) {
      if (!(event.target instanceof Element) || reduced()) return;
      const button = event.target.closest<HTMLButtonElement>("button:not(:disabled), .button");
      if (!button) return;
      const box = button.getBoundingClientRect();
      button.style.setProperty("--px", `${event.clientX - box.left}px`);
      button.style.setProperty("--py", `${event.clientY - box.top}px`);
      button.animate(
        [{ opacity: 0.75, transform: "scale(0)" }, { opacity: 0, transform: "scale(1)" }],
        { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)", pseudoElement: "::after" }
      );
    }

    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerdown", press, { passive: true });
    document.documentElement.addEventListener("pointerleave", release);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", press);
      document.documentElement.removeEventListener("pointerleave", release);
    };
  }, []);
}

/** Runs a number from its last value to the new one. */
export function useCountUp(value: number) {
  const [shown, setShown] = useState(() => (reduced() ? value : 0));
  const last = useRef(shown);

  useEffect(() => {
    const from = last.current;
    if (reduced() || from === value) {
      last.current = value;
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.max(0, Math.min(1, (now - start) / 750));
      last.current = progress === 1 ? value : from + (value - from) * (1 - (1 - progress) ** 4);
      setShown(last.current);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}

/** Throws a copy of the product picture into the cart button. */
export function flyToCart(source: Element | null | undefined) {
  const picture = source?.closest("[data-piece]")?.querySelector("img");
  const cart = document.getElementById("cart-button");
  if (!cart || reduced()) return;
  const bump = () => cart.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }],
    { duration: 380, easing: "ease-out" }
  );
  if (!picture) {
    bump();
    return;
  }
  const from = picture.getBoundingClientRect();
  const to = cart.getBoundingClientRect();
  const copy = picture.cloneNode() as HTMLImageElement;
  copy.removeAttribute("class");
  copy.alt = "";
  Object.assign(copy.style, {
    position: "fixed", left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`,
    objectFit: "cover", zIndex: "90", pointerEvents: "none", margin: "0"
  });
  document.body.append(copy);
  const dx = to.left + to.width / 2 - from.left - from.width / 2;
  const dy = to.top + to.height / 2 - from.top - from.height / 2;
  const flight = copy.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.6 - 50}px) scale(.5) rotate(-7deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.06) rotate(6deg)`, opacity: 0.5 }
    ],
    { duration: 720, easing: "cubic-bezier(.45,.05,.35,1)" }
  );
  const finish = () => {
    copy.remove();
    bump();
  };
  flight.onfinish = finish;
  flight.oncancel = finish;
}

/** Keyboard behaviour for a side panel: focus moves in, Tab stays inside, Escape closes, focus goes back after. */
export function usePanel(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    panel.inert = !open;
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.focus({ preventScroll: true });
    document.body.classList.add("panel-open");

    function keyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const stops = [...panel!.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)")];
      if (!stops.length) return;
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge || (event.shiftKey && document.activeElement === panel)) {
        event.preventDefault();
        (event.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
      }
    }
    document.addEventListener("keydown", keyDown);
    return () => {
      document.removeEventListener("keydown", keyDown);
      document.body.classList.remove("panel-open");
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [open]);

  return ref;
}
