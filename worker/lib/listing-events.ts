import { DurableObject } from 'cloudflare:workers'
/** One tenant per room. Hints contain no IDs, field values, or private listing data. */
export class ListingEvents extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'POST') {
      for (const socket of this.ctx.getWebSockets()) {
        try { socket.send('changed'); if (request.headers.get('X-Revoke') === '1') socket.close(1008,'Listing access changed') } catch { socket.close(1011, 'Reconnect') }
      }
      return new Response(null, { status: 204 })
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response('WebSocket required', { status: 426 })
    const pair = new WebSocketPair()
    this.ctx.acceptWebSocket(pair[1])
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
    return new Response(null, { status: 101, webSocket: pair[0] })
  }
  webSocketMessage(socket: WebSocket) { socket.close(1008, 'Read only') }
  webSocketClose(socket: WebSocket, code: number) { socket.close(code) }
  webSocketError(socket: WebSocket) { socket.close(1011, 'Reconnect') }
}
