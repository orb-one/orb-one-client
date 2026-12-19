import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { getGroup } from '@/lib/api/groups'

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8080')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it.each(['member@example.com', 'me***@example.com'])(
  'preserves the email display value returned by the server: %s',
  async (email) => {
    const member = {
      userId: 'member-id',
      nickname: '같은 닉네임',
      email,
      role: 'MEMBER',
    }
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          groupId: 'group/id',
          groupName: '그룹',
          members: [member],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getGroup('group/id')).resolves.toEqual({
      groupId: 'group/id',
      name: '그룹',
      members: [member],
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:8080/groups/group%2Fid',
      expect.objectContaining({ credentials: 'include' }),
    )
  },
)

it('normalizes missing and null member emails without changing member IDs or order', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          groupId: 'group-1',
          groupName: '그룹',
          members: [
            { userId: 'member-id', nickname: '멤버', role: 'MEMBER' },
            {
              userId: 'owner-id',
              nickname: '소유자',
              email: null,
              role: 'OWNER',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ),
  )

  await expect(getGroup('group-1')).resolves.toEqual({
    groupId: 'group-1',
    name: '그룹',
    members: [
      { userId: 'member-id', nickname: '멤버', email: null, role: 'MEMBER' },
      { userId: 'owner-id', nickname: '소유자', email: null, role: 'OWNER' },
    ],
  })
})

it('passes the query cancellation signal to the HTTP request', async () => {
  const controller = new AbortController()
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(
        JSON.stringify({ groupId: 'group-1', groupName: '그룹', members: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )
  vi.stubGlobal('fetch', fetchMock)

  await getGroup('group-1', controller.signal)

  expect(fetchMock).toHaveBeenCalledWith(
    'http://localhost:8080/groups/group-1',
    expect.objectContaining({ signal: controller.signal }),
  )
})
