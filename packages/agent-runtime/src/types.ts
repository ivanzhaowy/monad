import type {
  AgentConnectionCondition,
  AgentExecutionActivity,
  AgentRuntimeCapabilities,
  AgentSessionEvent,
  AgentSessionLifecycle
} from '@monad/agent-protocol';
import type {
  SessionEventChannel,
  SessionEventChannelPlan,
  SessionEventPacket,
  TurnProcessResult
} from './contracts.ts';
import type { MaterializedProcessLaunch } from './launch.ts';

interface SessionEventRuntimeProcess {
  pid: number;
  result: Promise<TurnProcessResult>;
  writeStdin?(bytes: Uint8Array): Promise<void>;
  closeStdin?(): Promise<void>;
  kill(signal?: NodeJS.Signals): Promise<void>;
}

export interface SessionEventRuntimeActivation {
  process: SessionEventRuntimeProcess;
  channel: SessionEventChannel;
  packets(): AsyncIterable<SessionEventPacket>;
  close(): Promise<void>;
}

export interface SessionEventRuntimeStartRequest {
  launch: MaterializedProcessLaunch;
  channel: SessionEventChannelPlan;
  startupTimeoutMs: number;
  observationEpoch: string;
  signal: AbortSignal;
}

export interface SessionEventRuntimeResourceFactory {
  start(request: SessionEventRuntimeStartRequest): Promise<SessionEventRuntimeActivation>;
}

export interface SessionEventRuntimeSnapshot {
  lifecycle: AgentSessionLifecycle;
  activity: AgentExecutionActivity;
  connection: AgentConnectionCondition;
  capabilities: AgentRuntimeCapabilities;
  providerSessionRef?: string;
}

export interface SessionEventRuntimeCallbacks {
  captureRaw(packet: SessionEventPacket, observationEpoch: string): Promise<void>;
  consumeEvent(event: AgentSessionEvent): Promise<void>;
  onSnapshot?(snapshot: SessionEventRuntimeSnapshot): void;
}
