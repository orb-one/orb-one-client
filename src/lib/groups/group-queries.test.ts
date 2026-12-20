import {
  CancelledError,
  QueryClient,
  QueryObserver,
} from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'

import { getGroup, type GroupDetail } from '@/lib/api/groups'
import {
  clearGroupQueries,
  groupQueryKeys,
  groupQueryOptions,
} from './group-queries'

vi.mock('@/lib/api/groups', () => ({ getGroup: vi.fn() }))

afterEach(() => {
  vi.resetAllMocks()
})

const group: GroupDetail = {
  groupId: 'group-1',
  name: '그룹',
  members: [
    {
      userId: 'owner-id',
      nickname: '소유자',
      email: 'owner@example.com',
      role: 'OWNER',
    },
  ],
}

it('fetches the member view instead of reusing a fresh owner response', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000 } },
  })
  const memberView = {
    ...group,
    members: group.members.map((member) => ({
      ...member,
      email: 'ow***@example.com',
    })),
  }
  vi.mocked(getGroup)
    .mockResolvedValueOnce(group)
    .mockResolvedValueOnce(memberView)

  await client.fetchQuery(groupQueryOptions('group-1', 'owner-id'))
  await expect(
    client.fetchQuery(groupQueryOptions('group-1', 'member-id')),
  ).resolves.toEqual(memberView)
  expect(getGroup).toHaveBeenCalledTimes(2)
  expect(
    client.getQueryData(groupQueryKeys.detail('group-1', 'owner-id')),
  ).toEqual(group)
})

it.each([null, undefined])(
  'does not request member data without a known user: %s',
  (userId) => {
    const client = new QueryClient()
    const observer = new QueryObserver(
      client,
      groupQueryOptions('group-1', userId),
    )
    const unsubscribe = observer.subscribe(() => undefined)
    expect(getGroup).not.toHaveBeenCalled()
    expect(observer.getCurrentResult().data).toBeUndefined()
    unsubscribe()
    client.clear()
  },
)

it('clears all group identities and legacy keys while retaining unrelated queries', () => {
  const client = new QueryClient()
  for (const userId of ['owner-id', 'member-id'])
    client.setQueryData(groupQueryKeys.detail('group-1', userId), group)
  client.setQueryData(['group', 'legacy-group'], group)
  client.setQueryData(['problems', 'catalog'], ['problem-1'])

  clearGroupQueries(client)

  expect(
    client.getQueryCache().findAll({ queryKey: groupQueryKeys.all }),
  ).toEqual([])
  expect(client.getQueryData(['problems', 'catalog'])).toEqual(['problem-1'])
})

it('aborts pending group requests and ignores their late responses after clearing', async () => {
  const client = new QueryClient()
  let resolveRequest: ((value: GroupDetail) => void) | undefined
  let requestSignal: AbortSignal | undefined
  vi.mocked(getGroup).mockImplementation((_groupId, signal) => {
    requestSignal = signal
    return new Promise<GroupDetail>((resolve) => {
      resolveRequest = resolve
    })
  })
  const pending = client
    .fetchQuery(groupQueryOptions('group-1', 'owner-id'))
    .catch((error: unknown) => error)

  clearGroupQueries(client)
  expect(requestSignal?.aborted).toBe(true)
  expect(await pending).toBeInstanceOf(CancelledError)
  if (!resolveRequest) throw new Error('조회 요청이 시작되지 않았습니다.')
  resolveRequest(group)
  await Promise.resolve()
  expect(
    client.getQueryCache().findAll({ queryKey: groupQueryKeys.all }),
  ).toEqual([])
})
