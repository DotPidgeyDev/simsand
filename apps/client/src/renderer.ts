import { Application, Container, Graphics, Text } from 'pixi.js';

import { circadianAt, dayPhaseLabel, dayWashStrength, TERRAIN_TYPES } from '@simsand/shared';
import type { EntitySnapshot, ItemId, ResourceNode, SpriteId, TerrainType, WorldMapData } from '@simsand/shared';

const MAX_BUBBLES = 5;
const BUBBLE_MS = 2800;
const GREET_GESTURE_MS = 900;

const TILE_SIZE = 16;
const INITIAL_MAP_SIZE = 64;
const FOCUS_ZOOM = 2.5;
// Share of the remaining distance the camera covers each frame at 60 fps.
const CAMERA_EASE = 0.08;

const TERRAIN_COLORS: Record<TerrainType, number> = {
  grass: 0x526b45,
  dirt: 0x8a7148,
  water: 0x3d6e8f,
  rock: 0x6e6a62,
  camp: 0xc6a15a,
  // Covered sleep building — cooler roof tone, distinct from camp gold.
  shelter: 0x6a7a82,
  // Burial ground — darker earth, distinct from dirt paths.
  burial: 0x4a4036,
};

const PILE_COLORS: Record<ItemId, number> = {
  material: 0xb08968,
  goods: 0xd4b483,
  food: 0xc45c48,
};

// Matches the director's hubris floor so a curse for hoarding is readable.
const HOARD_AT = 12;

// Cool night wash. Strength 1 is a readable dim over ground and characters.
const NIGHT_WASH_COLOR = 0x1a2744;
const NIGHT_WASH_ALPHA = 0.34;

