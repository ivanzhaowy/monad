import type {
  AgentApprovalResolution,
  AgentOutputEvent,
  AgentRuntimeCapabilities,
  AgentRuntimeFailure,
  AgentSessionEvent,
  AgentTurnInput
} from '@monad/agent-protocol';

export type SessionEventChannelPlan =
  | { kind: 'child-stdio' }
  | {
      kind: 'websocket';
      endpoint: 'daemon-loopback';
      path?: string;
      query?: Readonly<Record<string, string>>;
      portArgument?: string;
      connectDelayMs?: number;
    }
  | { kind: 'unix-socket'; endpoint: 'daemon-runtime' };

export interface AgentProcessLaunchPlan {
  args: readonly string[];
  cwd: string;
  env?: Readonly<Record<string, string>>;
}

export interface AgentImmutableInstructions {
  text: string;
  file?: string;
}

export interface AgentSessionStartInput {
  immutableInstructions?: AgentImmutableInstructions;
  initialTurn: AgentTurnInput;
}

export interface AgentSessionRuntimeContext {
  workingPath: string;
  extraWorkingPaths?: string[];
  providerSessionRef?: string;
  startInput?: AgentSessionStartInput;
  skipProviderApprovals?: boolean;
  mcpConfigArgs?: string[];
  env?: Record<string, string>;
  modelName?: string;
  modelId?: string;
  reasoningEffort?: string;
  speed?: 'standard' | 'fast';
}

export interface AgentRuntimeConfig {
  command: string;
  args?: string[];
  env?: Record<string, string>;
  adapterSettings?: Record<string, string | boolean>;
}

export type AgentAuthState = 'authenticated' | 'unauthenticated' | 'unknown';

export interface AgentLaunchSpec {
  argv: string[];
  cwd: string;
  env?: Record<string, string>;
}

export interface AgentInstallation {
  installed: boolean;
  command: string;
  resolvedBinPath?: string;
  installHint?: string;
  installUrl?: string;
}

export interface AgentAdapterCapabilities {
  input: boolean;
  steer: boolean;
  interrupt: boolean;
  approvalProxy: boolean;
  resume: boolean;
  sessionLifecycle: boolean;
}

export interface AgentAdapter {
  id: string;
  label: string;
  capabilities: AgentAdapterCapabilities;
  detect(): AgentInstallation;
  createSessionRuntime(agent: AgentRuntimeConfig, context: AgentSessionRuntimeContext): SessionEventRuntimeDefinition;
  buildAuthLaunch(agent: AgentRuntimeConfig): AgentLaunchSpec;
  buildAuthStatusLaunch(agent: AgentRuntimeConfig): AgentLaunchSpec;
  parseAuthStatus(output: string, exitCode: number | null): AgentAuthState;
}

export interface StartupPolicy {
  timeoutMs: number;
}

export interface ReconnectPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface SuspendPolicy {
  idleTimeoutMs: number;
}

export type EncodedTurnInput =
  | { delivery: 'stdin'; bytes: Uint8Array }
  | { delivery: 'argv-tail'; separator?: '--'; values: readonly string[] };

export interface ResidentSessionEventPlan {
  processModel: 'resident';
  launch: AgentProcessLaunchPlan;
  buildLaunch?(context: { providerSessionRef?: string }): AgentProcessLaunchPlan;
  channel: SessionEventChannelPlan;
  startup: StartupPolicy;
  reconnect?: ReconnectPolicy;
  suspend?: SuspendPolicy;
}

export interface PerTurnSessionEventPlan {
  processModel: 'per-turn';
  buildTurnLaunch(context: { providerSessionRef?: string }): AgentProcessLaunchPlan;
  encodeTurnInput(input: AgentTurnInput): EncodedTurnInput;
  startup: StartupPolicy;
  continuation: { strategy: 'provider-session-ref' };
}

export type SessionEventRuntimePlan = ResidentSessionEventPlan | PerTurnSessionEventPlan;

export interface SessionEventPacket {
  bytes: Uint8Array;
  source: 'provider-channel' | 'stdout' | 'stderr';
  receivedAt: string;
}

export interface AgentEventSink {
  emit(event: AgentSessionEvent): Promise<void>;
}

export interface SessionEventChannel {
  send(frame: string | Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface DriverContext {
  workingPath: string;
  providerSessionRef?: string;
}

export interface SessionEventChannelContext {
  providerSessionRef?: string;
}

export interface TurnChannelContext extends SessionEventChannelContext {
  turnId: string;
}

export interface DriverReady {
  capabilities: AgentRuntimeCapabilities;
  providerSessionRef?: string;
}

export interface ProviderSessionResumeFailure {
  kind: 'provider-session-unavailable';
  message: string;
}

export interface ProviderSessionResumeContract {
  classifyFailure(error: unknown): ProviderSessionResumeFailure | undefined;
  replacement: 'reject' | 'accept-provider-cold-start';
}

export interface TurnProcessResult {
  exitCode: number | null;
  signal?: NodeJS.Signals;
  failure?: AgentRuntimeFailure;
}

export interface ProviderDriverControls {
  approvalResolution: false | { resolve(resolution: AgentApprovalResolution): Promise<void> };
  steer: false | { send(input: AgentTurnInput): Promise<void> };
  interrupt: false | { run(): Promise<void> };
  sessionLifecycle?: false | { run(action: 'archive' | 'unarchive' | 'delete'): Promise<void> };
}

export interface ProviderDriverBase {
  controls: ProviderDriverControls;
  sessionResume: ProviderSessionResumeContract;
  openSession(context: DriverContext): Promise<DriverReady>;
  accept(packet: SessionEventPacket, sink: AgentEventSink): Promise<void>;
  dispose(): Promise<void>;
}

export interface ResidentProviderDriver extends ProviderDriverBase {
  processModel: 'resident';
  attachChannel(channel: SessionEventChannel, context: SessionEventChannelContext): Promise<DriverReady | undefined>;
  sendTurn(input: AgentTurnInput): Promise<void>;
  echoTurnInput?(input: AgentTurnInput): string | undefined;
}

export interface PerTurnProviderDriver extends ProviderDriverBase {
  processModel: 'per-turn';
  attachTurnChannel(channel: SessionEventChannel, context: TurnChannelContext): Promise<void>;
  completeTurn(result: TurnProcessResult): Promise<void>;
}

export type AgentProviderDriver = ResidentProviderDriver | PerTurnProviderDriver;

export type SessionEventRuntimeDefinition =
  | { plan: ResidentSessionEventPlan; driver: ResidentProviderDriver }
  | { plan: PerTurnSessionEventPlan; driver: PerTurnProviderDriver };

export type { AgentOutputEvent };
