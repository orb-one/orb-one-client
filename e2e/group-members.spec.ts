import { expect, test } from '@playwright/test'

const apiBaseUrl = process.env.VITE_API_BASE_URL
if (!apiBaseUrl) throw new Error('VITE_API_BASE_URL is required')
const apiUrl = (path: string) =>
  new URL(path.replace(/^\/+/, ''), `${apiBaseUrl.replace(/\/$/, '')}/`).href
const groupPath = '/groups/member-order-group'

test.skip(
  process.env.E2E_ENABLE_MSW === 'true',
  'Uses route mocks with MSW disabled',
)
test.use({ serviceWorkers: 'block' })

for (const width of [320, 1280]) {
  test(`translates the member screen and confirmation in English at ${String(width)}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    await page.route(apiUrl('/users/me'), (route) =>
      route.fulfill({
        json: {
          id: 'group-owner',
          nickname: 'Owner',
          email: 'owner@example.com',
        },
      }),
    )
    await page.route(apiUrl(groupPath), (route) =>
      route.fulfill({
        json: {
          groupId: 'member-order-group',
          groupName: 'International study group',
          members: [
            {
              userId: 'group-owner',
              nickname: 'Owner',
              email: 'owner@example.com',
              role: 'OWNER',
            },
            {
              userId: 'group-member',
              nickname: 'Same nickname',
              email: 'member@example.com',
              role: 'MEMBER',
            },
          ],
        },
      }),
    )
    await page.goto(`${groupPath}?tab=members`)
    await expect(
      page.getByTestId('group-tab-content').getByRole('listitem'),
    ).toHaveCount(2)
    await page.evaluate(async () => {
      const modulePath = '/src/stores/use-app-store.ts'
      const { useAppStore } = (await import(modulePath)) as {
        useAppStore: {
          getState: () => { setLocale: (locale: 'ko' | 'en') => void }
        }
      }
      useAppStore.getState().setLocale('en')
    })

    const content = page.getByTestId('group-tab-content')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(
      page.getByRole('link', { name: 'Back to groups' }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: 'Members', exact: true }),
    ).toBeVisible()
    await expect(
      content.getByRole('heading', { name: 'Group members' }),
    ).toBeVisible()
    await expect(content.getByText('2 members', { exact: true })).toBeVisible()
    await content.getByRole('listitem').nth(1).click()
    await expect(content.getByText('Selected', { exact: true })).toBeVisible()
    let confirmation = ''
    page.on('dialog', async (dialog) => {
      confirmation = dialog.message()
      await dialog.dismiss()
    })
    await page
      .getByRole('button', { name: "Make 'Same nickname' owner" })
      .click()
    expect(confirmation).toBe(
      "Transfer group ownership to 'Same nickname'?\nYou will become a member after the transfer.",
    )
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1)
    await page.screenshot({
      path: testInfo.outputPath('members-english.png'),
      fullPage: true,
    })
  })
}

const members = [
  {
    userId: 'group-owner',
    nickname: '소유자',
    email: 'owner@example.com',
    role: 'OWNER',
  },
  {
    userId: 'member-id',
    nickname: '멤버',
    email: 'member@example.com',
    role: 'MEMBER',
  },
]

for (const reuseAccount of [false, true]) {
  test(`does not reuse full emails after logout and ${reuseAccount ? 'same-account' : 'different-account'} login`, async ({
    page,
    context,
  }) => {
    let signedIn = true
    let loggedInAgain = false
    let signedOutUserRequests = 0
    let releaseMemberResponse: () => void = () => undefined
    const memberResponse = new Promise<void>((resolve) => {
      releaseMemberResponse = resolve
    })
    await context.route(
      'https://challenges.cloudflare.com/turnstile/v0/api.js*',
      (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: `window.turnstile = {
        render(_container, options) { setTimeout(() => options.callback('test-captcha-token'), 0); return 'test-widget'; },
        remove() {}, reset() {}, getResponse() { return 'test-captcha-token'; }
      };
      const onload = new URL(document.currentScript.src).searchParams.get('onload');
      if (onload && window[onload]) window[onload]();`,
        }),
    )
    await context.route(apiUrl('/auth/csrf'), (route) =>
      route.fulfill({
        json: { token: 'member-csrf', headerName: 'X-XSRF-TOKEN' },
      }),
    )
    await context.route(apiUrl('/users/me'), (route) => {
      if (!signedIn) {
        signedOutUserRequests++
        return route.fulfill({ status: 401, json: { message: 'Unauthorized' } })
      }
      return route.fulfill({
        json:
          loggedInAgain && !reuseAccount
            ? { id: 'member-id', nickname: '멤버', email: 'member@example.com' }
            : {
                id: 'group-owner',
                nickname: '소유자',
                email: 'owner@example.com',
              },
      })
    })
    await context.route(`${apiUrl(groupPath)}/problem-sets?*`, (route) =>
      route.fulfill({
        json: { items: [], page: 0, size: 20, totalCount: 0, hasNext: false },
      }),
    )
    await context.route(apiUrl('/auth/logout'), (route) => {
      signedIn = false
      return route.fulfill({ json: { message: 'Logout successful' } })
    })
    await context.route(apiUrl('/auth/login'), (route) => {
      signedIn = true
      loggedInAgain = true
      return route.fulfill({ json: { message: 'Login successful' } })
    })
    await context.route(apiUrl(groupPath), async (route) => {
      if (loggedInAgain) await memberResponse
      await route.fulfill({
        json: {
          groupId: 'member-order-group',
          groupName: '계정 전환 검증',
          members: loggedInAgain
            ? members.map((member) => ({
                ...member,
                email: member.email.replace(/^(.{2})[^@]*@/, '$1***@'),
                role: reuseAccount
                  ? member.userId === 'member-id'
                    ? 'OWNER'
                    : 'MEMBER'
                  : member.role,
              }))
            : members,
        },
      })
    })

    await page.goto(`${groupPath}?tab=members`)
    const content = page.getByTestId('group-tab-content')
    await expect(
      content.getByText('owner@example.com', { exact: true }),
    ).toBeVisible()
    const otherTab = await context.newPage()
    await otherTab.goto(reuseAccount ? groupPath : `${groupPath}?tab=members`)
    const otherContent = otherTab.getByTestId('group-tab-content')
    await expect(
      otherTab.getByRole('heading', { name: '계정 전환 검증' }),
    ).toBeVisible()
    if (!reuseAccount) {
      await expect(otherContent.getByText('member@example.com')).toBeVisible()
    }
    await page.evaluate(() => {
      document.documentElement.dataset.groupCacheCheck = 'same-document'
    })
    await page.getByRole('button', { name: '로그아웃', exact: true }).click()
    await expect(page).toHaveURL('/')
    if (reuseAccount) {
      await expect(
        otherTab
          .getByRole('navigation')
          .getByRole('link', { name: '로그인', exact: true }),
      ).toBeVisible()
      await otherTab.getByRole('button', { name: '멤버', exact: true }).click()
    }
    await expect(otherContent).toContainText('로그인이 필요한 서비스입니다.')
    await expect(otherContent.getByRole('listitem')).toHaveCount(0)
    await expect(
      otherContent.getByRole('button', { name: '그룹 이름 수정' }),
    ).toHaveCount(0)
    await page.goBack()
    await expect(content).toContainText('로그인이 필요한 서비스입니다.')
    await expect(content.getByRole('listitem')).toHaveCount(0)
    await expect(content).not.toContainText('owner@example.com')
    expect(signedOutUserRequests).toBe(0)
    await content.getByRole('link', { name: '로그인', exact: true }).click()
    await page
      .getByLabel('이메일', { exact: true })
      .fill(reuseAccount ? 'owner@example.com' : 'member@example.com')
    await page.getByLabel('비밀번호', { exact: true }).fill('password123!')
    const otherGroupRequest = otherTab.waitForRequest(apiUrl(groupPath))
    await page
      .locator('form')
      .getByRole('button', { name: '로그인', exact: true })
      .click()
    await expect(page).toHaveURL('/')
    await page.goBack()
    await expect(page).toHaveURL(/\/login$/)
    const newGroupRequest = page.waitForRequest(apiUrl(groupPath))
    await page.goBack()
    await Promise.all([newGroupRequest, otherGroupRequest])
    await expect(otherContent.getByRole('listitem')).toHaveCount(0)
    await expect(otherContent).not.toContainText('member@example.com')
    await expect(content.getByRole('listitem')).toHaveCount(0)
    await expect(content).not.toContainText('owner@example.com')
    await expect(content).not.toContainText('member@example.com')
    releaseMemberResponse()
    await expect(otherContent.getByText('me***@example.com')).toBeVisible()
    await expect(otherContent).not.toContainText('owner@example.com')
    await expect(
      content.getByText('ow***@example.com', { exact: true }),
    ).toBeVisible()
    await expect(
      content.getByText('me***@example.com', { exact: true }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: '그룹 이름 수정' }),
    ).toHaveCount(0)
    await expect(page.locator('html')).toHaveAttribute(
      'data-group-cache-check',
      'same-document',
    )
  })
}

test('clears full emails in both tabs when transferring ownership from an uppercase UUID URL', async ({
  page,
  context,
}) => {
  const groupId = '127bc576-78c5-4681-b51d-7b1674bfa5e9'
  const transferPath = `/groups/${groupId.toUpperCase()}`
  const canonicalPath = `/groups/${groupId}`
  let transferred = false
  let releaseResponse: () => void = () => undefined
  const pending = new Promise<void>((resolve) => {
    releaseResponse = resolve
  })
  await context.route(apiUrl('/users/me'), (route) =>
    route.fulfill({
      json: {
        id: 'group-owner',
        nickname: '소유자',
        email: 'owner@example.com',
      },
    }),
  )
  await context.route(apiUrl('/auth/csrf'), (route) =>
    route.fulfill({
      json: { token: 'member-csrf', headerName: 'X-XSRF-TOKEN' },
    }),
  )
  const detailUrls = [apiUrl(transferPath), apiUrl(canonicalPath)]
  await context.route(
    (url) => detailUrls.includes(url.href),
    async (route) => {
      if (transferred) await pending
      await route.fulfill({
        json: {
          groupId,
          groupName: '권한 전환 검증',
          members: transferred
            ? members.map((member) => ({
                ...member,
                role: member.userId === 'member-id' ? 'OWNER' : 'MEMBER',
                email: member.email.replace(/^(.{2})[^@]*@/, '$1***@'),
              }))
            : members,
        },
      })
    },
  )
  await context.route(apiUrl(`${transferPath}/owner`), (route) => {
    transferred = true
    return route.fulfill({
      json: {
        groupId,
        previousOwnerId: 'group-owner',
        newOwnerId: 'member-id',
        message: 'ok',
      },
    })
  })
  const tabs = [page, await context.newPage()]
  for (const tab of tabs) {
    const path = tab === page ? transferPath : canonicalPath
    await tab.goto(`${path}?tab=members`)
    await tab.getByText('member@example.com').click()
    await expect(tab.getByText('선택됨')).toBeVisible()
  }

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: "'멤버'에게 소유권 이전" }).click()
  for (const tab of tabs) {
    const content = tab.getByTestId('group-tab-content')
    await expect(
      content.getByRole('status', { name: '멤버 정보를 불러오는 중' }),
    ).toBeVisible()
    await expect(content.getByRole('listitem')).toHaveCount(0)
    await expect(
      content.getByRole('button', { name: '그룹 이름 수정' }),
    ).toHaveCount(0)
  }
  releaseResponse()
  for (const tab of tabs) {
    await expect(tab.getByText('me***@example.com')).toBeVisible()
    await expect(tab.getByText('member@example.com')).toHaveCount(0)
    await expect(tab.getByText('선택됨')).toHaveCount(0)
  }
})

for (const width of [320, 390, 1280]) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`keeps the owner first and hides member IDs at ${String(width)}px in ${colorScheme}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 })
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      const members = [
        {
          userId: 'member-before',
          nickname: '첫 번째 멤버',
          email: `${'long-email'.repeat(6)}@${'example'.repeat(6)}.com`,
          role: 'MEMBER',
        },
        {
          userId: 'group-owner',
          nickname: '그룹 오너',
          email: 'owner@example.com',
          role: 'OWNER',
        },
        {
          userId: 'member-after',
          nickname: '두 번째 멤버',
          email: 'second@example.com',
          role: 'MEMBER',
        },
      ] as const
      await page.route(apiUrl('/users/me'), (route) =>
        route.fulfill({
          json: {
            id: 'group-owner',
            nickname: '그룹 오너',
            email: 'owner@example.com',
          },
        }),
      )
      await page.route(apiUrl('/auth/csrf'), (route) =>
        route.fulfill({
          json: { token: 'member-csrf', headerName: 'X-XSRF-TOKEN' },
        }),
      )
      await page.route(apiUrl(groupPath), (route) =>
        route.fulfill({
          json: {
            groupId: 'member-order-group',
            groupName: '멤버 목록 검증',
            members,
          },
        }),
      )
      await page.goto(`${groupPath}?tab=members`)
      const content = page.getByTestId('group-tab-content')
      const rows = content.getByRole('listitem')
      await expect(rows).toHaveCount(3)
      await expect(rows.nth(0)).toContainText('그룹 오너')
      await expect(rows.nth(1)).toContainText('첫 번째 멤버')
      await expect(rows.nth(2)).toContainText('두 번째 멤버')
      await expect(content).not.toContainText('User ID:')
      for (const member of members) {
        await expect(content).not.toContainText(member.userId)
        await expect(
          content.getByText(member.email, { exact: true }),
        ).toBeVisible()
      }
      await expect(rows.nth(0)).toContainText('owner@example.com')
      await expect(rows.nth(1)).toContainText(members[0].email)
      await expect(rows.nth(2)).toContainText('second@example.com')
      const longEmail = rows.nth(1).getByText(members[0].email, { exact: true })
      expect(
        await longEmail.evaluate(
          (element) => element.scrollWidth - element.clientWidth,
        ),
      ).toBeLessThanOrEqual(1)
      await expect(
        rows.nth(0).getByText('소유자', { exact: true }),
      ).toBeVisible()
      await expect(
        page.getByRole('button', { name: '그룹 소유권 이전', exact: true }),
      ).toBeDisabled()
      await rows.nth(2).click()
      await expect(
        rows.nth(2).getByText('선택됨', { exact: true }),
      ).toBeVisible()
      const transfer = page.getByRole('button', {
        name: "'두 번째 멤버'에게 소유권 이전",
      })
      const kick = page.getByRole('button', {
        name: "'두 번째 멤버' 강퇴하기",
      })
      await expect(transfer).toBeEnabled()
      await expect(kick).toBeEnabled()
      const confirmations: string[] = []
      page.on('dialog', async (dialog) => {
        confirmations.push(dialog.message())
        await dialog.dismiss()
      })
      await transfer.click()
      await kick.click()
      expect(confirmations).toHaveLength(2)
      for (const confirmation of confirmations)
        expect(confirmation).toContain("'두 번째 멤버'")
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1)
      await page.screenshot({
        path: testInfo.outputPath('members.png'),
        fullPage: true,
      })
      await rows.nth(2).click()
      await expect(content.getByText('선택됨', { exact: true })).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: '그룹 소유권 이전', exact: true }),
      ).toBeDisabled()
    })
  }
}

