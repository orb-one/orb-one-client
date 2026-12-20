import { LayerProvider } from '@astryxdesign/core/Layer'
import { Theme } from '@astryxdesign/core/theme'
import { neutralTheme } from '@astryxdesign/theme-neutral/built'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { getCurrentUser } from '@/lib/api/auth'
import {
  getGroup,
  kickGroupMember,
  transferGroupOwnership,
  updateGroupName,
  type GroupDetail,
} from '@/lib/api/groups'
import { currentUserQueryKey } from '@/lib/auth/auth-queries'
import { groupQueryKeys } from '@/lib/groups/group-queries'
import { useAppStore } from '@/stores/use-app-store'

import { MemberTab } from './MemberTab'

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
vi.mock('@/lib/api/auth', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/api/groups', () => ({
  getGroup: vi.fn(),
  kickGroupMember: vi.fn(),
  transferGroupOwnership: vi.fn(),
  updateGroupName: vi.fn(),
  deleteGroup: vi.fn(),
  leaveGroup: vi.fn(),
}))

function createGroup(): GroupDetail {
  return {
    groupId: 'group-1',
    name: '알고리즘 스터디',
    members: [
      {
        userId: 'member-first',
        nickname: '같은 닉네임',
        email: 'first@example.com',
        role: 'MEMBER',
      },
      {
        userId: 'owner-id',
        nickname: '기존 오너',
        email: 'owner@example.com',
        role: 'OWNER',
      },
      {
        userId: 'member-second',
        nickname: '같은 닉네임',
        email: 'second@example.com',
        role: 'MEMBER',
      },
    ],
  }
}

beforeEach(() => {
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: 'owner-id',
    nickname: '기존 오너',
    email: 'owner@example.com',
  })
  vi.mocked(getGroup).mockResolvedValue(createGroup())
  vi.spyOn(window, 'alert').mockImplementation(() => undefined)
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => {
  cleanup()
  useAppStore.getState().setLocale('ko')
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

function renderMembers(
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
) {
  render(
    <Theme theme={neutralTheme} mode="light">
      <LayerProvider>
        <QueryClientProvider client={queryClient}>
          <MemberTab groupId="group-1" />
        </QueryClientProvider>
      </LayerProvider>
    </Theme>,
  )
  return queryClient
}

async function selectDuplicateNamedMember(email: string) {
  await userEvent.click(await screen.findByText(email))
}

it('shows the owner first without exposing IDs or changing the cached member order', async () => {
  const group = createGroup()
  Object.freeze(group.members)
  vi.mocked(getGroup).mockResolvedValue(group)
  const queryClient = renderMembers()

  const rows = await screen.findAllByRole('listitem')
  expect(rows).toHaveLength(3)
  expect(rows[0]).toHaveTextContent('기존 오너')
  expect(rows[0]).toHaveTextContent('owner@example.com')
  expect(rows[0]).toHaveTextContent('소유자')
  expect(rows[1]).toHaveTextContent('first@example.com')
  expect(rows[2]).toHaveTextContent('second@example.com')
  expect(rows[1]).toHaveTextContent('멤버')
  expect(rows.slice(1).map((row) => row.textContent)).toEqual([
    expect.stringContaining('같은 닉네임'),
    expect.stringContaining('같은 닉네임'),
  ])
  expect(screen.queryByText(/User ID:/)).not.toBeInTheDocument()
  for (const member of group.members) {
    expect(
      screen.queryByText(member.userId, { exact: false }),
    ).not.toBeInTheDocument()
  }
  expect(
    queryClient.getQueryData(groupQueryKeys.detail('group-1', 'owner-id')),
  ).toBe(group)
  expect(group.members.map((member) => member.userId)).toEqual([
    'member-first',
    'owner-id',
    'member-second',
  ])
})

it('shows server-masked emails to a member without exposing full emails or owner actions', async () => {
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: 'member-first',
    nickname: '같은 닉네임',
    email: 'first@example.com',
  })
  const group = createGroup()
  const emails = ['fi***@example.com', 'ow***@example.com', 'se***@example.com']
  group.members = group.members.map((member, index) => ({
    ...member,
    email: emails[index] ?? null,
  }))
  vi.mocked(getGroup).mockResolvedValue(group)
  renderMembers()

  for (const email of emails) {
    expect(await screen.findByText(email)).toBeVisible()
  }
  expect(screen.queryByText('first@example.com')).not.toBeInTheDocument()
  expect(screen.queryByText('owner@example.com')).not.toBeInTheDocument()
  expect(screen.queryByText('second@example.com')).not.toBeInTheDocument()
  await userEvent.click(screen.getByText('se***@example.com'))
  expect(screen.queryByText('선택됨')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '그룹 이름 수정' }),
  ).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: '그룹 탈퇴' })).toBeVisible()
})

