// Node tests inject Durable Object state. Actual WebSocket behavior is verified in workerd.
export class DurableObject {
  constructor(protected ctx: DurableObjectState, protected env: unknown) {}
}
