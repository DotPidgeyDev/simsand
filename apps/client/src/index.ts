import {
  CHRONICLE_PRESENTATION,
  chronicleTierAtLeast,
  expressionLineFor,
  isExpressionEntry,
  isLabourExpressionEntry,
  labourExpressionSampled,
} from '@simsand/shared';
import type { EntitySnapshot, ExpressionSpeaker } from '@simsand/shared';

// Labour completes often; sample + per-speaker cooldown keeps the map readable.
const LABOUR_BUBBLE_COOLDOWN_MS = 12_000;
const labourBubbleUntil = new Map<string, number>();

import { createChronicleFeed } from './feed.js';
import { createFullscreenToggle } from './fullscreen.js';
import { createStreamerPanel } from './streamer-panel.js';
import { connectToSimulation } from './websocket.js';
import { createRenderer } from './renderer.js';

const knownEntities = new Map<string, EntitySnapshot>();

function rememberEntities(entities: readonly EntitySnapshot[]): void {
  for (const entity of entities) knownEntities.set(entity.id, entity);
}

function forgetEntities(ids: readonly string[]): void {
  for (const id of ids) knownEntities.delete(id);
}

function speakerFrom(id: string | null | undefined): ExpressionSpeaker | null {
  if (!id) return null;

  const entity = knownEntities.get(id);

  if (!entity) return null;

  return {
    ageBand: entity.ageBand,
    profession: entity.profession,
  };
}

const container = document.querySelector<HTMLElement>('#world');
const feedList = document.querySelector<HTMLElement>('#chronicle');
const streamerForm = document.querySelector<HTMLFormElement>('#streamer');

if (!container || !feedList || !streamerForm) {
  throw new Error('World, chronicle or streamer panel container not found');
}

// Controls stay off the captured stream view unless ?streamer or ?admin is set.
const params = new URLSearchParams(window.location.search);
const streamerMode = params.has('streamer');
const adminMode = params.has('admin');
const operatorMode = streamerMode || adminMode;
streamerForm.hidden = !streamerMode;

const renderer = await createRenderer(container);
createFullscreenToggle(container);
const feed = createChronicleFeed(feedList);
const panel = streamerMode
  ? createStreamerPanel(streamerForm, {
      onSelect: (id) => renderer.select(id),
      onFocus: (location, characterId) => {
        renderer.focus(location, 4000, { force: true });
        if (characterId) renderer.select(characterId);
      },
    })
  : undefined;

if (operatorMode) {
  renderer.enableOperatorCamera();
  const cameraHint = document.querySelector<HTMLElement>('#camera-hint');
  if (cameraHint) cameraHint.hidden = false;

  const pathsToggle = document.querySelector<HTMLLabelElement>('#paths-toggle');
  const pathsInput = pathsToggle?.querySelector('input');

  if (pathsToggle && pathsInput) {
    pathsToggle.hidden = false;
    pathsInput.addEventListener('change', () => renderer.setPathsVisible(pathsInput.checked));
  }
}

if (panel) {
  renderer.onMapClick((point) => panel.handleMapClick(point));
}

connectToSimulation((message) => {
  switch (message.type) {
    case 'world.snapshot':
      console.log('World snapshot received at tick', message.data.tick);
      knownEntities.clear();
      rememberEntities(message.data.entities);
      renderer.setMap(message.data.map);
      renderer.replaceNodes(message.data.nodes);
      renderer.replaceReturning(message.data.returning);
      renderer.replaceShelters(message.data.shelters);
      renderer.replaceEntities(message.data.entities);
      renderer.setElapsed(message.data.elapsedSeconds);
      panel?.replaceCharacters(message.data.entities);
      break;

    case 'world.delta':
      forgetEntities(message.data.removed);
      rememberEntities(message.data.entities);
      renderer.removeEntities(message.data.removed);
      renderer.updateEntities(message.data.entities);
      renderer.setElapsed(message.data.elapsedSeconds);
      panel?.removeCharacters(message.data.removed);
      panel?.updateCharacters(message.data.entities);
      if (message.data.nodes) {
        renderer.replaceNodes(message.data.nodes);
      }
      if (message.data.returning) {
        renderer.replaceReturning(message.data.returning);
      }
      break;

    case 'world.chronicle':
      feed.add(message.data.entries);

      for (const entry of message.data.entries) {
        if (chronicleTierAtLeast(entry.tier, CHRONICLE_PRESENTATION.notify)) {
          renderer.pulse(entry.participants);
        }

        if (chronicleTierAtLeast(entry.tier, CHRONICLE_PRESENTATION.focus)) {
          renderer.focus(entry.location);
        }

        // Speech bubbles are a third, short-lived view over the same fact.
        if (!isExpressionEntry(entry) || !entry.speakerId) continue;

        if (isLabourExpressionEntry(entry)) {
          if (!labourExpressionSampled(entry.eventId)) continue;
          const until = labourBubbleUntil.get(entry.speakerId) ?? 0;
          if (until > performance.now()) continue;
          labourBubbleUntil.set(entry.speakerId, performance.now() + LABOUR_BUBBLE_COOLDOWN_MS);
        }

        const speaker = speakerFrom(entry.speakerId);
        if (!speaker) continue;

        // Prefer a living neighbour; rite participants also name the body,
        // which is already gone when the chronicle arrives.
        const listenerId = entry.participants.find(
          (id) => id !== entry.speakerId && speakerFrom(id),
        );
        const line = expressionLineFor(entry, speaker, speakerFrom(listenerId));
        if (line) renderer.express(entry.speakerId, line, entry.tint);
      }
      break;
  }
});
