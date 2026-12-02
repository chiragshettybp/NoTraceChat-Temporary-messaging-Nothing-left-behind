/** Shared deduplication for broadcasts, database events, and polling. */
export class VisitorArrivals {
  private seen = new Set<string>();
  private initialized = false;

  arrival(id: string): boolean {
    if (!id || this.seen.has(id)) return false;
    this.seen.add(id);
    return true;
  }

  snapshot(ids: string[]): number {
    let arrivals = 0;
    for (const id of ids) {
      if (this.arrival(id) && this.initialized) arrivals++;
    }
    this.initialized = true;
    return arrivals;
  }
}