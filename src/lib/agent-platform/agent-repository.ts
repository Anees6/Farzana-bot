import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  agentArtifacts,
  agentChatMessages,
  agentDocuments,
  agentMemories,
  agentModelConfigs,
  agentMonitors,
  agentProjects,
  agentQuotas,
  agentSkills,
  agentTaskLogs,
  agentTasks,
  agentUsageLogs,
  agentWorkflows,
} from '../../db/schema.ts';
import { DEFAULT_MODEL_CONFIGS } from './model-router.ts';
import { DEFAULT_AGENT_SKILLS } from './skills-registry.ts';
import type { ActorIdentity } from './types.ts';

let seeded = false;

export async function ensureAgentDefaultsSeeded(): Promise<void> {
  if (seeded) return;
  try {
    for (const skill of DEFAULT_AGENT_SKILLS) {
      await db
        .insert(agentSkills)
        .values(skill)
        .onConflictDoNothing({ target: agentSkills.slug });
    }
    for (const model of DEFAULT_MODEL_CONFIGS) {
      await db
        .insert(agentModelConfigs)
        .values(model)
        .onConflictDoNothing({ target: agentModelConfigs.modelId });
    }
    await db
      .insert(agentQuotas)
      .values({ key: 'default' })
      .onConflictDoNothing({ target: agentQuotas.key });
    seeded = true;
  } catch (err) {
    console.error('[AgentSeed] Error seeding defaults:', err);
  }
}

export async function listAgentSkills() {
  await ensureAgentDefaultsSeeded();
  return db.select().from(agentSkills).orderBy(agentSkills.id);
}

export async function updateAgentSkill(
  id: number,
  patch: { isEnabled?: boolean; systemPrompt?: string; description?: string },
) {
  const [row] = await db
    .update(agentSkills)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(agentSkills.id, id))
    .returning();
  return row ?? null;
}

export async function listModelConfigs() {
  await ensureAgentDefaultsSeeded();
  return db.select().from(agentModelConfigs).orderBy(agentModelConfigs.priority, agentModelConfigs.id);
}

export async function updateModelConfig(
  id: number,
  patch: { isEnabled?: boolean; priority?: number; taskCategory?: string },
) {
  const [row] = await db
    .update(agentModelConfigs)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(agentModelConfigs.id, id))
    .returning();
  return row ?? null;
}

export async function getAgentQuotaConfig() {
  await ensureAgentDefaultsSeeded();
  const [row] = await db.select().from(agentQuotas).where(eq(agentQuotas.key, 'default')).limit(1);
  if (row) return row;
  const [inserted] = await db
    .insert(agentQuotas)
    .values({ key: 'default' })
    .onConflictDoNothing({ target: agentQuotas.key })
    .returning();
  return inserted ?? {
    id: 0,
    key: 'default',
    maxDailyTasks: 40,
    maxDailyTokens: 250000,
    maxDailyResearch: 25,
    maxDailyImages: 12,
    maxParallelTasks: 3,
    maxFileMb: 8,
    updatedAt: new Date(),
  };
}

export async function updateAgentQuotaConfig(patch: {
  maxDailyTasks?: number;
  maxDailyTokens?: number;
  maxDailyResearch?: number;
  maxDailyImages?: number;
  maxParallelTasks?: number;
  maxFileMb?: number;
}) {
  await getAgentQuotaConfig();
  const [row] = await db
    .update(agentQuotas)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(agentQuotas.key, 'default'))
    .returning();
  return row ?? null;
}

export async function recordAgentUsage(params: {
  profileKey: string;
  userId?: number | null;
  taskId?: number | null;
  category: string;
  provider?: string;
  modelId?: string;
  estimatedTokens?: number;
  durationMs?: number;
  status?: 'ok' | 'error' | 'quota';
  errorMessage?: string | null;
}) {
  try {
    await db.insert(agentUsageLogs).values({
      profileKey: params.profileKey,
      userId: params.userId ?? null,
      taskId: params.taskId ?? null,
      category: params.category,
      provider: params.provider || 'gemini',
      modelId: params.modelId || 'gemini-helium',
      estimatedTokens: Math.max(0, Math.round(params.estimatedTokens || 0)),
      durationMs: Math.max(0, Math.round(params.durationMs || 0)),
      status: params.status || 'ok',
      errorMessage: params.errorMessage ?? null,
    });
  } catch (err) {
    console.error('[AgentUsage] Failed to log usage:', err);
  }
}

