const ACTIVE_CLASS = 'sim-fullscreen';

// Shows only the world, filling the window. The browser's own full screen is
// requested too, but the layout does not depend on it: some embedded browsers
// refuse it, and Escape can leave it without going through the button.
export function createFullscreenToggle(container: HTMLElement) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fullscreen-toggle';
  container.appendChild(button);

  function active(): boolean {
    return document.body.classList.contains(ACTIVE_CLASS);
  }

  function render(): void {
    button.textContent = active() ? 'Exit full screen' : 'Full screen';
    button.setAttribute('aria-pressed', String(active()));
  }

  function enter(): void {
    const canvas = container.querySelector('canvas');

    if (canvas) {
      container.style.setProperty('--map-aspect', String(canvas.width / canvas.height));
    }

    document.body.classList.add(ACTIVE_CLASS);
    render();

    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  function exit(): void {
    document.body.classList.remove(ACTIVE_CLASS);
    render();

    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }

  button.addEventListener('click', () => (active() ? exit() : enter()));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && active()) exit();
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && active()) exit();
  });

  render();
}