it('does not reuse the previous owner response after switching accounts', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: false } },
  })
  const previousGroup = createGroup()
  client.setQueryData(
    groupQueryKeys.detail('group-1', 'owner-id'),
    previousGroup,
  )
  client.setQueryData(['group', 'group-1'], previousGroup)
  client.setQueryData(currentUserQueryKey, {
    id: 'member-first',
    nickname: '같은 닉네임',
    email: 'first@example.com',
  })
  vi.mocked(getGroup).mockResolvedValue({
    ...previousGroup,
    members: previousGroup.members.map((member) => ({
      ...member,
      email: member.email?.replace(/^(.{2})[^@]*@/, '$1***@') ?? null,
    })),
  })

  renderMembers(client)
  expect(screen.queryByText('owner@example.com')).not.toBeInTheDocument()
  expect(await screen.findByText('ow***@example.com')).toBeVisible()
  expect(screen.queryByText('owner@example.com')).not.toBeInTheDocument()
  expect(screen.queryByText('second@example.com')).not.toBeInTheDocument()
  expect(getGroup).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: '그룹 탈퇴' })).toBeVisible()
  client.clear()
})

it('hides cached emails and member actions when the account signs out', async () => {
  const client = renderMembers()
  await screen.findByText('owner@example.com')
  act(() => {
    client.setQueryData(currentUserQueryKey, null)
  })

  expect(await screen.findByRole('link', { name: '로그인' })).toBeVisible()
  expect(screen.queryByText('owner@example.com')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '그룹 탈퇴' }),
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '그룹 이름 수정' }),
  ).not.toBeInTheDocument()
  expect(getGroup).toHaveBeenCalledOnce()
})

it.each([null, ''])(
  'keeps member rows usable when email is %j',
  async (email) => {
    const group = createGroup()
    group.members = group.members.map((member) => ({ ...member, email }))
    vi.mocked(getGroup).mockResolvedValue(group)
    renderMembers()

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('기존 오너')
    expect(screen.queryByText(/@example\.com/)).not.toBeInTheDocument()
    expect(
      screen.queryByText(/null|undefined|User ID:/),
    ).not.toBeInTheDocument()
    const [member] = screen.getAllByText('같은 닉네임')
    if (!member) throw new Error('선택할 멤버를 찾지 못했습니다.')
    await userEvent.click(member)
    expect(
      screen.getByRole('button', { name: "'같은 닉네임' 강퇴하기" }),
    ).toBeEnabled()
  },
)

it.each([
  ['first@example.com', 'member-first'],
  ['second@example.com', 'member-second'],
] as const)(
  'kicks duplicate-named member %s using the selected ID',
  async (email, id) => {
    vi.mocked(kickGroupMember).mockResolvedValue(undefined)
    renderMembers()
    await screen.findByRole('button', { name: '그룹 이름 수정' })
    await selectDuplicateNamedMember(email)
    await userEvent.click(
      screen.getByRole('button', { name: "'같은 닉네임' 강퇴하기" }),
    )

    await waitFor(() => {
      expect(kickGroupMember).toHaveBeenCalledWith('group-1', id)
    })
    expect(transferGroupOwnership).not.toHaveBeenCalled()
  },
)