export async function getUserDailyUsage(profileKey: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [usageAgg] = await db
    .select({
      tokensUsed: sql<number>`coalesce(sum(${agentUsageLogs.estimatedTokens}), 0)::int`,
      researchCount: sql<number>`coalesce(sum(case when ${agentUsageLogs.category} = 'research' then 1 else 0 end), 0)::int`,
      imageCount: sql<number>`coalesce(sum(case when ${agentUsageLogs.category} = 'image' then 1 else 0 end), 0)::int`,
      totalRequests: sql<number>`count(*)::int`,
    })
    .from(agentUsageLogs)
    .where(and(eq(agentUsageLogs.profileKey, profileKey), gte(agentUsageLogs.createdAt, since)));

  const [taskAgg] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(agentTasks)
    .where(and(eq(agentTasks.profileKey, profileKey), gte(agentTasks.createdAt, since)));

  const quota = await getAgentQuotaConfig();
  return {
    used: {
      tasks: taskAgg?.count ?? 0,
      tokens: usageAgg?.tokensUsed ?? 0,
      research: usageAgg?.researchCount ?? 0,
      images: usageAgg?.imageCount ?? 0,
      requests: usageAgg?.totalRequests ?? 0,
    },
    limits: {
      maxDailyTasks: quota.maxDailyTasks,
      maxDailyTokens: quota.maxDailyTokens,
      maxDailyResearch: quota.maxDailyResearch,
      maxDailyImages: quota.maxDailyImages,
      maxParallelTasks: quota.maxParallelTasks,
      maxFileMb: quota.maxFileMb,
    },
  };
}

// ============================================================
// PROJECTS
// ============================================================

export async function listProjects(profileKey: string) {
  return db
    .select()
    .from(agentProjects)
    .where(eq(agentProjects.profileKey, profileKey))
    .orderBy(desc(agentProjects.updatedAt));
}

export async function getProjectByIdForUser(profileKey: string, id: number) {
  const [row] = await db
    .select()
    .from(agentProjects)
    .where(and(eq(agentProjects.profileKey, profileKey), eq(agentProjects.id, id)))
    .limit(1);
  return row ?? null;
}

export async function createProject(
  actor: ActorIdentity,
  input: { name: string; description?: string; instructions?: string },
) {
  const [row] = await db
    .insert(agentProjects)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      name: input.name.trim().slice(0, 100),
      description: (input.description || '').trim().slice(0, 600),
      instructions: (input.instructions || '').trim().slice(0, 2000),
    })
    .returning();
  return row;
}

export async function updateProject(
  profileKey: string,
  id: number,
  patch: {
    name?: string;
    description?: string;
    instructions?: string;
    status?: string;
    progress?: number;
    memorySummary?: string;
  },
) {
  const [row] = await db
    .update(agentProjects)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(agentProjects.profileKey, profileKey), eq(agentProjects.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteProject(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentProjects)
    .where(and(eq(agentProjects.profileKey, profileKey), eq(agentProjects.id, id)))
    .returning({ id: agentProjects.id });
  return Boolean(row);
}

// ============================================================
// CHAT MESSAGES
// ============================================================

export async function listChatMessages(profileKey: string, projectId?: number | null, limit = 80) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentChatMessages.profileKey, profileKey), eq(agentChatMessages.projectId, projectId))
      : eq(agentChatMessages.profileKey, profileKey);
  const rows = await db
    .select()
    .from(agentChatMessages)
    .where(cond)
    .orderBy(desc(agentChatMessages.createdAt))
    .limit(Math.min(150, Math.max(1, limit)));
  return rows.reverse();
}

export async function insertChatMessage(
  actor: ActorIdentity,
  input: {
    projectId?: number | null;
    role: 'user' | 'assistant' | 'system';
    content: string;
    mode?: string;
    modelUsed?: string | null;
    agentUsed?: string | null;
    citationsJson?: string;
    artifactsJson?: string;
    imageDataUrl?: string | null;
  },
) {
  const [row] = await db
    .insert(agentChatMessages)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      role: input.role,
      content: input.content,
      mode: input.mode || 'chat',
      modelUsed: input.modelUsed ?? null,
      agentUsed: input.agentUsed ?? null,
      citationsJson: input.citationsJson || '[]',
      artifactsJson: input.artifactsJson || '[]',
      imageDataUrl: input.imageDataUrl ?? null,
    })
    .returning();
  return row;
}

