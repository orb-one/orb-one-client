import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'

import { ApiError, AuthSessionExpiredError } from '@/lib/api/client'
import { useTranslations } from '@/lib/i18n/use-translations'

interface GroupQueryErrorProps {
  resource: 'group' | 'practices' | 'practice' | 'problemSets' | 'problemSet'
  error: unknown
  signedOut?: boolean
  onRetry: () => void
}

export function GroupQueryError({
  resource,
  error,
  signedOut = false,
  onRetry,
}: GroupQueryErrorProps) {
  const copy = useTranslations().groups
  const status = error instanceof ApiError ? error.status : undefined
  const requiresLogin =
    signedOut || error instanceof AuthSessionExpiredError || status === 401

  if (requiresLogin) {
    return (
      <Banner
        role="status"
        status="info"
        title={copy.authRequired}
        endContent={
          <Button
            label={copy.login}
            href="/login"
            size="sm"
            variant="secondary"
          />
        }
      />
    )
  }

  const messages = copy.queryErrors
  const title =
    status === 403
      ? messages.forbidden
      : status === 404
        ? messages[resource].notFound
        : messages[resource].loadError

  return (
    <Banner
      role="alert"
      status="error"
      title={title}
      endContent={
        <Button
          label={copy.retry}
          size="sm"
          variant="secondary"
          onClick={onRetry}
        />
      }
    />
  )
}
