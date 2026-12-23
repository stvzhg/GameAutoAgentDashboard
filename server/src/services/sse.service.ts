import type { ServerResponse } from "node:http";
import type { SseEvent } from "@game-dashboard/shared";

export class SseService {
  private readonly clients = new Set<ServerResponse>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  startHeartbeat(intervalMs = 25_000): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      this.broadcast({
        type: "heartbeat",
        timestamp: new Date().toISOString()
      });
    }, intervalMs);
    this.heartbeatTimer.unref?.();
  }

  addClient(res: ServerResponse): () => void {
    this.clients.add(res);
    this.sendTo(res, {
      type: "connected",
      timestamp: new Date().toISOString()
    });
    return () => {
      this.clients.delete(res);
    };
  }

  broadcast(event: SseEvent): void {
    for (const client of this.clients) {
      if (client.destroyed || client.writableEnded) {
        this.clients.delete(client);
        continue;
      }
      this.sendTo(client, event);
    }
  }

  clientCount(): number {
    return this.clients.size;
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const client of this.clients) {
      try {
        client.end();
      } catch {
        // ignore
      }
    }
    this.clients.clear();
  }

  private sendTo(res: ServerResponse, event: SseEvent): void {
    try {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }
}
