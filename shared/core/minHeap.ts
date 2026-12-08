/** Minimal binary min-heap keyed by numeric priority (O(log n) push/pop). */
export class MinHeap<T> {
  private readonly items: { priority: number; value: T }[] = [];

  get size(): number {
    return this.items.length;
  }

  push(value: T, priority: number): void {
    const items = this.items;
    items.push({ priority, value });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      const p = items[parent];
      const c = items[i];
      if (!p || !c || p.priority <= c.priority) break;
      items[parent] = c;
      items[i] = p;
      i = parent;
    }
  }

  pop(): T | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0 && last) {
      items[0] = last;
      this.sinkDown();
    }
    return top?.value;
  }

  private sinkDown(): void {
    const items = this.items;
    let i = 0;
    for (;;) {
      const left = 2 * i + 1;
      const right = left + 1;
      let smallest = i;
      if ((items[left]?.priority ?? Infinity) < (items[smallest]?.priority ?? Infinity))
        smallest = left;
      if ((items[right]?.priority ?? Infinity) < (items[smallest]?.priority ?? Infinity))
        smallest = right;
      if (smallest === i) return;
      const a = items[i];
      const b = items[smallest];
      if (!a || !b) return;
      items[i] = b;
      items[smallest] = a;
      i = smallest;
    }
  }
}
