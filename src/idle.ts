/**
 * Fades every panel out once the pointer has been still for `seconds`, and
 * brings them back as soon as it moves. The panels stay while the pointer is
 * over one of them or a control has the keyboard. The fade itself is CSS
 * (`body.idle` in index.html): slow going out, quick coming back.
 */
export function fadeWhenIdle(seconds: () => number): void {
  const PANELS = '#brand, #systems, #probe, #dock, #credit, .lil-gui.lil-root';
  let timer = 0;
  const wake = (): void => {
    document.body.classList.remove('idle');
    window.clearTimeout(timer);
    const wait = seconds();
    if (wait <= 0) return;
    timer = window.setTimeout(() => {
      const active = document.activeElement;
      const busy = document.querySelector(`:is(${PANELS}):hover`) || (active instanceof HTMLElement && active.closest('.lil-gui'));
      if (busy) return wake();
      document.body.classList.add('idle');
    }, wait * 1000);
  };
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const) window.addEventListener(type, wake, { passive: true });
  wake();
}