it('moves the new owner to the top after transfer and updates the current user actions', async () => {
  const group = createGroup()
  group.members = group.members.map((member) => ({
    ...member,
    nickname: member.userId === 'member-second' ? '새 오너' : member.nickname,
  }))
  const updatedGroup = {
    ...group,
    members: group.members.map((member) => ({
      ...member,
      email: member.email?.replace(/^(.{2})[^@]*@/, '$1***@') ?? null,
      role: member.userId === 'member-second' ? 'OWNER' : 'MEMBER',
    })),
  }
  vi.mocked(getGroup)
    .mockResolvedValueOnce(group)
    .mockResolvedValue(updatedGroup)
  vi.mocked(transferGroupOwnership).mockResolvedValue({
    groupId: 'group-1',
    previousOwnerId: 'owner-id',
    newOwnerId: 'member-second',
    message: '소유권이 이전되었습니다.',
  })
  renderMembers()
  await userEvent.click(await screen.findByText('새 오너'))
  await userEvent.click(
    screen.getByRole('button', { name: "'새 오너'에게 소유권 이전" }),
  )

  await screen.findByRole('button', { name: '그룹 탈퇴' })
  expect(transferGroupOwnership).toHaveBeenCalledWith('group-1', {
    newOwnerId: 'member-second',
  })
  const rows = screen.getAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('새 오너')
  expect(rows[0]).toHaveTextContent('se***@example.com')
  expect(screen.queryByText('second@example.com')).not.toBeInTheDocument()
  expect(screen.queryByText('owner@example.com')).not.toBeInTheDocument()
  expect(rows.slice(1).map((row) => row.textContent)).toEqual([
    expect.stringContaining('같은 닉네임'),
    expect.stringContaining('기존 오너'),
  ])
  expect(
    screen.queryByRole('button', { name: '그룹 소유권 이전' }),
  ).not.toBeInTheDocument()
  expect(screen.queryByText('선택됨')).not.toBeInTheDocument()
})

it('discards the owner view even when the refresh after a transfer fails', async () => {
  vi.mocked(getGroup)
    .mockResolvedValueOnce(createGroup())
    .mockRejectedValue(new Error('조회 실패'))
  vi.mocked(transferGroupOwnership).mockResolvedValue({
    groupId: 'group-1',
    previousOwnerId: 'owner-id',
    newOwnerId: 'member-second',
    message: '소유권이 이전되었습니다.',
  })
  const client = renderMembers()
  await selectDuplicateNamedMember('second@example.com')
  await userEvent.click(
    screen.getByRole('button', { name: "'같은 닉네임'에게 소유권 이전" }),
  )

  expect(
    await screen.findByText('멤버 정보를 불러오는 데 실패했습니다.'),
  ).toBeVisible()
  expect(
    client.getQueryData(groupQueryKeys.detail('group-1', 'owner-id')),
  ).toBeUndefined()
  expect(screen.queryByText('second@example.com')).not.toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: '그룹 이름 수정' }),
  ).not.toBeInTheDocument()
})

it('transfers ownership to the selected ID when member nicknames match', async () => {
  vi.mocked(transferGroupOwnership).mockResolvedValue({
    groupId: 'group-1',
    previousOwnerId: 'owner-id',
    newOwnerId: 'member-second',
    message: '소유권이 이전되었습니다.',
  })
  renderMembers()
  await screen.findByRole('button', { name: '그룹 이름 수정' })
  await selectDuplicateNamedMember('second@example.com')
  await userEvent.click(
    screen.getByRole('button', { name: "'같은 닉네임'에게 소유권 이전" }),
  )

  await waitFor(() => {
    expect(transferGroupOwnership).toHaveBeenCalledWith('group-1', {
      newOwnerId: 'member-second',
    })
  })
  expect(kickGroupMember).not.toHaveBeenCalled()
})

it('submits a new group name only once while the request is pending', async () => {
  vi.mocked(updateGroupName).mockImplementation(
    () => new Promise(() => undefined),
  )
  renderMembers()
  await userEvent.click(
    await screen.findByRole('button', { name: '그룹 이름 수정' }),
  )
  const input = screen.getByRole('textbox', { name: '그룹 이름' })
  await userEvent.clear(input)
  await userEvent.type(input, '새 이름{Enter}{Enter}')
  expect(updateGroupName).toHaveBeenCalledOnce()
  expect(input).toBeDisabled()
})

