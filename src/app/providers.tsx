import { LayerProvider } from '@astryxdesign/core/Layer'
import { QueryClientProvider } from '@tanstack/react-query'
import { LinkProvider } from '@astryxdesign/core/Link'
import { Theme } from '@astryxdesign/core/theme'
import { useToast } from '@astryxdesign/core/Toast'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import koKR from '@astryxdesign/core/locales/ko-KR.json'
import { useEffect, useState, type PropsWithChildren } from 'react'

import { AstryxRouterLink } from '@/app/astryx-router-link'
import { createAppQueryClient } from '@/app/query-client'
import { subscribeToSessionChanges } from '@/lib/auth/session-sync'
import { useAppStore } from '@/stores/use-app-store'
import { orbTheme } from '@/themes/generated/orb'

const astryxMessages = { 'ko-KR': koKR }

export function AppProviders({ children }: PropsWithChildren) {
  const locale = useAppStore((state) => state.locale)

  return (
    <InternationalizationProvider
      locale={locale === 'ko' ? 'ko-KR' : 'en'}
      messages={astryxMessages}
    >
      <Theme theme={orbTheme} mode="system">
        <LayerProvider toast={{ position: 'bottomEnd' }}>
          <LinkProvider component={AstryxRouterLink}>
            <AppQueryProvider>{children}</AppQueryProvider>
          </LinkProvider>
        </LayerProvider>
      </Theme>
    </InternationalizationProvider>
  )
}

function AppQueryProvider({ children }: PropsWithChildren) {
  const showToast = useToast()
  const [queryClient] = useState(() => createAppQueryClient(showToast))
  useEffect(() => subscribeToSessionChanges(queryClient), [queryClient])

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