for (const width of [320, 1280]) {
  for (const emailMode of ['masked', 'missing'] as const) {
    test(`shows ${emailMode} emails safely to a member at ${String(width)}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      const members = [
        {
          userId: 'group-owner',
          nickname: '그룹 오너',
          role: 'OWNER',
          email: emailMode === 'masked' ? 'ow***@example.com' : null,
        },
        {
          userId: 'member-before',
          nickname: '같은 닉네임',
          role: 'MEMBER',
          ...(emailMode === 'masked' ? { email: 'fi***@example.com' } : {}),
        },
        {
          userId: 'member-after',
          nickname: '같은 닉네임',
          role: 'MEMBER',
          ...(emailMode === 'masked' ? { email: 'se***@example.com' } : {}),
        },
      ]
      await page.route(apiUrl('/users/me'), (route) =>
        route.fulfill({
          json: {
            id: 'member-before',
            nickname: '같은 닉네임',
            email: 'first@example.com',
          },
        }),
      )
      await page.route(apiUrl(groupPath), (route) =>
        route.fulfill({
          json: {
            groupId: 'member-order-group',
            groupName: '멤버 목록 검증',
            members,
          },
        }),
      )
      await page.goto(`${groupPath}?tab=members`)
      const content = page.getByTestId('group-tab-content')
      const rows = content.getByRole('listitem')
      await expect(rows).toHaveCount(3)
      await expect(rows.nth(0)).toContainText('그룹 오너')
      await expect(rows.nth(1)).toContainText('같은 닉네임')
      await expect(rows.nth(2)).toContainText('같은 닉네임')
      if (emailMode === 'masked') {
        await expect(
          rows.nth(0).getByText('ow***@example.com', { exact: true }),
        ).toBeVisible()
        await expect(
          rows.nth(1).getByText('fi***@example.com', { exact: true }),
        ).toBeVisible()
        await expect(
          rows.nth(2).getByText('se***@example.com', { exact: true }),
        ).toBeVisible()
      } else {
        await expect(content).not.toContainText('@')
        await expect(content).not.toContainText('undefined')
        await expect(content).not.toContainText('null')
      }
      for (const member of members)
        await expect(content).not.toContainText(member.userId)
      await expect(content).not.toContainText('owner@example.com')
      await expect(content).not.toContainText('first@example.com')
      await expect(
        page.getByRole('button', { name: '그룹 이름 수정' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: '그룹 탈퇴' }),
      ).toBeVisible()
      await rows.nth(2).click()
      await expect(content.getByText('선택됨', { exact: true })).toHaveCount(0)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1)
    })
  }
}
