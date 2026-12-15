export const Lifecycle = {
  state: [] as number[],
  // Seconds lived. Stops increasing once the character is dead.
  ageSeconds: [] as number[],
  // Elapsed simulation seconds when they died. -1 while alive.
  diedAt: [] as number[],
};
