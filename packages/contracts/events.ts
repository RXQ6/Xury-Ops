export type EventPayloads = {
  'run.started': { title: string };
  'plan.updated': { revision: number; steps: { id: string; title: string }[] };
  'tool.started': { callId: string; tool: string };
  'tool.completed': { callId: string; tool: string; evidenceIds: string[] };
  'tool.failed': { callId: string; tool: string; code: string; retryable: boolean };
  'message.delta': { messageId: string; text: string };
  'approval.required': { approvalId: string; summary: string; expiresAt: string };
  'run.status': { status: string };
  'report.ready': { reportId: string };
  'run.finished': { status: 'succeeded' | 'failed' | 'cancelled' };
};

export type RunEvent = {
  [Name in keyof EventPayloads]: {
    runId: string;
    seq: number;
    type: Name;
    occurredAt: string;
    payload: EventPayloads[Name];
  }
}[keyof EventPayloads];
