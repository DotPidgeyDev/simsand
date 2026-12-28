import { COMMAND_PROTOCOL_VERSION, EXPEDITIONS, EXPEDITION_IDS, INTERVENTION_COMMAND_TYPES, ITEM_IDS, expeditionAssignmentError, expeditionRequires } from '@simsand/shared';
import type {
  ExpeditionAssignment,
  ExpeditionDifficulty,
  ExpeditionId,
  BasicNeed,
  CommandRequest,
  CommandResult,
  DirectorConfig,
  DirectorConfigureParams,
  EntitySnapshot,
  InterventionCommandType,
  ItemId,
} from '@simsand/shared';

const TOKEN_STORAGE_KEY = 'simsand.streamerToken';
// Empty VITE_SIMSAND_COMMAND_URL keeps relative /streamer… paths for the Vite proxy.
const COMMAND_BASE = (import.meta.env.VITE_SIMSAND_COMMAND_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const COMMAND_URL = `${COMMAND_BASE}/streamer/commands`;
const COOLDOWNS_URL = `${COMMAND_BASE}/streamer/cooldowns`;
const DIRECTOR_URL = `${COMMAND_BASE}/streamer/director`;
// A click this many tiles from a character still selects them.
const PICK_RADIUS = 1.5;
const COOLDOWN_POLL_MS = 500;

function readStreamerToken(): string | undefined {
  const fromQuery = new URLSearchParams(window.location.search).get('token')?.trim();

  if (fromQuery) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, fromQuery);
    const url = new URL(window.location.href);
    url.searchParams.delete('token');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    return fromQuery;
  }

  return sessionStorage.getItem(TOKEN_STORAGE_KEY)?.trim() || undefined;
}

function streamerHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const token = readStreamerToken();

  if (token) headers.set('Authorization', `Bearer ${token}`);

  return headers;
}

function missingProductionToken(): boolean {
  return Boolean(COMMAND_BASE) && !readStreamerToken();
}

const BUTTON_LABELS: Record<InterventionCommandType, string> = {
  'intervention.bless': 'Bless',
  'intervention.curse': 'Curse',
  'intervention.gift': 'Gift',
  'intervention.bounty': 'Place',
};

