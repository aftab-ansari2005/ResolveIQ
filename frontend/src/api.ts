// One HTTP client and the shapes of the data the API returns.
import axios from 'axios'

export const api = axios.create({ baseURL: '/api' })  // Vite (dev) or preview proxy forwards /api to the Node backend

export type Doc = { ticket_id: string, title: string, description: string, status?: string, resolution: string, service: string, rerank?: number, bm25?: number, cosine?: number | null }
export type AI = {
  classification: { category: string, subcategory: string, priority: string, priority_source: string, service: string, intent: string, confidence: number, assignment_group: string },
  confidence: number, decision: string, mode: string, reason: string, resolution: string | null, alternatives: string[],
  citations: { id: string, excerpt: string }[], similar: Doc[], articles: Doc[], questions: string[], caps: string[],
  guardrail: { injection: boolean, vague: boolean }, trace: { step: string, ms: number }[]
}
export type Ticket = {
  _id: string, title: string, description: string, status: string, source: string, created_at: string,
  category: string, subcategory: string, priority: string, service: string, cluster?: string, major?: boolean, resolution?: string,
  audit: { type: string, actor: string, value: string, comment?: string, at: string }[], ai?: AI
}
export type Stats = {
  total: number, live: number, historical: number, open: number, resolved: number, mttr: number | null, manual: number | null, ai: number | null,
  assisted: number, estimate: number | null, duplicates: number, acceptance: number | null, escalation: number | null,
  groups: { parent: string, ids: string[], service: string, major: boolean }[],
  report?: { at: string, metrics: Record<string, number | string | null>, ablation_mrr: Record<string, number>, safety: { title: string, decision: string, passed: boolean }[],
    cases: { title: string, expected: string, predicted: string, decision: string, precision: number }[] }
}
export type User = { name: string, role: string }

export const pct = (n?: number | null) => n == null ? '—' : Math.round(n * 100) + '%'
export const min = (n?: number | null) => n == null ? '—' : n.toFixed(1) + ' min'
export const errorText = (e: any) => e.response?.data?.error || 'Request failed. Check that the API is running.'
