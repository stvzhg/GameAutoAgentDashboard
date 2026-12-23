import { EventEmitter } from "node:events";
import type { RunStatus } from "@game-dashboard/shared";

export interface RunFinalizedPayload {
  sourceId: string;
  sourceSlug: string;
  runId: string;
  gameDay: string;
  status: RunStatus;
  errorMessage: string | null;
  finishedAt: string;
}

export interface RunMissedPayload {
  sourceId: string;
  sourceSlug: string;
  gameDay: string;
}

export class AppEventBus extends EventEmitter {
  emitRunFinalized(payload: RunFinalizedPayload): void {
    this.emit("run.finalized", payload);
  }

  onRunFinalized(listener: (payload: RunFinalizedPayload) => void): () => void {
    this.on("run.finalized", listener);
    return () => this.off("run.finalized", listener);
  }

  emitRunMissed(payload: RunMissedPayload): void {
    this.emit("run.missed", payload);
  }

  onRunMissed(listener: (payload: RunMissedPayload) => void): () => void {
    this.on("run.missed", listener);
    return () => this.off("run.missed", listener);
  }
}