it('translates member controls, confirmations and rename feedback when the locale changes', async () => {
  renderMembers()
  await screen.findByRole('heading', { name: '참여 멤버 목록' })
  act(() => {
    useAppStore.getState().setLocale('en')
  })

  expect(screen.getByRole('heading', { name: 'Group members' })).toBeVisible()
  expect(screen.getByText('3 members')).toBeVisible()
  expect(screen.getByText('Owner', { exact: true })).toBeVisible()
  await selectDuplicateNamedMember('second@example.com')
  expect(screen.getByText('Selected', { exact: true })).toBeVisible()
  vi.mocked(window.confirm).mockReturnValue(false)
  await userEvent.click(
    screen.getByRole('button', { name: "Make '같은 닉네임' owner" }),
  )
  expect(window.confirm).toHaveBeenCalledWith(
    "Transfer group ownership to '같은 닉네임'?\nYou will become a member after the transfer.",
  )

  vi.mocked(updateGroupName).mockResolvedValue({
    groupId: 'group-1',
    name: 'Study $& group',
  })
  await userEvent.click(screen.getByRole('button', { name: 'Rename group' }))
  expect(screen.getByRole('dialog', { name: 'Rename group' })).toBeVisible()
  const input = screen.getByRole('textbox', { name: 'Group name' })
  await userEvent.clear(input)
  await userEvent.type(input, 'Study $& group')
  await userEvent.click(screen.getByRole('button', { name: 'Save name' }))
  await waitFor(() => {
    expect(window.alert).toHaveBeenCalledWith(
      "Group renamed to 'Study $& group'.",
    )
  })
})

it('uses translated action errors instead of raw server text in English', async () => {
  useAppStore.getState().setLocale('en')
  vi.mocked(kickGroupMember).mockRejectedValue(
    new Error('서버에서 반환한 오류'),
  )
  renderMembers()
  await selectDuplicateNamedMember('first@example.com')
  await userEvent.click(
    screen.getByRole('button', { name: "Remove '같은 닉네임'" }),
  )

  expect(window.confirm).toHaveBeenCalledWith(
    "Remove '같은 닉네임' from this group?",
  )
  await waitFor(() => {
    expect(window.alert).toHaveBeenCalledWith(
      'Could not remove the member. Please try again.',
    )
  })
})

it.each([
  ['empty', 'No members yet.'],
  ['error', 'Could not load group members.'],
  ['signed-out', 'Sign in required.'],
] as const)('translates the %s state in English', async (state, expected) => {
  useAppStore.getState().setLocale('en')
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  if (state === 'empty')
    vi.mocked(getGroup).mockResolvedValue({ ...createGroup(), members: [] })
  if (state === 'error')
    vi.mocked(getGroup).mockRejectedValue(new Error('서버 오류'))
  if (state === 'signed-out') client.setQueryData(currentUserQueryKey, null)
  renderMembers(client)

  expect(await screen.findByText(expected)).toBeVisible()
  if (state === 'error')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible()
  if (state === 'signed-out')
    expect(screen.getByRole('link', { name: 'Log in' })).toBeVisible()
})

it('uses the singular member count in English', async () => {
  useAppStore.getState().setLocale('en')
  vi.mocked(getGroup).mockResolvedValue({
    ...createGroup(),
    members: [
      {
        userId: 'owner-id',
        nickname: '기존 오너',
        email: 'owner@example.com',
        role: 'OWNER',
      },
    ],
  })
  renderMembers()
  expect(await screen.findByText('1 member', { exact: true })).toBeVisible()
})

it.each(['{Enter}', ' '])(
  'selects and deselects a member with %s',
  async (key) => {
    renderMembers()
    const rowControl = await screen.findByRole('button', {
      name: /second@example\.com/,
    })
    expect(
      screen.queryByRole('button', { name: /owner@example\.com/ }),
    ).not.toBeInTheDocument()
    rowControl.focus()
    await userEvent.keyboard(key)

    expect(screen.getByText('선택됨', { exact: true })).toBeVisible()
    expect(rowControl.closest('li')).toHaveAttribute('aria-current', 'true')
    expect(
      screen.getByRole('button', { name: "'같은 닉네임' 강퇴하기" }),
    ).toBeEnabled()
    await userEvent.keyboard(key)
    expect(
      screen.queryByText('선택됨', { exact: true }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '그룹 멤버 강퇴' }),
    ).toBeDisabled()
    expect(
      [...screen.getByRole('list').children].every(
        (child) => child.tagName === 'LI',
      ),
    ).toBe(true)
  },
)
