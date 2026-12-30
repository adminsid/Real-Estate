/** Bounded, memory-only cache. A scope change discards data and in-flight results. */
export class ListingCache<T> {
  private scope = ''
  private generation = 0
  private entries = new Map<string, { data?: T; until: number; pending?: Promise<T> }>()
  constructor(
    private ttl = 30000,
    private limit = 32
  ) {}
  activate(scope: string) {
    if (this.scope !== scope) {
      this.clear()
      this.scope = scope
    }
  }
  clear() {
    this.entries.clear()
    this.generation++
  }
  read(scope: string, key: string): T | undefined {
    this.activate(scope)
    const entry = this.entries.get(key)
    return entry && entry.until > Date.now() ? entry.data : undefined
  }
  load(scope: string, key: string, loader: () => Promise<T>): Promise<T> {
    this.activate(scope)
    const cached = this.read(scope, key)
    if (cached !== undefined) return Promise.resolve(cached)
    const previous = this.entries.get(key)
    if (previous?.pending) return previous.pending
    const generation = this.generation
    const entry: { data?: T; until: number; pending?: Promise<T> } = { until: 0 }
    const pending = Promise.resolve()
      .then(loader)
      .then(
        (data) => {
          if (
            this.scope === scope &&
            this.generation === generation &&
            this.entries.get(key) === entry
          ) {
            entry.data = data
            entry.until = Date.now() + this.ttl
            delete entry.pending
          }
          return data
        },
        (error) => {
          if (this.entries.get(key) === entry) this.entries.delete(key)
          throw error
        }
      )
    entry.pending = pending
    if (this.entries.size >= this.limit) this.entries.delete(this.entries.keys().next().value!)
    this.entries.set(key, entry)
    return pending
  }
}
