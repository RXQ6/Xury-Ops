export const scenarios = { profit:'利润变化调查', inventory:'库存风险调查', ads:'广告 ROAS 调查', combined:'综合经营调查' } as const;
export type Scenario = keyof typeof scenarios;
export type ChatNote = { id:string; question:string; answer:string; createdAt:string };
export type ChatSessionSummary = { id:string; title:string; updatedAt:string; archived?:boolean; running?:boolean };
export type AgentTurn = {
  clientTurnId: string;
  text: string;
  context?: { scenario?: Scenario; target?: string; period?: 'week' | 'fortnight' };
  demoFailure?: boolean;
};
export const agentShopPath = (shopId: string) => '/api/v2/agent/shops/' + encodeURIComponent(shopId);
export type RunStatus = '运行中' | '已完成' | '已取消' | '失败';
export type Evidence = { id:string; title:string; summary:string; path:string };
export type Report = {
  id:string; title:string; headline:string; summary:string; generatedAt:string; asOf:string; metricVersion?:string;
  evidence:Evidence[]; limits:string[]; recommendation:string;
  breakdown?:{ label:string; amount:string }[];
};
export type Run = {
  id:string; shopId:string; sessionId:string; title:string; scenario:Scenario; status:RunStatus;
  startedAt:string; question:string; target:string; period:'week'|'fortnight'; report?:Report; error?:string;
};
