import type { QueryClient } from '@tanstack/react-query'

import { currentUserQueryKey } from '@/lib/auth/auth-queries'
import { signOutMockUser } from '@/lib/auth/mock-auth-session'
import { clearGroupQueries, groupQueryKeys } from '@/lib/groups/group-queries'

const channels = new WeakMap<QueryClient, BroadcastChannel>()
type SessionEvent = 'signed-in' | 'signed-out' | 'group-access-changed'

/** 탭 사이에는 변경 종류만 전달한다. */
export function notifySessionChange(client: QueryClient, event: SessionEvent) {
  channels.get(client)?.postMessage(event)
}

export function subscribeToSessionChanges(client: QueryClient) {
  if (typeof BroadcastChannel === 'undefined') return

  const channel = new BroadcastChannel('orb-one-session')
  channels.set(client, channel)
  channel.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (data === 'signed-out') {
      void client.cancelQueries({ queryKey: currentUserQueryKey })
      clearGroupQueries(client)
      client.setQueryData(currentUserQueryKey, null)
      void signOutMockUser()
    } else if (data === 'signed-in') {
      clearGroupQueries(client)
      void client.resetQueries({ queryKey: currentUserQueryKey, exact: true })
    } else if (data === 'group-access-changed') {
      void client.resetQueries({ queryKey: groupQueryKeys.all })
    }
  }

  return () => {
    channels.delete(client)
    channel.close()
  }
}
