// Squarified treemap layout (Bruls, Huizing & van Wijk, 2000).
//
// Pure and deterministic: the same input always gives the same rectangles, and
// nothing here touches the DOM, the clock or a random number. The component
// measures its container and hands the width and height in.

export interface TreemapInput<T> {
  value: number;
  item: T;
}

export interface TreemapRect<T> {
  x: number;
  y: number;
  w: number;
  h: number;
  item: T;
  value: number;
}

interface Cell<T> extends TreemapInput<T> {
  area: number;
}

/**
 * Lay `items` out over a `width` x `height` box, squarifying as it goes, then
 * inset every rectangle by `gap / 2` on each side. Items with a value of zero
 * or less (or a non-finite one) are dropped.
 */
export function squarify<T>(
  items: TreemapInput<T>[],
  width: number,
  height: number,
  gap = 2
): TreemapRect<T>[] {
  if (!(width > 0) || !(height > 0)) return [];

  const valid = items.filter(
    (entry) => Number.isFinite(entry.value) && entry.value > 0
  );
  const total = valid.reduce((sum, entry) => sum + entry.value, 0);
  if (valid.length === 0 || !(total > 0)) return [];

  const scale = (width * height) / total;
  const cells: Cell<T>[] = valid
    .map((entry) => ({
      value: entry.value,
      item: entry.item,
      area: entry.value * scale,
    }))
    .sort((a, b) => b.value - a.value);

  const raw: TreemapRect<T>[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let row: Cell<T>[] = [];
  let next = 0;

  const rowArea = (entries: Cell<T>[]): number =>
    entries.reduce((sum, entry) => sum + entry.area, 0);

  // The worst aspect ratio a row would reach along a free rectangle whose
  // shorter side is `side`. Lower is squarer.
  const worstRatio = (entries: Cell<T>[], side: number): number => {
    const sum = rowArea(entries);
    let max = 0;
    let min = Number.POSITIVE_INFINITY;
    for (const entry of entries) {
      if (entry.area > max) max = entry.area;
      if (entry.area < min) min = entry.area;
    }
    const sideSquared = side * side;
    return Math.max(
      (sideSquared * max) / (sum * sum),
      (sum * sum) / (sideSquared * min)
    );
  };

  const placeRow = (): void => {
    if (row.length === 0) return;
    const sum = rowArea(row);
    if (w >= h) {
      // The shorter side is the height, so the row is a column on the left.
      const columnWidth = h > 0 ? sum / h : 0;
      let cursor = y;
      for (const cell of row) {
        const cellHeight = columnWidth > 0 ? cell.area / columnWidth : 0;
        raw.push({
          x,
          y: cursor,
          w: columnWidth,
          h: cellHeight,
          item: cell.item,
          value: cell.value,
        });
        cursor += cellHeight;
      }
      x += columnWidth;
      w -= columnWidth;
    } else {
      // The shorter side is the width, so the row is a strip along the top.
      const stripHeight = w > 0 ? sum / w : 0;
      let cursor = x;
      for (const cell of row) {
        const cellWidth = stripHeight > 0 ? cell.area / stripHeight : 0;
        raw.push({
          x: cursor,
          y,
          w: cellWidth,
          h: stripHeight,
          item: cell.item,
          value: cell.value,
        });
        cursor += cellWidth;
      }
      y += stripHeight;
      h -= stripHeight;
    }
    row = [];
  };

  while (next < cells.length) {
    if (!(w > 0) || !(h > 0)) break;
    const candidate = cells[next];
    if (!candidate) break;
    if (row.length === 0) {
      row.push(candidate);
      next += 1;
      continue;
    }
    const side = Math.min(w, h);
    if (worstRatio([...row, candidate], side) <= worstRatio(row, side)) {
      row.push(candidate);
      next += 1;
    } else {
      placeRow();
    }
  }
  placeRow();

  // Leave a gap between neighbours, and clamp every cell inside the box so
  // floating-point drift can never paint outside it.
  const inset = Math.max(0, gap) / 2;
  return raw.map((cell) => {
    const left = Math.min(width, Math.max(0, cell.x + inset));
    const top = Math.min(height, Math.max(0, cell.y + inset));
    const right = Math.max(left, Math.min(width, cell.x + cell.w - inset));
    const bottom = Math.max(top, Math.min(height, cell.y + cell.h - inset));
    return {
      x: left,
      y: top,
      w: Math.max(0, right - left),
      h: Math.max(0, bottom - top),
      item: cell.item,
      value: cell.value,
    };
  });
}
