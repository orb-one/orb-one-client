import { queryOptions, type QueryClient } from '@tanstack/react-query'

import { getGroup } from '@/lib/api/groups'

export const groupQueryKeys = {
  all: ['group'] as const,
  byGroup: (groupId: string) =>
    [...groupQueryKeys.all, groupId.toLowerCase()] as const,
  detail: (groupId: string, userId: string | null | undefined) =>
    [...groupQueryKeys.byGroup(groupId), userId ?? null] as const,
}

/** userId별로 그룹 캐시를 분리해 계정 간 이메일 노출을 막는다. */
export function groupQueryOptions(
  groupId: string,
  userId: string | null | undefined,
) {
  return queryOptions({
    queryKey: groupQueryKeys.detail(groupId, userId),
    queryFn: ({ signal }) => getGroup(groupId, signal),
    enabled: Boolean(groupId && userId),
  })
}

/** 그룹 캐시를 제거하고 진행 중인 조회를 취소한다. */
export function clearGroupQueries(queryClient: QueryClient) {
  queryClient.removeQueries({ queryKey: groupQueryKeys.all })
}