export async function deleteChatMessage(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentChatMessages)
    .where(and(eq(agentChatMessages.profileKey, profileKey), eq(agentChatMessages.id, id)))
    .returning({ id: agentChatMessages.id });
  return Boolean(row);
}

// ============================================================
// TASKS & LOGS
// ============================================================

export async function listTasks(profileKey: string, projectId?: number | null, limit = 50) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentTasks.profileKey, profileKey), eq(agentTasks.projectId, projectId))
      : eq(agentTasks.profileKey, profileKey);
  return db
    .select()
    .from(agentTasks)
    .where(cond)
    .orderBy(desc(agentTasks.updatedAt))
    .limit(Math.min(100, Math.max(1, limit)));
}

export async function getTaskByIdForUser(profileKey: string, taskId: number) {
  const [row] = await db
    .select()
    .from(agentTasks)
    .where(and(eq(agentTasks.profileKey, profileKey), eq(agentTasks.id, taskId)))
    .limit(1);
  return row ?? null;
}

export async function getTaskByIdInternal(taskId: number) {
  const [row] = await db.select().from(agentTasks).where(eq(agentTasks.id, taskId)).limit(1);
  return row ?? null;
}

export async function findTaskByIdempotency(profileKey: string, idempotencyKey: string) {
  const [row] = await db
    .select()
    .from(agentTasks)
    .where(and(eq(agentTasks.profileKey, profileKey), eq(agentTasks.idempotencyKey, idempotencyKey)))
    .limit(1);
  return row ?? null;
}

export async function createTaskRecord(
  actor: ActorIdentity,
  input: {
    projectId?: number | null;
    title: string;
    goal: string;
    mode?: string;
    assignedAgent?: string;
    idempotencyKey?: string | null;
  },
) {
  const [row] = await db
    .insert(agentTasks)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      title: input.title.trim().slice(0, 140),
      goal: input.goal.trim().slice(0, 5000),
      mode: input.mode || 'auto',
      assignedAgent: input.assignedAgent || 'manager',
      status: 'queued',
      idempotencyKey: input.idempotencyKey || null,
    })
    .returning();
  return row;
}

export async function updateTaskRecord(taskId: number, patch: Partial<typeof agentTasks.$inferInsert>) {
  const [row] = await db
    .update(agentTasks)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(agentTasks.id, taskId))
    .returning();
  return row ?? null;
}

export async function deleteTaskForUser(profileKey: string, taskId: number) {
  const [row] = await db
    .delete(agentTasks)
    .where(and(eq(agentTasks.profileKey, profileKey), eq(agentTasks.id, taskId)))
    .returning({ id: agentTasks.id });
  return Boolean(row);
}

export async function appendTaskLog(params: {
  taskId: number;
  profileKey: string;
  agentName: string;
  stepIndex?: number;
  level?: 'info' | 'warn' | 'error' | 'success' | 'approval';
  message: string;
  metadata?: Record<string, unknown>;
}) {
  await db.insert(agentTaskLogs).values({
    taskId: params.taskId,
    profileKey: params.profileKey,
    agentName: params.agentName,
    stepIndex: params.stepIndex ?? 0,
    level: params.level || 'info',
    message: params.message.slice(0, 1500),
    metadataJson: JSON.stringify(params.metadata || {}),
  });
}

export async function listTaskLogs(profileKey: string, taskId: number) {
  return db
    .select()
    .from(agentTaskLogs)
    .where(and(eq(agentTaskLogs.profileKey, profileKey), eq(agentTaskLogs.taskId, taskId)))
    .orderBy(agentTaskLogs.id);
}

// ============================================================
// DOCUMENTS (KNOWLEDGE BASE)
// ============================================================

export async function listDocuments(profileKey: string, projectId?: number | null) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentDocuments.profileKey, profileKey), eq(agentDocuments.projectId, projectId))
      : eq(agentDocuments.profileKey, profileKey);
  return db
    .select({
      id: agentDocuments.id,
      projectId: agentDocuments.projectId,
      filename: agentDocuments.filename,
      fileType: agentDocuments.fileType,
      sizeBytes: agentDocuments.sizeBytes,
      summary: agentDocuments.summary,
      keyPointsJson: agentDocuments.keyPointsJson,
      keywordsJson: agentDocuments.keywordsJson,
      hasEmbedding: sql<boolean>`(${agentDocuments.embeddingJson} IS NOT NULL)`,
      createdAt: agentDocuments.createdAt,
    })
    .from(agentDocuments)
    .where(cond)
    .orderBy(desc(agentDocuments.createdAt));
}

