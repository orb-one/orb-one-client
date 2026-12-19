import { setupServer } from 'msw/node'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest'

import type { GroupDetailResponse } from '@/lib/api/groups'
import * as authSession from '@/mocks/auth-session'
import { mockGroupDetails, mockGroupSummaryList } from '@/mocks/groups'
import { groupHandlers } from '@/mocks/groups-handlers'

const server = setupServer(...groupHandlers)
const base = window.location.origin
const groupId = 'email-test-group'
const owner = { id: 'owner-id', nickname: '소유자', email: 'owner@example.com' }
const createdGroupIds: string[] = []

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' })
})

beforeEach(() => {
  vi.spyOn(authSession, 'getCurrentMockUser').mockReturnValue(owner)
  mockGroupDetails[groupId] = {
    groupId,
    groupName: '이메일 테스트 그룹',
    members: [
      {
        userId: 'owner-id',
        nickname: '소유자',
        email: owner.email,
        role: 'OWNER',
      },
      {
        userId: 'member-id',
        nickname: '멤버',
        email: 'member@example.com',
        role: 'MEMBER',
      },
      {
        userId: 'short-email-id',
        nickname: '짧은 이메일',
        email: 'm@example.com',
        role: 'MEMBER',
      },
      { userId: 'legacy-id', nickname: '이전 응답', role: 'MEMBER' },
      {
        userId: 'null-email-id',
        nickname: '이메일 없음',
        email: null,
        role: 'MEMBER',
      },
    ],
  }
})

afterEach(() => {
  for (const id of [groupId, ...createdGroupIds.splice(0)]) {
    Reflect.deleteProperty(mockGroupDetails, id)
    const index = mockGroupSummaryList.findIndex(
      (group) => group.groupId === id,
    )
    if (index !== -1) mockGroupSummaryList.splice(index, 1)
  }
  vi.restoreAllMocks()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})

async function getGroup(id = groupId): Promise<GroupDetailResponse> {
  const response = await fetch(`${base}/groups/${id}`)
  expect(response.status).toBe(200)
  return response.json() as Promise<GroupDetailResponse>
}

it('returns full emails to the group owner', async () => {
  expect(await getGroup()).toEqual(mockGroupDetails[groupId])
})

it('masks member responses without changing the stored emails or missing values', async () => {
  vi.mocked(authSession.getCurrentMockUser).mockReturnValue({
    id: 'member-id',
    nickname: '멤버',
    email: 'member@example.com',
  })
  const storedGroup = structuredClone(mockGroupDetails[groupId])

  const group = await getGroup()
  expect(group.members.map((member) => member.email)).toEqual([
    'ow***@example.com',
    'me***@example.com',
    'm***@example.com',
    undefined,
    null,
  ])
  expect(mockGroupDetails[groupId]).toEqual(storedGroup)

  vi.mocked(authSession.getCurrentMockUser).mockReturnValue(owner)
  expect(await getGroup()).toEqual(storedGroup)
})

it('returns masked emails to the previous owner after transferring ownership', async () => {
  const response = await fetch(`${base}/groups/${groupId}/owner`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ newOwnerId: 'member-id' }),
  })
  expect(response.status).toBe(200)

  const group = await getGroup()
  expect(group.members[0]).toMatchObject({
    role: 'MEMBER',
    email: 'ow***@example.com',
  })
  expect(group.members[1]).toMatchObject({
    role: 'OWNER',
    email: 'me***@example.com',
  })
})

it('includes the creator email and returns it in the owner view of a new group', async () => {
  const response = await fetch(`${base}/groups`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '새 그룹' }),
  })
  expect(response.status).toBe(201)
  const created = (await response.json()) as {
    groupId: string
    ownerId: string
  }
  createdGroupIds.push(created.groupId)
  expect(created.ownerId).toBe(owner.id)

  const group = await getGroup(created.groupId)
  expect(group.members).toEqual([
    expect.objectContaining({
      userId: owner.id,
      email: owner.email,
      role: 'OWNER',
    }),
  ])
})
