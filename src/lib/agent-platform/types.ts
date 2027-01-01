export type AgentRole =
  | 'manager'
  | 'research'
  | 'coding'
  | 'browser'
  | 'data'
  | 'writing'
  | 'debugging'
  | 'project_manager'
  | 'qa';

export type TaskCategory =
  | 'general'
  | 'reasoning'
  | 'coding'
  | 'research'
  | 'image'
  | 'embedding'
  | 'voice';

export type AgentTaskStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface CitationLink {
  title: string;
  url: string;
  snippet?: string;
}

export interface AgentPlanStep {
  index: number;
  title: string;
  agent: AgentRole;
  description: string;
  dependsOn: number[];
  parallelGroup: number;
  requiresApproval: boolean;
  approvalReason?: string;
  status: 'pending' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'skipped';
  output?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface AgentQaReport {
  achieved: boolean;
  score: number;
  summary: string;
  completedChecks: string[];
  missingOrLimited: string[];
  recommendations: string[];
  evaluatedAt: string;
}

export interface AgentArtifactSummary {
  id?: number;
  artifactType: 'report' | 'code' | 'csv' | 'json' | 'html' | 'chart' | 'markdown';
  title: string;
  filename: string;
  mimeType: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface WorkflowNode {
  id: string;
  type: 'trigger' | 'input' | 'ai_step' | 'tool' | 'approval' | 'branch' | 'output';
  label: string;
  config: Record<string, string | boolean | number>;
}

export interface ActorIdentity {
  profileKey: string;
  userId: number | null;
  guestSessionId: string | null;
  email: string | null;
  displayName: string | null;
  isGuest: boolean;
}

export interface IntegrationCapability {
  id: string;
  name: string;
  category: 'ai_provider' | 'browser' | 'workspace' | 'developer' | 'system';
  status: 'available' | 'config_required' | 'unavailable';
  description: string;
  requiredConfig?: string;
}

export interface ChartSeriesPayload {
  chartType: 'bar' | 'line' | 'pie';
  title: string;
  xLabel: string;
  yLabel: string;
  points: Array<{ label: string; value: number }>;
  stats: Record<string, string | number>;
}