export async function listDocumentsWithVectors(profileKey: string, projectId?: number | null) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentDocuments.profileKey, profileKey), eq(agentDocuments.projectId, projectId))
      : eq(agentDocuments.profileKey, profileKey);
  return db
    .select()
    .from(agentDocuments)
    .where(cond)
    .orderBy(desc(agentDocuments.createdAt))
    .limit(80);
}

export async function insertDocument(
  actor: ActorIdentity,
  input: {
    projectId?: number | null;
    filename: string;
    fileType: string;
    sizeBytes: number;
    extractedText: string;
    summary: string;
    keyPoints: string[];
    keywords: string[];
    embedding: number[] | null;
  },
) {
  const [row] = await db
    .insert(agentDocuments)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      filename: input.filename.slice(0, 140),
      fileType: input.fileType,
      sizeBytes: input.sizeBytes,
      extractedText: input.extractedText.slice(0, 40_000),
      summary: input.summary.slice(0, 4000),
      keyPointsJson: JSON.stringify(input.keyPoints.slice(0, 12)),
      keywordsJson: JSON.stringify(input.keywords.slice(0, 20)),
      embeddingJson: input.embedding ? JSON.stringify(input.embedding) : null,
    })
    .returning();
  return row;
}

export async function deleteDocument(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentDocuments)
    .where(and(eq(agentDocuments.profileKey, profileKey), eq(agentDocuments.id, id)))
    .returning({ id: agentDocuments.id });
  return Boolean(row);
}

// ============================================================
// ARTIFACTS
// ============================================================

export async function listArtifacts(profileKey: string, projectId?: number | null) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentArtifacts.profileKey, profileKey), eq(agentArtifacts.projectId, projectId))
      : eq(agentArtifacts.profileKey, profileKey);
  return db
    .select()
    .from(agentArtifacts)
    .where(cond)
    .orderBy(desc(agentArtifacts.createdAt))
    .limit(80);
}

export async function getArtifactByIdForUser(profileKey: string, id: number) {
  const [row] = await db
    .select()
    .from(agentArtifacts)
    .where(and(eq(agentArtifacts.profileKey, profileKey), eq(agentArtifacts.id, id)))
    .limit(1);
  return row ?? null;
}

export async function insertArtifact(
  actor: ActorIdentity,
  input: {
    projectId?: number | null;
    taskId?: number | null;
    artifactType: string;
    title: string;
    filename: string;
    mimeType: string;
    content: string;
    metadata?: Record<string, unknown>;
  },
) {
  const [row] = await db
    .insert(agentArtifacts)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      taskId: input.taskId ?? null,
      artifactType: input.artifactType,
      title: input.title.slice(0, 140),
      filename: input.filename.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'artifact.txt',
      mimeType: input.mimeType || 'text/plain',
      content: input.content.slice(0, 150_000),
      metadataJson: JSON.stringify(input.metadata || {}),
    })
    .returning();
  return row;
}

export async function deleteArtifact(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentArtifacts)
    .where(and(eq(agentArtifacts.profileKey, profileKey), eq(agentArtifacts.id, id)))
    .returning({ id: agentArtifacts.id });
  return Boolean(row);
}

// ============================================================
// MEMORIES
// ============================================================

export async function listMemories(profileKey: string, projectId?: number | null) {
  const cond =
    projectId && Number.isInteger(projectId)
      ? and(eq(agentMemories.profileKey, profileKey), eq(agentMemories.projectId, projectId))
      : eq(agentMemories.profileKey, profileKey);
  return db.select().from(agentMemories).where(cond).orderBy(desc(agentMemories.updatedAt)).limit(100);
}

export async function insertMemory(
  actor: ActorIdentity,
  input: {
    projectId?: number | null;
    category: string;
    key: string;
    value: string;
    sourceTaskId?: number | null;
  },
) {
  const [row] = await db
    .insert(agentMemories)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      category: input.category.slice(0, 32),
      key: input.key.trim().slice(0, 120),
      value: input.value.trim().slice(0, 1000),
      sourceTaskId: input.sourceTaskId ?? null,
    })
    .returning();
  return row;
}

