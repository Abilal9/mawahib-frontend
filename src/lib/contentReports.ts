import { ApiError, apiRequest } from './apiClient'
import { t } from '../i18n/runtime'
import type { MessageKey } from '../i18n/messages'

export const REPORT_REASONS = [
  { id: 'spam', label: 'Spam' },
  { id: 'harassment', label: 'Harassment' },
  { id: 'hate_or_violence', label: 'Hate or violence' },
  { id: 'sexual_content', label: 'Sexual content' },
  { id: 'scam_or_fraud', label: 'Scam or fraud' },
  { id: 'impersonation', label: 'Impersonation' },
  { id: 'illegal_or_dangerous', label: 'Illegal or dangerous' },
  { id: 'other', label: 'Something else' },
] as const

export type ReportReasonId = (typeof REPORT_REASONS)[number]['id']

const REASON_KEY: Record<ReportReasonId, MessageKey> = {
  spam: 'report.spam',
  harassment: 'report.harassment',
  hate_or_violence: 'report.hate',
  sexual_content: 'report.sexual',
  scam_or_fraud: 'report.scam',
  impersonation: 'report.impersonation',
  illegal_or_dangerous: 'report.illegal',
  other: 'report.other',
}

export function reportReasonLabel(id: ReportReasonId): string {
  return t(REASON_KEY[id])
}

export type ContentReportTarget =
  | 'post_comment'
  | 'work_request'
  | 'user'
  | 'post'
  | 'engagement_review'
  | 'job_listing'
  | 'service_offering'
  | 'story'

export function reportCanSend(reason: ReportReasonId | null, details: string): boolean {
  const text = details.trim()
  if (!reason) return false
  if (text.length > 1000) return false
  if (reason === 'other') return text.length >= 10
  return true
}

export type ReportSubmitResult =
  | { outcome: 'sent' | 'already' }
  | { outcome: 'unavailable' | 'own' | 'limited' | 'unconfirmed' }

export async function submitContentReport(input: {
  targetType: ContentReportTarget
  targetId: string
  reason: ReportReasonId
  details: string
}): Promise<ReportSubmitResult> {
  try {
    const body = await apiRequest<{ alreadyReported?: boolean }>('/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      acceptedStatuses: [200, 201],
      body: JSON.stringify({
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details.trim() || undefined,
      }),
    })
    return { outcome: body.alreadyReported ? 'already' : 'sent' }
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.status === 404) return { outcome: 'unavailable' }
      if (error.status === 400 && error.code === 'REPORT_OWN_CONTENT') return { outcome: 'own' }
      if (error.status === 429) return { outcome: 'limited' }
    }
    return { outcome: 'unconfirmed' }
  }
}

export function reportResultMessage(
  result: ReportSubmitResult,
  target: ContentReportTarget = 'post_comment',
): { title: string; message: string; confirmed: boolean } {
  if (result.outcome === 'sent') {
    return { title: t('shell.reportSent'), message: t('shell.reportSentBody'), confirmed: true }
  }
  if (result.outcome === 'already') {
    return { title: t('shell.alreadyReported'), message: t('shell.alreadyReportedBody'), confirmed: true }
  }
  if (result.outcome === 'unavailable') {
    return { title: t('shell.unavailable'), message: t('shell.unavailableBody'), confirmed: false }
  }
  if (result.outcome === 'own') {
    const subject = t(
      target === 'user'
        ? 'report.account'
        : target === 'post'
          ? 'report.post'
          : target === 'post_comment'
            ? 'report.comment'
            : target === 'engagement_review'
              ? 'report.review'
              : target === 'job_listing'
                ? 'report.job'
                : target === 'service_offering'
                  ? 'report.service'
                  : target === 'story'
                    ? 'report.story'
                    : 'report.request',
    )
    return { title: t('shell.notSent'), message: t('shell.ownReport', { subject }), confirmed: false }
  }
  if (result.outcome === 'limited') {
    return { title: t('shell.tooManyReports'), message: t('shell.tryLater'), confirmed: false }
  }
  return { title: t('shell.notConfirmed'), message: t('shell.notConfirmedBody'), confirmed: false }
}