export async function createRenderer(container: HTMLElement) {
  const app = new Application();

  await app.init({
    width: INITIAL_MAP_SIZE * TILE_SIZE,
    height: INITIAL_MAP_SIZE * TILE_SIZE,
    backgroundColor: 0x26382b,
    antialias: false,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });

  // Resizing the renderer sets a fixed pixel size on the canvas element.
  function fitCanvasToContainer(): void {
    app.canvas.style.width = '100%';
    app.canvas.style.height = 'auto';
  }

  fitCanvasToContainer();
  container.appendChild(app.canvas);

  const world = new Container();
  app.stage.addChild(world);

  const terrain = new Graphics();
  world.addChild(terrain);

  const piles = new Graphics();
  world.addChild(piles);

  // Empty sites a bounty can refill. Drawn under live piles.
  const returningSites = new Graphics();
  world.addChild(returningSites);

  // Demarked sleep spots beside camps. Under piles and characters.
  const shelterSites = new Graphics();
  world.addChild(shelterSites);

  // Walk paths sit under characters and above piles. Hidden unless a debug toggle asks for them.
  const journeys = new Graphics();
  world.addChild(journeys);
  let pathsVisible = false;

  // Store graphics objects so we can update existing entities.
  const entities = new Map<string, Graphics>();
  const entityState = new Map<string, EntitySnapshot>();

  // Re-added on each frame with a ring, so it stays above characters
  // created after it.
  const pulses = new Graphics();
  const pulseUntil = new Map<string, number>();

  // Ephemeral speech bubbles and greet bobs — presentation only, never saved.
  const bubbleLayer = new Container();
  world.addChild(bubbleLayer);
  type Bubble = { root: Container; until: number; speakerId: string };
  const bubbles: Bubble[] = [];
  const gestureUntil = new Map<string, number>();

  let currentMap: WorldMapData | undefined;

  // Screen wash and phase word sit on the stage, so the camera can pan
  // the map without moving the stream cue.
  const dayWash = new Graphics();
  app.stage.addChild(dayWash);

  const phaseMark = new Container();
  const phasePlate = new Graphics();
  const phaseText = new Text({
    text: '',
    style: {
      fontFamily: 'Georgia, "Times New Roman", serif',
      fontSize: 14,
      fill: 0xfff4d6,
    },
  });
  phaseMark.addChild(phasePlate, phaseText);
  phaseMark.position.set(10, 8);
  phaseMark.visible = false;
  app.stage.addChild(phaseMark);

  let elapsedSeconds: number | undefined;

  function paintDay(): void {
    dayWash.clear();

    if (elapsedSeconds === undefined) {
      phaseMark.visible = false;
      return;
    }

    const strength = dayWashStrength(elapsedSeconds);
    const phase = circadianAt(elapsedSeconds).phase;

    if (strength > 0) {
      dayWash
        .rect(0, 0, app.screen.width, app.screen.height)
        .fill({ color: NIGHT_WASH_COLOR, alpha: NIGHT_WASH_ALPHA * strength });
    }

    const label = dayPhaseLabel(phase);
    if (phaseText.text !== label) {
      phaseText.text = label;
      const padX = 6;
      const padY = 3;
      phasePlate.clear();
      phasePlate
        .roundRect(0, 0, phaseText.width + padX * 2, phaseText.height + padY * 2, 3)
        .fill({ color: 0x1b211c, alpha: 0.72 });
      phaseText.position.set(padX, padY);
    }

    phaseMark.visible = true;
  }

  // Terrain is static, so it is only redrawn when a snapshot brings a
  // different map.
  function setMap(map: WorldMapData): void {
    if (currentMap && sameMap(currentMap, map)) {
      return;
    }

    currentMap = map;

    const pixelWidth = map.width * TILE_SIZE;
    const pixelHeight = map.height * TILE_SIZE;

    if (app.screen.width !== pixelWidth || app.screen.height !== pixelHeight) {
      app.renderer.resize(pixelWidth, pixelHeight);
      fitCanvasToContainer();
      paintDay();
    }

    terrain.clear();

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const type = TERRAIN_TYPES[map.tiles[y * map.width + x]] ?? 'grass';

        terrain
          .rect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE)
          .fill(TERRAIN_COLORS[type]);
      }
    }

    for (let x = 0; x <= map.width; x++) {
      terrain.moveTo(x * TILE_SIZE, 0).lineTo(x * TILE_SIZE, pixelHeight);
    }

    for (let y = 0; y <= map.height; y++) {
      terrain.moveTo(0, y * TILE_SIZE).lineTo(pixelWidth, y * TILE_SIZE);
    }

    terrain.stroke({
      color: 0x354b32,
      alpha: 0.35,
      width: 1,
    });
  }

  const appearanceDrawn = new Map<string, string>();

  // Placeholder shapes until there is real sprite art. Resting overrides the
  // shape, a ring shows a character who has stopped to eat or drink, and a
  // dead character is an X. A filled bag gets a gold rim so hoarding reads.
  function drawCharacter(
    graphic: Graphics,
    color: number,
    sprite: SpriteId,
    resting: boolean,
    sustaining: boolean,
    working: boolean,
    dead: boolean,
    hoarding: boolean,
  ): void {
    graphic.clear();

    if (dead) {
      graphic.moveTo(-5, -5).lineTo(5, 5).stroke({ color, width: 2 });
      graphic.moveTo(-5, 5).lineTo(5, -5).stroke({ color, width: 2 });
      return;
    }

    if (resting) {
      graphic.circle(0, 0, 3).fill(color);
    } else if (sprite === 'scout') {
      graphic.poly([-5, 0, 0, -5, 5, 0, 0, 5]).fill(color);
    } else if (sprite === 'keeper') {
      graphic.poly([0, -6, 5, 4, -5, 4]).fill(color);
    } else {
      graphic.rect(-4, -4, 8, 8).fill(color);
    }

    if (sustaining) {
      graphic.circle(0, 0, 8).stroke({ color: 0xfff4d6, alpha: 0.9, width: 1 });
    }

    if (working) {
      graphic.rect(-6, -6, 12, 12).stroke({ color: 0xf0d78c, alpha: 0.95, width: 1 });
    }

    if (hoarding) {
      graphic.circle(0, 0, 10).stroke({ color: 0xe8c872, alpha: 0.95, width: 2 });
    }
  }

  function inventoryTotal(entity: EntitySnapshot): number {
    return entity.inventory.reduce((sum, stack) => sum + stack.quantity, 0);
  }

  function redrawJourneys(): void {
    journeys.clear();

    if (!pathsVisible) return;

    for (const entity of entityState.values()) {
      if (!entity.destination || entity.lifecycle === 'dead') continue;

      const fromX = entity.x * TILE_SIZE;
      const fromY = entity.y * TILE_SIZE;
      const toX = (entity.destination.x + 0.5) * TILE_SIZE;
      const toY = (entity.destination.y + 0.5) * TILE_SIZE;

      journeys.moveTo(fromX, fromY).lineTo(toX, toY).stroke({
        color: 0xc9d6ff,
        alpha: 0.55,
        width: 1.5,
      });
      journeys.circle(toX, toY, 4).stroke({ color: 0xc9d6ff, alpha: 0.9, width: 1.5 });
    }
  }

  function updateEntities(snapshots: EntitySnapshot[]): void {
    for (const entity of snapshots) {
      entityState.set(entity.id, entity);

      let graphic = entities.get(entity.id);

      if (!graphic) {
        graphic = new Graphics();
        entities.set(entity.id, graphic);
        world.addChild(graphic);
      }

      const dead = entity.lifecycle === 'dead';
      const sustaining = !dead && (entity.eating || entity.drinking);
      const working = !dead && entity.working;
      const hoarding = !dead && inventoryTotal(entity) >= HOARD_AT;
      const appearance = `${entity.sprite}:${entity.resting}:${sustaining}:${working}:${entity.lifecycle}:${hoarding}`;

      if (appearanceDrawn.get(entity.id) !== appearance) {
        drawCharacter(
          graphic,
          entity.color,
          entity.sprite,
          entity.resting,
          sustaining,
          working,
          dead,
          hoarding,
        );
        appearanceDrawn.set(entity.id, appearance);
      }

      graphic.position.set(
        entity.x * TILE_SIZE,
        entity.y * TILE_SIZE,
      );
    }

    redrawJourneys();
  }

  function removeEntities(ids: string[]): void {
    for (const id of ids) {
      entities.get(id)?.destroy();
      entities.delete(id);
      entityState.delete(id);
      appearanceDrawn.delete(id);
      gestureUntil.delete(id);
      pulseUntil.delete(id);

      for (let i = bubbles.length - 1; i >= 0; i--) {
        if (bubbles[i]!.speakerId === id) {
          bubbles[i]!.root.destroy({ children: true });
          bubbles.splice(i, 1);
        }
      }
    }

    redrawJourneys();
  }

  function replaceEntities(snapshots: EntitySnapshot[]): void {
    const ids = new Set(snapshots.map((entity) => entity.id));

    removeEntities([...entities.keys()].filter((id) => !ids.has(id)));
    updateEntities(snapshots);
  }

  // A fading ring around each character named in a notification.
  function pulse(ids: readonly string[], durationMs = 3000): void {
    const until = performance.now() + durationMs;

    for (const id of ids) pulseUntil.set(id, until);
  }

  // Short-lived speech bubble above a character. Caps density for stream readability.
  function bubble(speakerId: string, text: string, durationMs = BUBBLE_MS, tint?: 'warm' | 'cool'): void {
    if (!entities.has(speakerId) || text.trim() === '') return;

    for (let i = bubbles.length - 1; i >= 0; i--) {
      if (bubbles[i]!.speakerId === speakerId) {
        bubbles[i]!.root.destroy({ children: true });
        bubbles.splice(i, 1);
      }
    }

    while (bubbles.length >= MAX_BUBBLES) {
      const oldest = bubbles.shift();
      oldest?.root.destroy({ children: true });
    }

    const label = new Text({
      text,
      style: {
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: 12,
        fill: 0x1b211c,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 120,
        lineHeight: 14,
      },
    });
    label.anchor.set(0.5, 1);

    const padX = 4;
    const padY = 3;
    const width = Math.max(24, label.width + padX * 2);
    const height = Math.max(14, label.height + padY * 2);
    const backdrop = new Graphics()
      .roundRect(-width / 2, -height, width, height, 3)
      .fill({ color: tint === 'warm' ? 0xf3d7a1 : tint === 'cool' ? 0xd5dde6 : 0xfff4d6, alpha: 0.92 })
      .stroke({ color: 0x3a2a12, alpha: 0.55, width: 1 });

    const root = new Container();
    root.addChild(backdrop, label);
    label.position.set(0, -padY);
    bubbleLayer.addChild(root);

    bubbles.push({
      root,
      until: performance.now() + durationMs,
      speakerId,
    });
  }

  // Brief bob when a greeting (or similar) completes.
  function gesture(speakerId: string, durationMs = GREET_GESTURE_MS): void {
    if (!entities.has(speakerId)) return;

    gestureUntil.set(speakerId, performance.now() + durationMs);
  }

  function express(speakerId: string, text: string, tint?: 'warm' | 'cool'): void {
    bubble(speakerId, text, BUBBLE_MS, tint);
    gesture(speakerId);
  }

  app.ticker.add(() => {
    const now = performance.now();

    pulses.clear();
    world.addChild(pulses);
    world.addChild(bubbleLayer);

    for (const [id, until] of pulseUntil) {
      const graphic = entities.get(id);

      if (!graphic || now >= until) {
        pulseUntil.delete(id);
        continue;
      }

      const remaining = (until - now) / 3000;

      pulses
        .circle(graphic.position.x, graphic.position.y, 10 + (1 - remaining) * 6)
        .stroke({ color: 0xffe08a, alpha: Math.max(0.2, remaining), width: 2 });
    }

    for (let i = bubbles.length - 1; i >= 0; i--) {
      const entry = bubbles[i]!;
      const graphic = entities.get(entry.speakerId);

      if (!graphic || now >= entry.until) {
        entry.root.destroy({ children: true });
        bubbles.splice(i, 1);
        continue;
      }

      const remaining = (entry.until - now) / BUBBLE_MS;
      entry.root.alpha = Math.min(1, remaining * 2);
      entry.root.position.set(graphic.position.x, graphic.position.y - 12);
    }

    for (const [id, graphic] of entities) {
      const until = gestureUntil.get(id);

      if (!until || now >= until) {
        gestureUntil.delete(id);
        graphic.scale.set(1);
        continue;
      }

      const t = 1 - (until - now) / GREET_GESTURE_MS;
      const bob = 1 + Math.sin(t * Math.PI) * 0.22;
      graphic.scale.set(bob);
    }
  });

  // The whole map fits the canvas at zoom 1. A focus zooms toward one
  // place for a while, then the camera eases back out. The latest focus
  // wins — unless an operator has taken the camera (see enableOperatorCamera).
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 6;
  let focusAt: { x: number; y: number } | undefined;
  let focusUntil = 0;
  let zoom = 1;
  let focalX = app.screen.width / 2;
  let focalY = app.screen.height / 2;
  let operatorManual = false;
  const panKeys = new Set<string>();

  function clampCamera(): void {
    const width = app.screen.width;
    const height = app.screen.height;
    zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    const minFocalX = width / (2 * zoom);
    const maxFocalX = width - minFocalX;
    const minFocalY = height / (2 * zoom);
    const maxFocalY = height - minFocalY;
    focalX = Math.min(maxFocalX, Math.max(minFocalX, focalX));
    focalY = Math.min(maxFocalY, Math.max(minFocalY, focalY));
  }

  function applyCamera(): void {
    const width = app.screen.width;
    const height = app.screen.height;
    const x = Math.min(0, Math.max(width - width * zoom, width / 2 - focalX * zoom));
    const y = Math.min(0, Math.max(height - height * zoom, height / 2 - focalY * zoom));
    world.scale.set(zoom);
    world.position.set(x, y);
  }

  function resetCamera(): void {
    operatorManual = false;
    focusAt = undefined;
    zoom = 1;
    focalX = app.screen.width / 2;
    focalY = app.screen.height / 2;
    applyCamera();
  }

  function focus(
    location: { x: number; y: number },
    durationMs = 4000,
    options?: { force?: boolean },
  ): void {
    // Operator pan/zoom wins until they reset (0 / Home), unless a
    // streamer demo command asks to take the camera back.
    if (operatorManual && !options?.force) return;

    if (options?.force) operatorManual = false;

    focusAt = { x: location.x * TILE_SIZE, y: location.y * TILE_SIZE };
    focusUntil = performance.now() + durationMs;
  }

  // Wheel zoom, drag pan, arrows/WASD, 0/Home reset. Off the default stream
  // capture view — callers gate with ?streamer / ?admin.
  function enableOperatorCamera(): void {
    const canvas = app.canvas;
    canvas.style.touchAction = 'none';
    canvas.tabIndex = 0;

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      operatorManual = true;
      focusAt = undefined;

      const bounds = canvas.getBoundingClientRect();
      const screenX = (event.clientX - bounds.left) * (app.screen.width / bounds.width);
      const screenY = (event.clientY - bounds.top) * (app.screen.height / bounds.height);
      const worldX = (screenX - world.position.x) / zoom;
      const worldY = (screenY - world.position.y) / zoom;
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      focalX = worldX - (screenX - app.screen.width / 2) / zoom;
      focalY = worldY - (screenY - app.screen.height / 2) / zoom;
      clampCamera();
      applyCamera();
    }, { passive: false });

    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 1 && event.button !== 2) return;
      dragging = true;
      operatorManual = true;
      focusAt = undefined;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });

    canvas.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const bounds = canvas.getBoundingClientRect();
      const scaleX = app.screen.width / bounds.width;
      const scaleY = app.screen.height / bounds.height;
      focalX -= ((event.clientX - lastX) * scaleX) / zoom;
      focalY -= ((event.clientY - lastY) * scaleY) / zoom;
      lastX = event.clientX;
      lastY = event.clientY;
      clampCamera();
      applyCamera();
    });

    const endDrag = (event: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
        || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (event.key === '0' || event.key === 'Home') {
        event.preventDefault();
        resetCamera();
        return;
      }

      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
        event.preventDefault();
        panKeys.add(key);
        operatorManual = true;
        focusAt = undefined;
      }
    });

    window.addEventListener('keyup', (event) => {
      panKeys.delete(event.key.toLowerCase());
    });
  }

  app.ticker.add((ticker) => {
    if (panKeys.size > 0) {
      const pan = (8 * ticker.deltaTime) / zoom;
      if (panKeys.has('arrowleft') || panKeys.has('a')) focalX -= pan;
      if (panKeys.has('arrowright') || panKeys.has('d')) focalX += pan;
      if (panKeys.has('arrowup') || panKeys.has('w')) focalY -= pan;
      if (panKeys.has('arrowdown') || panKeys.has('s')) focalY += pan;
      clampCamera();
      applyCamera();
      return;
    }

    if (operatorManual) return;

    if (focusAt && performance.now() >= focusUntil) focusAt = undefined;

    const width = app.screen.width;
    const height = app.screen.height;
    const targetZoom = focusAt ? FOCUS_ZOOM : 1;
    const targetX = focusAt?.x ?? width / 2;
    const targetY = focusAt?.y ?? height / 2;

    if (zoom === targetZoom && focalX === targetX && focalY === targetY) return;

    const step = 1 - (1 - CAMERA_EASE) ** ticker.deltaTime;
    zoom += (targetZoom - zoom) * step;
    focalX += (targetX - focalX) * step;
    focalY += (targetY - focalY) * step;

    if (Math.abs(targetZoom - zoom) < 0.001) zoom = targetZoom;
    if (Math.abs(targetX - focalX) < 0.5) focalX = targetX;
    if (Math.abs(targetY - focalY) < 0.5) focalY = targetY;

    applyCamera();
  });

  // A square around the character the streamer has selected, redrawn each
  // frame so it follows them.
  const selection = new Graphics();
  let selectedId: string | undefined;

  function select(id: string | undefined): void {
    selectedId = id;
  }

  app.ticker.add(() => {
    selection.clear();

    const graphic = selectedId ? entities.get(selectedId) : undefined;

    if (!graphic) return;

    world.addChild(selection);
    selection
      .rect(graphic.position.x - 9, graphic.position.y - 9, 18, 18)
      .stroke({ color: 0xffffff, alpha: 0.9, width: 1 });
  });

  // Reports clicks in tile coordinates, accounting for the CSS size of the
  // canvas and the camera's zoom.
  function onMapClick(handler: (point: { x: number; y: number }) => void): void {
    app.canvas.addEventListener('pointerdown', (event) => {
      const bounds = app.canvas.getBoundingClientRect();
      const screenX = (event.clientX - bounds.left) * (app.screen.width / bounds.width);
      const screenY = (event.clientY - bounds.top) * (app.screen.height / bounds.height);

      handler({
        x: (screenX - world.position.x) / world.scale.x / TILE_SIZE,
        y: (screenY - world.position.y) / world.scale.y / TILE_SIZE,
      });
    });
  }

  // Piles sit on tile centres. The full list replaces the previous one.
  function replaceNodes(nodes: readonly ResourceNode[]): void {
    piles.clear();

    for (const node of nodes) {
      piles
        .circle((node.x + 0.5) * TILE_SIZE, (node.y + 0.5) * TILE_SIZE, 3)
        .fill(PILE_COLORS[node.item] ?? 0xb08968);
    }
  }

  // Hollow marks for depleted sites. A bounty works on these and on live piles.
  function replaceReturning(sites: readonly { x: number; y: number }[]): void {
    returningSites.clear();

    for (const site of sites) {
      returningSites
        .circle((site.x + 0.5) * TILE_SIZE, (site.y + 0.5) * TILE_SIZE, 4)
        .stroke({ color: 0xb08968, alpha: 0.85, width: 1.5 });
    }
  }

  // Shelter is its own terrain colour; keep the layer clear so the building reads.
  function replaceShelters(_sites: readonly { x: number; y: number }[]): void {
    shelterSites.clear();
  }

  return {
    setElapsed: (seconds: number) => {
      elapsedSeconds = seconds;
      paintDay();
    },
    setMap,
    updateEntities,
    removeEntities,
    replaceEntities,
    replaceNodes,
    replaceReturning,
    replaceShelters,
    pulse,
    bubble,
    gesture,
    express,
    focus,
    select,
    onMapClick,
    enableOperatorCamera,
    setPathsVisible: (visible: boolean) => {
      pathsVisible = visible;
      redrawJourneys();
    },
    resetCamera,
    destroy: () => app.destroy(true),
  };
}

function sameMap(a: WorldMapData, b: WorldMapData): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.tiles.every((tile, i) => tile === b.tiles[i])
  );
}
