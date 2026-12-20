import { expect, test } from '@playwright/test'

const base = process.env.VITE_API_BASE_URL
if (!base) throw new Error('VITE_API_BASE_URL is required')
const api = (path: string) => base.replace(/\/$/, '') + path
const group = '/groups/state-group'
const list = group + '/practices'
const detail = list + '/one'
const sets = group + '/problem-sets'
const practice = {
  groupId: 'state-group',
  practiceId: 'one',
  title: '첫 연습',
  startDate: '2026-11-01T00:00:00Z',
  endDate: '2026-11-02T00:00:00Z',
  problems: [],
}
const groupData = {
  groupId: 'state-group',
  groupName: '테스트 그룹',
  members: [],
}
const set = {
  problemSetId: 'first',
  name: '첫 문제집',
  problemCount: 0,
  createdAt: '2026-11-01T00:00:00Z',
}
const empty = { page: 0, size: 20, totalCount: 0, hasNext: false, items: [] }

test.skip(
  process.env.E2E_ENABLE_MSW === 'true',
  'Uses route mocks with MSW disabled',
)
test.use({ serviceWorkers: 'block' })

test.beforeEach(async ({ page }) => {
  await page.route(api('/users/me'), (route) =>
    route.fulfill({
      json: { id: 'user', nickname: '사용자', email: 'member@example.com' },
    }),
  )
  await page.route(api('/auth/csrf'), (route) =>
    route.fulfill({ json: { token: 'test', headerName: 'X-XSRF-TOKEN' } }),
  )
  await page.route(api(group), (route) => route.fulfill({ json: groupData }))
  page.on('dialog', async (dialog) => dialog.accept())
})

for (const scenario of [
  {
    path: group + '?tab=practice',
    endpoint: list,
    data: [],
    message: '연습 목록을 불러오지 못했습니다.',
    recovered: '생성된 연습이 없습니다.',
  },
  {
    path: detail,
    endpoint: detail,
    data: practice,
    message: '연습 정보를 불러오지 못했습니다.',
    recovered: practice.title,
  },
  {
    path: group,
    endpoint: group,
    data: groupData,
    message: '그룹 정보를 불러오지 못했습니다.',
    recovered: groupData.groupName,
  },
  {
    path: sets + '/first',
    endpoint: sets + '/first?*',
    data: { ...empty, ...set },
    message: '문제 목록을 불러오지 못했습니다.',
    recovered: set.name,
  },
]) {
  test(`recovers after a failed read of ${scenario.endpoint}`, async ({
    page,
  }) => {
    let failing = true
    await page.route(api(sets + '?*'), (route) =>
      route.fulfill({ json: empty }),
    )
    await page.route(api(scenario.endpoint), (route) =>
      route.fulfill(
        failing ? { status: 500, json: {} } : { json: scenario.data },
      ),
    )
    await page.goto(scenario.path)
    await expect(page.getByRole('alert')).toContainText(scenario.message)
    await expect(
      page.getByText(scenario.recovered, { exact: true }),
    ).toHaveCount(0)
    await expect(page.getByText('총 0문제')).toHaveCount(0)
    await expect(
      page.getByRole('button', { name: '문제 추가', disabled: false }),
    ).toHaveCount(0)
    failing = false
    await page.getByRole('button', { name: '다시 시도' }).click()
    await expect(
      page.getByText(scenario.recovered, { exact: true }),
    ).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })
}

for (const [status, message] of [
  [401, '로그인이 필요한 서비스입니다.'],
  [403, '조회 권한이 없습니다.'],
  [404, '연습을 찾을 수 없습니다.'],
] as const) {
  test(`distinguishes practice detail HTTP ${String(status)}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route(api('/auth/refresh'), (route) =>
      route.fulfill({ status: 401, json: {} }),
    )
    await page.route(api(detail), (route) =>
      route.fulfill({ status, json: {} }),
    )
    await page.goto(detail)
    await expect(page.getByText(message, { exact: true }).first()).toBeVisible()
    await expect(
      page.getByRole('button', { name: '문제 삭제', disabled: false }),
    ).toHaveCount(0)
    if (status === 403) {
      await page.evaluate(async () => {
        const modulePath = '/src/stores/use-app-store.ts'
        const { useAppStore } = (await import(modulePath)) as {
          useAppStore: {
            getState: () => { setLocale: (locale: 'ko' | 'en') => void }
          }
        }
        useAppStore.getState().setLocale('en')
      })

      const alert = page.getByRole('alert')
      await expect(alert).toContainText(
        'You do not have permission to view this content.',
      )
      const retry = alert.getByRole('button', { name: 'Retry' })
      await retry.focus()
      await expect(retry).toBeFocused()
      await expect(retry).toBeInViewport()
    }
    if (status === 401)
      await expect(
        page.getByRole('link', { name: '로그인' }).last(),
      ).toHaveAttribute('href', '/login')
  })
}

test('locks only the practice being deleted and unlocks it on failure', async ({
  page,
}) => {
  let requests = 0
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(api(list), (route) =>
    route.fulfill({
      json: [practice, { ...practice, practiceId: 'two', title: '다른 연습' }],
    }),
  )
  await page.route(api(detail), async (route) => {
    requests++
    await pending
    await route.fulfill({ status: 500, json: {} })
  })
  await page.goto(group + '?tab=practice')
  await page.getByRole('button', { name: '연습 삭제' }).click()
  const remove = (title: string) =>
    page.getByRole('row').filter({ hasText: title }).getByRole('button')
  const button = remove(practice.title)
  await button.click()
  try {
    await expect.poll(() => requests).toBe(1)
    await expect(button).toBeDisabled()
    await button.evaluate((el: HTMLButtonElement) => {
      el.click()
    })
    await expect(remove('다른 연습')).toBeEnabled()
  } finally {
    release()
  }
  await expect(button).toBeEnabled()
  expect(requests).toBe(1)
})

test('returns to the last valid problem set page after deleting its only row', async ({
  page,
}) => {
  let removed = false
  const items = Array.from({ length: 20 }, (_, i) => ({
    ...set,
    name: '문제집 ' + String(i + 1),
    problemSetId: String(i + 1),
  }))
  await page.route(api(sets + '?*'), (route) => {
    const index = Number(
      new URL(route.request().url()).searchParams.get('page'),
    )
    return route.fulfill({
      json: {
        ...empty,
        page: index,
        items: index === 0 ? items : removed ? [] : [set],
        totalCount: removed ? 20 : 21,
        hasNext: !removed && index === 0,
      },
    })
  })
  await page.route(api(sets + '/first'), (route) => {
    removed = true
    return route.fulfill({ status: 204 })
  })
  await page.goto(group)
  await page
    .getByRole('button', { name: '2 페이지로 이동', exact: true })
    .click()
  await expect(page.getByText(set.name, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '삭제', exact: true }).click()
  await expect(page.getByText('문제집 1', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(20)
  await expect(
    page.getByRole('button', { name: '2 페이지로 이동', exact: true }),
  ).toHaveCount(0)
})

test('shows the empty state when the last problem set is deleted', async ({
  page,
}) => {
  let removed = false
  await page.route(api(sets + '?*'), (route) =>
    route.fulfill({
      json: removed ? empty : { ...empty, totalCount: 1, items: [set] },
    }),
  )
  await page.route(api(sets + '/first'), (route) => {
    removed = true
    return route.fulfill({ status: 204 })
  })
  await page.goto(group)
  await page.getByRole('button', { name: '삭제', exact: true }).click()
  await expect(page.getByText('등록된 문제집이 없습니다.')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '문제집 생성' })).toBeEnabled()
})