// The streamer's intervention controls. Characters come from the same
// snapshots and deltas the map draws. Every command goes through the
// server's gateway, so the panel never decides what is allowed.
export function createStreamerPanel(
  form: HTMLFormElement,
  options: {
    onSelect: (id: string | undefined) => void;
    onFocus?: (location: { x: number; y: number }, characterId?: string) => void;
  },
) {
  const target = field<HTMLSelectElement>(form, 'target');
  const need = field<HTMLSelectElement>(form, 'need');
  const item = field<HTMLSelectElement>(form, 'item');
  const giftQuantity = field<HTMLInputElement>(form, 'giftQuantity');
  const bountyQuantity = field<HTMLInputElement>(form, 'bountyQuantity');
  const bountyButton = form.querySelector<HTMLButtonElement>('[data-intervention="bounty"]')!;
  const status = form.querySelector<HTMLElement>('#streamer-status')!;
  const buttons = new Map(
    INTERVENTION_COMMAND_TYPES.map((type) => {
      const short = type.slice('intervention.'.length);
      const button = form.querySelector<HTMLButtonElement>(`[data-intervention="${short}"]`);

      if (!button) throw new Error(`Streamer panel is missing ${type}`);

      return [type, button] as const;
    }),
  );

  const characters = new Map<string, EntitySnapshot>();
  let listed = '';
  let bountyArmed = false;
  let remaining: Record<string, number> = Object.fromEntries(
    INTERVENTION_COMMAND_TYPES.map((type) => [type, 0]),
  );

  function replaceCharacters(entities: readonly EntitySnapshot[]): void {
    characters.clear();
    updateCharacters(entities);
  }

  function updateCharacters(entities: readonly EntitySnapshot[]): void {
    for (const entity of entities) characters.set(entity.id, entity);
    refreshOptions();
  }

  function removeCharacters(ids: readonly string[]): void {
    for (const id of ids) characters.delete(id);
    refreshOptions();
  }

  // Rebuilt only when someone arrives, leaves, or dies, so an open list
  // is not reset every delta.
  function refreshOptions(): void {
    const living = [...characters.values()]
      .filter((entity) => entity.lifecycle !== 'dead')
      .map((entity) => entity.id)
      .sort();
    const key = living.join('\n');

    if (key === listed) return;

    listed = key;
    const selected = target.value;
    target.replaceChildren(
      new Option('Choose a character', ''),
      ...living.map((id) => new Option(id, id)),
    );
    target.value = living.includes(selected) ? selected : '';

    if (target.value !== selected) options.onSelect(target.value || undefined);
  }

  function select(id: string | undefined): void {
    target.value = id ?? '';
    options.onSelect(id);
  }

  // Selects the nearest living character to a map click, or places the
  // armed bounty on the clicked tile.
  function handleMapClick(point: { x: number; y: number }): void {
    if (bountyArmed) {
      setBountyArmed(false);
      void send({
        type: 'intervention.bounty',
        params: { x: Math.floor(point.x), y: Math.floor(point.y), quantity: quantityOf(bountyQuantity) },
      });
      return;
    }

    let nearest: string | undefined;
    let best = PICK_RADIUS;

    for (const entity of characters.values()) {
      if (entity.lifecycle === 'dead') continue;

      const distance = Math.hypot(entity.x - point.x, entity.y - point.y);

      if (distance < best) {
        best = distance;
        nearest = entity.id;
      }
    }

    if (nearest) select(nearest);
  }

  function setBountyArmed(armed: boolean): void {
    bountyArmed = armed;
    bountyButton.setAttribute('aria-pressed', String(armed));
    if (armed) show('Click a filled or hollow pile mark, or grass', false);
  }

  function paintCooldowns(): void {
    for (const type of INTERVENTION_COMMAND_TYPES) {
      const button = buttons.get(type)!;
      const ms = remaining[type] ?? 0;
      const ready = ms <= 0;
      const label = BUTTON_LABELS[type];

      button.disabled = !ready && !(type === 'intervention.bounty' && bountyArmed);
      button.textContent = ready ? label : `${label} ${Math.ceil(ms / 1000)}s`;
    }
  }

  async function refreshCooldowns(): Promise<void> {
    if (missingProductionToken()) {
      show('Add ?token=… once; the panel stores it for this session', true);
      return;
    }

    try {
      const response = await fetch(COOLDOWNS_URL, { headers: streamerHeaders() });
      if (!response.ok) return;
      const body = await response.json() as { cooldowns?: Record<string, number> };
      remaining = { ...remaining, ...body.cooldowns };
      paintCooldowns();
    } catch {
      // The command server may be down; leave the last known values.
    }
  }

  async function send(command: CommandRequest): Promise<CommandResult | undefined> {
    if (missingProductionToken()) {
      show('Add ?token=… once; the panel stores it for this session', true);
      return undefined;
    }

    show(`Sending ${command.type}…`, false);

    try {
      const response = await fetch(COMMAND_URL, {
        method: 'POST',
        headers: streamerHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ protocolVersion: COMMAND_PROTOCOL_VERSION, command }),
      });
      const result = await response.json() as CommandResult;

      if (result.status === 'applied') {
        show(`${command.type} applied`, false);
        if (result.focus) {
          options.onFocus?.(result.focus, result.focus.characterId);
          if (result.focus.characterId) select(result.focus.characterId);
        }
      } else {
        show(result.message, true);
      }

      await refreshCooldowns();
      return result;
    } catch {
      show('The command server is not reachable', true);
      return undefined;
    }
  }

  function show(message: string, rejected: boolean): void {
    status.textContent = message;
    status.classList.toggle('rejected', rejected);
  }

  function chosen(): string | undefined {
    if (target.value) return target.value;

    show('Choose a character first', true);
    return undefined;
  }

  target.addEventListener('change', () => options.onSelect(target.value || undefined));

  form.addEventListener('submit', (event) => event.preventDefault());

  form.addEventListener('click', (event) => {
    const demo = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-demo]');

    if (demo && !demo.disabled) {
      if (demo.dataset.demo === 'spawn-corpse') {
        void send({ type: 'character.spawnCorpse', params: {} });
      } else if (demo.dataset.demo === 'begin-rite') {
        void send({ type: 'rite.begin', params: {} });
      }

      return;
    }

    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-intervention]');

    if (!button || button.disabled) return;

    switch (button.dataset.intervention) {
      case 'bless': {
        const characterId = chosen();
        if (characterId) void send({ type: 'intervention.bless', params: { characterId } });
        break;
      }
      // The gateway validates need and item; the options only offer valid ones.
      case 'curse': {
        const characterId = chosen();
        if (characterId) {
          void send({ type: 'intervention.curse', params: { characterId, need: need.value as BasicNeed } });
        }
        break;
      }
      case 'gift': {
        const characterId = chosen();
        if (characterId) {
          void send({
            type: 'intervention.gift',
            params: { characterId, item: item.value as ItemId, quantity: quantityOf(giftQuantity) },
          });
        }
        break;
      }
      case 'bounty':
        setBountyArmed(!bountyArmed);
        if (!bountyArmed) show('', false);
        break;
    }
  });

  void refreshCooldowns();
  const timer = window.setInterval(() => {
    let dirty = false;

    for (const type of INTERVENTION_COMMAND_TYPES) {
      const ms = remaining[type] ?? 0;
      if (ms <= 0) continue;
      remaining[type] = Math.max(0, ms - COOLDOWN_POLL_MS);
      dirty = true;
    }

    if (dirty) paintCooldowns();
    else void refreshCooldowns();
  }, COOLDOWN_POLL_MS);

  form.addEventListener('remove', () => window.clearInterval(timer));

  const bountyHint = form.querySelector('.bounty-hint');
  if (bountyHint) {
    bountyHint.textContent = 'Bounty: filled piles or hollow waiting sites';
  }

  const expeditionId = field<HTMLSelectElement>(form, 'expeditionId');
  const expeditionDifficulty = field<HTMLSelectElement>(form, 'expeditionDifficulty');
  const customRewards = field<HTMLInputElement>(form, 'expeditionCustomRewards');
  const rewardFields = form.querySelector<HTMLElement>('#expedition-rewards')!;

  for (const id of EXPEDITION_IDS) {
    const definition = EXPEDITIONS[id];
    const requires = expeditionRequires(id);
    const gate = requires ? ` — after ${EXPEDITIONS[requires].name}` : '';
    expeditionId.add(new Option(`${definition.name} (${definition.difficulty})${gate}`, id));
  }

  customRewards.addEventListener('change', () => {
    rewardFields.hidden = !customRewards.checked;
  });

  const sendExpedition = form.querySelector<HTMLButtonElement>('[data-expedition="send"]')!;

  sendExpedition.addEventListener('click', () => {
    const characterId = chosen();

    if (!characterId) return;

    const expedition: ExpeditionAssignment = {};

    if (expeditionId.value) expedition.id = expeditionId.value as ExpeditionId;
    if (expeditionDifficulty.value) expedition.difficulty = expeditionDifficulty.value as ExpeditionDifficulty;

    const numeric = (name: string): number | undefined => {
      const input = field<HTMLInputElement>(form, name);
      return input.value.trim() === '' ? undefined : Number(input.value);
    };

    const duration = numeric('expeditionDuration');
    const success = numeric('expeditionSuccess');
    const renown = numeric('expeditionRenown');
    const loss = numeric('expeditionLoss');

    if (duration !== undefined) expedition.durationSeconds = duration;
    if (success !== undefined) expedition.successChance = success / 100;
    if (renown !== undefined) expedition.renown = renown;
    if (loss !== undefined) expedition.failureLoss = loss / 100;

    if (customRewards.checked) {
      expedition.rewards = [];

      for (const itemId of ITEM_IDS) {
        const input = form.elements.namedItem(`expedition${itemId[0]!.toUpperCase()}${itemId.slice(1)}`);

        if (!(input instanceof HTMLInputElement)) continue;

        const quantity = input.value.trim() === '' ? 0 : Number(input.value);

        if (quantity !== 0) expedition.rewards.push({ item: itemId, quantity });
      }
    }

    const error = expeditionAssignmentError(expedition);

    if (error) {
      show(error, true);
      return;
    }

    sendExpedition.disabled = true;
    void send({
      type: 'quest.assign',
      params: {
        characterId,
        kind: 'expedition',
        ...(Object.keys(expedition).length > 0 ? { expedition } : {}),
      },
    }).finally(() => {
      sendExpedition.disabled = false;
    });
  });

  const directorEnabled = field<HTMLInputElement>(form, 'directorEnabled');
  const ruleMercy = field<HTMLInputElement>(form, 'ruleMercy');
  const ruleScarcity = field<HTMLInputElement>(form, 'ruleScarcity');
  const ruleKindness = field<HTMLInputElement>(form, 'ruleKindness');
  const ruleHubris = field<HTMLInputElement>(form, 'ruleHubris');
  const actSeconds = field<HTMLInputElement>(form, 'actSeconds');
  const targetSeconds = field<HTMLInputElement>(form, 'targetSeconds');
  const mercyAfterSeconds = field<HTMLInputElement>(form, 'mercyAfterSeconds');
  const hoardMinItems = field<HTMLInputElement>(form, 'hoardMinItems');

  function fillDirector(config: DirectorConfig): void {
    directorEnabled.checked = config.enabled;
    ruleMercy.checked = config.rules.mercy;
    ruleScarcity.checked = config.rules.scarcity;
    ruleKindness.checked = config.rules.kindness;
    ruleHubris.checked = config.rules.hubris;
    actSeconds.value = String(config.actSeconds);
    targetSeconds.value = String(config.targetSeconds);
    mercyAfterSeconds.value = String(config.mercyAfterSeconds);
    hoardMinItems.value = String(config.hoardMinItems);
  }

  async function refreshDirector(): Promise<void> {
    if (missingProductionToken()) {
      show('Add ?token=… once; the panel stores it for this session', true);
      return;
    }

    try {
      const response = await fetch(DIRECTOR_URL, { headers: streamerHeaders() });
      if (!response.ok) return;
      const body = await response.json() as { director: DirectorConfig };
      fillDirector(body.director);
    } catch {
      // Leave the form as-is if the command server is down.
    }
  }

  form.querySelector('[data-director="apply"]')?.addEventListener('click', () => {
    const params: DirectorConfigureParams = {
      enabled: directorEnabled.checked,
      rules: {
        mercy: ruleMercy.checked,
        scarcity: ruleScarcity.checked,
        kindness: ruleKindness.checked,
        hubris: ruleHubris.checked,
      },
      actSeconds: Number(actSeconds.value),
      targetSeconds: Number(targetSeconds.value),
      mercyAfterSeconds: Number(mercyAfterSeconds.value),
      hoardMinItems: Number(hoardMinItems.value),
    };

    void send({ type: 'director.configure', params }).then(() => refreshDirector());
  });

  void refreshDirector();

  return { replaceCharacters, updateCharacters, removeCharacters, handleMapClick };
}

function field<T extends HTMLElement>(form: HTMLFormElement, name: string): T {
  const element = form.elements.namedItem(name);

  if (!(element instanceof HTMLElement)) throw new Error(`Streamer panel is missing ${name}`);

  return element as T;
}

// The gateway enforces 1–5; this keeps an empty box from sending NaN.
function quantityOf(input: HTMLInputElement): number {
  const value = Math.round(Number(input.value));

  return Number.isFinite(value) ? value : 1;
}
