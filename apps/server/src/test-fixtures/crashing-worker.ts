import { parentPort } from 'node:worker_threads';

// Stands in for the simulation worker in supervisor tests. A fresh world
// reports ready and then dies; a restored one stays up and answers status.
let tick = 0;

parentPort?.on('message', (message: { type: string; data?: { restore?: { tick: number }; requestId?: number } }) => {
  if (message.type === 'world.start') {
    const restore = message.data?.restore;
    tick = restore?.tick ?? 0;

    parentPort?.postMessage({
      type: 'world.ready',
      data: { tick, elapsedSeconds: tick / 10, population: 1, restored: restore !== undefined },
    });

    if (!restore) setTimeout(() => process.exit(3), 20);
  }

  if (message.type === 'world.status.request') {
    parentPort?.postMessage({
      type: 'world.status',
      data: {
        requestId: message.data?.requestId,
        status: {
          tick,
          elapsedSeconds: tick / 10,
          paused: false,
          population: 1,
          living: 1,
          director: {
            enabled: false,
            rules: { mercy: true, scarcity: true, kindness: true, hubris: true },
            checkSeconds: 5,
            actSeconds: 60,
            targetSeconds: 300,
            mercyAfterSeconds: 60,
            mercyRadius: 8,
            kindnessWindowSeconds: 300,
            kindnessActs: 3,
            hoardMinItems: 12,
            hoardFactor: 3,
            scarcityBounty: 3,
          },
          ticksRun: 0,
          ticksDropped: 0,
          recentTicks: 0,
          meanTickMs: 0,
          maxTickMs: 0,
        },
      },
    });
  }
});
