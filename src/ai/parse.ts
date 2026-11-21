/**
 * Turns a model reply into a list of names: one per line, list markers removed.
 * `markerPattern` comes from `ai.listMarkerPattern` in the config.
 */
export function parseNames(text: string, limit: number, markerPattern: string): string[] {
  const marker = new RegExp(markerPattern);
  return text
    .split("\n")
    .map((l) => l.trim().replace(marker, ""))
    .filter(Boolean)
    .slice(0, limit);
}
