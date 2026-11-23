/** Small LRU cache. Insertion order of a Map is used as recency order. */
export class LruCache<V> {
  #map = new Map<string, V>();
  constructor(private readonly capacity: number) {
    if (capacity < 1) throw new Error('Cache capacity must be at least 1');
  }
  get size(): number {
    return this.#map.size;
  }
  get(key: string): V | undefined {
    const v = this.#map.get(key);
    if (v === undefined) return undefined;
    this.#map.delete(key);
    this.#map.set(key, v);
    return v;
  }
  set(key: string, value: V): void {
    this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.capacity) this.#map.delete(this.#map.keys().next().value as string);
  }
  has(key: string): boolean {
    return this.#map.has(key);
  }
  clear(): void {
    this.#map.clear();
  }
}
