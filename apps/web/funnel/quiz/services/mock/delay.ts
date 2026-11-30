export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function rid(prefix: string): string {
  const r = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
  return `${prefix}_mock_${r}`;
}
