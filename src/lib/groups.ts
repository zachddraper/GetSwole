/**
 * Group (superset/circuit) helpers. A group is a run of consecutive items sharing a group_id.
 * These functions are pure: they take an ordered list and return a new ordered list.
 */

export interface Groupable {
  id: string;
  group_id: string | null;
}

/**
 * Make every group contiguous and at least two items long.
 * - If a group appears in several separate runs, the first run keeps the id and later runs get new ids.
 * - Runs of length 1 are ungrouped.
 */
export function normalizeGroups<T extends Groupable>(items: T[], newId: () => string): T[] {
  const seen = new Set<string>();
  const out: T[] = items.map((i) => ({ ...i }));
  let i = 0;
  while (i < out.length) {
    const gid = out[i].group_id;
    if (!gid) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < out.length && out[j + 1].group_id === gid) j++;
    const len = j - i + 1;
    if (len < 2) {
      out[i].group_id = null;
    } else {
      const id = seen.has(gid) ? newId() : gid;
      seen.add(id);
      for (let k = i; k <= j; k++) out[k].group_id = id;
    }
    i = j + 1;
  }
  return out;
}

/** Link item at index to the item above it (joins its group or creates a new one). */
export function linkWithPrevious<T extends Groupable>(items: T[], index: number, newId: () => string): T[] {
  if (index <= 0 || index >= items.length) return items;
  const out = items.map((i) => ({ ...i }));
  const prev = out[index - 1];
  const gid = prev.group_id ?? newId();
  prev.group_id = gid;
  const cur = out[index];
  const oldGid = cur.group_id;
  cur.group_id = gid;
  // Bring along anything that was below and in the same old group.
  if (oldGid && oldGid !== gid) {
    for (let k = index + 1; k < out.length && out[k].group_id === oldGid; k++) out[k].group_id = gid;
  }
  return normalizeGroups(out, newId);
}

/** Remove the item from its group. Items below it in the same group stay grouped together. */
export function unlink<T extends Groupable>(items: T[], index: number, newId: () => string): T[] {
  if (index < 0 || index >= items.length) return items;
  const out = items.map((i) => ({ ...i }));
  const gid = out[index].group_id;
  if (!gid) return items;
  out[index].group_id = null;
  const tailId = newId();
  for (let k = index + 1; k < out.length && out[k].group_id === gid; k++) out[k].group_id = tailId;
  return normalizeGroups(out, newId);
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const out = items.slice();
  const [m] = out.splice(from, 1);
  out.splice(to, 0, m);
  return out;
}

export type GroupPosition = 'none' | 'first' | 'middle' | 'last';

export function groupPosition(items: Groupable[], index: number): GroupPosition {
  const gid = items[index]?.group_id;
  if (!gid) return 'none';
  const prevSame = index > 0 && items[index - 1].group_id === gid;
  const nextSame = index + 1 < items.length && items[index + 1].group_id === gid;
  if (!prevSame && nextSame) return 'first';
  if (prevSame && nextSame) return 'middle';
  if (prevSame && !nextSame) return 'last';
  return 'none';
}
