import { LayerProvider } from '@astryxdesign/core/Layer'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { createAppQueryClient } from '@/app/query-client'
import { ApiError } from '@/lib/api/client'
import { createGroup, getGroup, getGroups, joinGroup } from '@/lib/api/groups'
import { currentUserQueryKey } from '@/lib/auth/auth-queries'
import { groupQueryKeys } from '@/lib/groups/group-queries'
import { messages } from '@/lib/i18n/messages'
import { useAppStore } from '@/stores/use-app-store'

const { navigate, showToast } = vi.hoisted(() => ({
  navigate: vi.fn(),
  showToast: vi.fn(() => vi.fn()),
}))

vi.mock('@tanstack/react-router', () => ({
  createFileRoute:
    () =>
    <TOptions extends object>(options: TOptions) => ({
      ...options,
    }),
  useNavigate: () => navigate,
}))

vi.mock('@/lib/api/groups', () => ({
  createGroup: vi.fn(),
  getGroup: vi.fn(),
  getGroups: vi.fn(),
  joinGroup: vi.fn(),
}))

import { GroupListPage } from '@/routes/groups'

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getGroups).mockResolvedValue({
    items: [
      {
        groupId: 'group-1',
        name: '알고리즘 스터디',
        nickname: 'orb-user',
        createdAt: '2026-09-12T00:00:00Z',
        isMember: true,
      },
    ],
    page: 0,
    size: 20,
    totalCount: 1,
    totalPages: 1,
    hasNext: false,
  })
  vi.spyOn(window, 'alert').mockImplementation(() => undefined)
})

afterEach(() => {
  cleanup()
  useAppStore.getState().setLocale('ko')
  vi.restoreAllMocks()
})

it('refreshes cached group access through the query cache before navigating', async () => {
  const groupDetail = {
    groupId: 'group-1',
    name: '알고리즘 스터디',
    members: [],
  }
  vi.mocked(getGroup).mockResolvedValue(groupDetail)
  const queryClient = renderPage()
  queryClient.setQueryData(groupQueryKeys.detail('group-1', 'user-1'), {
    ...groupDetail,
    name: '이전 그룹 이름',
  })

  await userEvent.click(
    await screen.findByRole('button', { name: /^알고리즘 스터디/ }),
  )

  await waitFor(() => {
    expect(getGroup).toHaveBeenCalledWith('group-1', expect.any(AbortSignal))
    expect(navigate).toHaveBeenCalledWith({
      to: '/groups/$groupId',
      params: { groupId: 'group-1' },
    })
  })
  expect(
    queryClient.getQueryData(groupQueryKeys.detail('group-1', 'user-1')),
  ).toEqual(groupDetail)
})

it('shows the global rate limit toast when the access check returns 429', async () => {
  vi.mocked(getGroup).mockRejectedValue(
    new ApiError(
      'Too Many Requests',
      429,
      new Response(null, { status: 429 }),
      undefined,
    ),
  )
  renderPage()

  await userEvent.click(
    await screen.findByRole('button', { name: /^알고리즘 스터디/ }),
  )

  await waitFor(() => {
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ body: messages.ko.common.rateLimitError }),
    )
    expect(window.alert).toHaveBeenCalledWith(
      '그룹 정보를 확인하지 못했습니다.',
    )
  })
  expect(navigate).not.toHaveBeenCalled()
})

it('submits a new group only once while the request is pending', async () => {
  vi.mocked(createGroup).mockImplementation(() => new Promise(() => undefined))
  renderPage()
  await userEvent.click(
    await screen.findByRole('button', { name: '그룹 만들기' }),
  )
  const input = screen.getByRole('textbox', { name: '그룹 이름' })
  await userEvent.type(input, '테스트 그룹{Enter}{Enter}')
  expect(createGroup).toHaveBeenCalledOnce()
  expect(input).toBeDisabled()
})

it('translates group metadata, creation controls and success feedback in English', async () => {
  useAppStore.getState().setLocale('en')
  vi.mocked(createGroup).mockResolvedValue({
    groupId: 'new-group',
    name: 'Study group',
    ownerId: 'user-1',
    createdAt: '2026-09-12T00:00:00Z',
  })
  renderPage()
  expect(await screen.findByText('Owner: orb-user')).toBeVisible()
  expect(screen.getByText(/^Created:/)).toBeVisible()
  await userEvent.click(screen.getByRole('button', { name: 'Create Group' }))
  expect(screen.getByRole('dialog', { name: 'Create group' })).toBeVisible()
  await userEvent.type(
    screen.getByRole('textbox', { name: 'Group name' }),
    'Study group',
  )
  await userEvent.click(screen.getByRole('button', { name: /^Create$/ }))

  await waitFor(() => {
    expect(window.alert).toHaveBeenCalledWith('Group created.')
  })
})

it('opens the group through its keyboard-accessible row control', async () => {
  vi.mocked(getGroup).mockResolvedValue({
    groupId: 'group-1',
    name: '알고리즘 스터디',
    members: [],
  })
  renderPage()
  const rowControl = await screen.findByRole('button', {
    name: /^알고리즘 스터디/,
  })
  rowControl.focus()
  await userEvent.keyboard('{Enter}')

  await waitFor(() => {
    expect(navigate).toHaveBeenCalledWith({
      to: '/groups/$groupId',
      params: { groupId: 'group-1' },
    })
  })
  expect(getGroup).toHaveBeenCalledOnce()
  expect(
    [...screen.getByRole('list').children].every(
      (child) => child.tagName === 'LI',
    ),
  ).toBe(true)
})

it('joins an unjoined group without triggering the row navigation action', async () => {
  vi.mocked(getGroups).mockResolvedValueOnce({
    items: [
      {
        groupId: 'group-1',
        name: '알고리즘 스터디',
        nickname: 'orb-user',
        createdAt: null,
        isMember: false,
      },
    ],
    page: 0,
    size: 20,
    totalCount: 1,
    totalPages: 1,
    hasNext: false,
  })
  vi.mocked(joinGroup).mockResolvedValue({
    groupId: 'group-1',
    userId: 'user-1',
    role: 'MEMBER',
    message: 'joined',
  })
  renderPage()
  await userEvent.click(
    await screen.findByRole('button', { name: '그룹 가입' }),
  )

  await waitFor(() => {
    expect(joinGroup).toHaveBeenCalledWith('group-1')
  })
  expect(getGroup).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})

function renderPage() {
  const queryClient = createAppQueryClient(showToast)
  queryClient.setQueryData(currentUserQueryKey, {
    id: 'user-1',
    nickname: 'orb-user',
    email: 'user@example.com',
  })

  render(
    <Theme theme={neutralTheme} mode="light">
      <LayerProvider>
        <QueryClientProvider client={queryClient}>
          <GroupListPage />
        </QueryClientProvider>
      </LayerProvider>
    </Theme>,
  )

  return queryClient
}