export async function deleteMemory(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentMemories)
    .where(and(eq(agentMemories.profileKey, profileKey), eq(agentMemories.id, id)))
    .returning({ id: agentMemories.id });
  return Boolean(row);
}

// ============================================================
// WORKFLOWS
// ============================================================

export async function listWorkflows(profileKey: string) {
  return db
    .select()
    .from(agentWorkflows)
    .where(eq(agentWorkflows.profileKey, profileKey))
    .orderBy(desc(agentWorkflows.updatedAt));
}

export async function getWorkflowByIdForUser(profileKey: string, id: number) {
  const [row] = await db
    .select()
    .from(agentWorkflows)
    .where(and(eq(agentWorkflows.profileKey, profileKey), eq(agentWorkflows.id, id)))
    .limit(1);
  return row ?? null;
}

export async function createWorkflow(
  actor: ActorIdentity,
  input: { name: string; description?: string; nodesJson: string },
) {
  const [row] = await db
    .insert(agentWorkflows)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      name: input.name.trim().slice(0, 100),
      description: (input.description || '').trim().slice(0, 500),
      nodesJson: input.nodesJson,
    })
    .returning();
  return row;
}

export async function updateWorkflow(
  profileKey: string,
  id: number,
  patch: {
    name?: string;
    description?: string;
    nodesJson?: string;
    enabled?: boolean;
    lastRunAt?: Date;
    lastStatus?: string;
  },
) {
  const [row] = await db
    .update(agentWorkflows)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(agentWorkflows.profileKey, profileKey), eq(agentWorkflows.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteWorkflow(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentWorkflows)
    .where(and(eq(agentWorkflows.profileKey, profileKey), eq(agentWorkflows.id, id)))
    .returning({ id: agentWorkflows.id });
  return Boolean(row);
}

// ============================================================
// WEBSITE MONITORS
// ============================================================

export async function listMonitors(profileKey: string) {
  return db
    .select()
    .from(agentMonitors)
    .where(eq(agentMonitors.profileKey, profileKey))
    .orderBy(desc(agentMonitors.createdAt));
}

export async function getMonitorByIdForUser(profileKey: string, id: number) {
  const [row] = await db
    .select()
    .from(agentMonitors)
    .where(and(eq(agentMonitors.profileKey, profileKey), eq(agentMonitors.id, id)))
    .limit(1);
  return row ?? null;
}

export async function createMonitor(
  actor: ActorIdentity,
  input: { projectId?: number | null; label: string; targetUrl: string },
) {
  const [row] = await db
    .insert(agentMonitors)
    .values({
      profileKey: actor.profileKey,
      userId: actor.userId,
      guestSessionId: actor.guestSessionId,
      projectId: input.projectId ?? null,
      label: input.label.trim().slice(0, 100),
      targetUrl: input.targetUrl.trim().slice(0, 500),
    })
    .returning();
  return row;
}

export async function updateMonitor(
  profileKey: string,
  id: number,
  patch: Partial<typeof agentMonitors.$inferInsert>,
) {
  const [row] = await db
    .update(agentMonitors)
    .set(patch)
    .where(and(eq(agentMonitors.profileKey, profileKey), eq(agentMonitors.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteMonitor(profileKey: string, id: number) {
  const [row] = await db
    .delete(agentMonitors)
    .where(and(eq(agentMonitors.profileKey, profileKey), eq(agentMonitors.id, id)))
    .returning({ id: agentMonitors.id });
  return Boolean(row);
}

// ============================================================
// PRIVACY EXPORT & FULL WORKSPACE DELETE
// ============================================================

export async function exportUserWorkspaceData(profileKey: string) {
  const [projects, tasks, messages, documents, artifacts, memories, workflows, monitors] =
    await Promise.all([
      listProjects(profileKey),
      listTasks(profileKey, null, 100),
      listChatMessages(profileKey, null, 150),
      listDocuments(profileKey),
      listArtifacts(profileKey),
      listMemories(profileKey),
      listWorkflows(profileKey),
      listMonitors(profileKey),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    projects,
    tasks,
    messages,
    documents,
    artifacts,
    memories,
    workflows,
    monitors,
  };
}

export async function deleteAllUserWorkspaceData(profileKey: string) {
  await Promise.all([
    db.delete(agentTaskLogs).where(eq(agentTaskLogs.profileKey, profileKey)),
    db.delete(agentArtifacts).where(eq(agentArtifacts.profileKey, profileKey)),
    db.delete(agentMemories).where(eq(agentMemories.profileKey, profileKey)),
    db.delete(agentDocuments).where(eq(agentDocuments.profileKey, profileKey)),
    db.delete(agentChatMessages).where(eq(agentChatMessages.profileKey, profileKey)),
    db.delete(agentMonitors).where(eq(agentMonitors.profileKey, profileKey)),
    db.delete(agentWorkflows).where(eq(agentWorkflows.profileKey, profileKey)),
    db.delete(agentTasks).where(eq(agentTasks.profileKey, profileKey)),
    db.delete(agentProjects).where(eq(agentProjects.profileKey, profileKey)),
  ]);
}

// ============================================================
// ADMIN ANALYTICS
// ============================================================

export async function getAdminAgentAnalytics() {
  await ensureAgentDefaultsSeeded();
  const [taskStats] = await db
    .select({
      totalTasks: sql<number>`count(*)::int`,
      completedTasks: sql<number>`coalesce(sum(case when ${agentTasks.status} = 'completed' then 1 else 0 end), 0)::int`,
      failedTasks: sql<number>`coalesce(sum(case when ${agentTasks.status} = 'failed' then 1 else 0 end), 0)::int`,
      runningTasks: sql<number>`coalesce(sum(case when ${agentTasks.status} in ('queued','planning','running') then 1 else 0 end), 0)::int`,
      awaitingApproval: sql<number>`coalesce(sum(case when ${agentTasks.status} = 'awaiting_approval' then 1 else 0 end), 0)::int`,
      avgDurationMs: sql<number>`coalesce(avg(case when ${agentTasks.completedAt} is not null and ${agentTasks.startedAt} is not null then extract(epoch from (${agentTasks.completedAt} - ${agentTasks.startedAt})) * 1000 end), 0)::int`,
    })
    .from(agentTasks);

  const [usageTotals] = await db
    .select({
      totalRequests: sql<number>`count(*)::int`,
      totalTokens: sql<number>`coalesce(sum(${agentUsageLogs.estimatedTokens}), 0)::int`,
      errorCount: sql<number>`coalesce(sum(case when ${agentUsageLogs.status} != 'ok' then 1 else 0 end), 0)::int`,
      avgLatencyMs: sql<number>`coalesce(avg(${agentUsageLogs.durationMs}), 0)::int`,
    })
    .from(agentUsageLogs);

  const modelUsage = await db
    .select({
      modelId: agentUsageLogs.modelId,
      provider: agentUsageLogs.provider,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${agentUsageLogs.estimatedTokens}), 0)::int`,
      errors: sql<number>`coalesce(sum(case when ${agentUsageLogs.status} != 'ok' then 1 else 0 end), 0)::int`,
    })
    .from(agentUsageLogs)
    .groupBy(agentUsageLogs.modelId, agentUsageLogs.provider)
    .orderBy(desc(sql`count(*)`))
    .limit(12);

  const agentBreakdown = await db
    .select({
      agent: agentTasks.assignedAgent,
      tasks: sql<number>`count(*)::int`,
    })
    .from(agentTasks)
    .groupBy(agentTasks.assignedAgent)
    .orderBy(desc(sql`count(*)`));

  const userUsage = await db
    .select({
      profileKey: agentUsageLogs.profileKey,
      requests: sql<number>`count(*)::int`,
      tokens: sql<number>`coalesce(sum(${agentUsageLogs.estimatedTokens}), 0)::int`,
    })
    .from(agentUsageLogs)
    .groupBy(agentUsageLogs.profileKey)
    .orderBy(desc(sql`sum(${agentUsageLogs.estimatedTokens})`))
    .limit(15);

  const [skills, models, quota] = await Promise.all([
    listAgentSkills(),
    listModelConfigs(),
    getAgentQuotaConfig(),
  ]);

  return {
    tasks: taskStats ?? {
      totalTasks: 0,
      completedTasks: 0,
      failedTasks: 0,
      runningTasks: 0,
      awaitingApproval: 0,
      avgDurationMs: 0,
    },
    usage: usageTotals ?? { totalRequests: 0, totalTokens: 0, errorCount: 0, avgLatencyMs: 0 },
    modelUsage,
    agentBreakdown,
    userUsage,
    skills,
    models,
    quota,
  };
}
