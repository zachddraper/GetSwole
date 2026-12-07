/** ID generation. The app installs expo-crypto's randomUUID at startup; tests use Node's. */
let generator: () => string = fallbackUuid;

export function setIdGenerator(fn: () => string) {
  generator = fn;
}

export function newId(): string {
  return generator();
}

function fallbackUuid(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
