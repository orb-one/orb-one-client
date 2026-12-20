import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { Section } from '@astryxdesign/core/Section'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { VStack } from '@astryxdesign/core/VStack'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { BookOpen, Dumbbell, Users } from 'lucide-react'

import { GroupQueryError } from '@/components/groups/group-query-error'
import { PageBackLink } from '@/components/navigation/page-back-link'
import { currentUserQueryOptions } from '@/lib/auth/auth-queries'
import { groupQueryOptions } from '@/lib/groups/group-queries'
import { useTranslations } from '@/lib/i18n/use-translations'

import { MemberTab } from './-components/MemberTab'
import { ProblemSetTab } from './-components/ProblemSetTab'
import { PracticeTab } from './-components/PracticeTab'

export const Route = createFileRoute('/groups_/$groupId')({
  validateSearch: normalizeGroupDetailSearch,
  component: GroupDetailPage,
})

type TabType = 'problem-sets' | 'practice' | 'members'

export function normalizeGroupDetailSearch(search: Record<string, unknown>): {
  tab?: TabType
} {
  return search.tab === 'problem-sets' ||
    search.tab === 'practice' ||
    search.tab === 'members'
    ? { tab: search.tab }
    : {}
}

export function GroupDetailPage() {
  const copy = useTranslations().groups.detail
  const { groupId } = Route.useParams()
  const { tab } = Route.useSearch()
  const navigate = useNavigate()
  const activeTab = tab ?? 'problem-sets'

  function selectTab(nextTab: TabType) {
    void navigate({
      to: '/groups/$groupId',
      params: { groupId },
      search: { tab: nextTab },
    })
  }

  // 인증 사용자에 맞는 그룹 정보를 조회한다.
  const currentUserQuery = useQuery(currentUserQueryOptions())
  const groupQuery = useQuery(
    groupQueryOptions(groupId, currentUserQuery.data?.id),
  )

  const groupFallback =
    currentUserQuery.isError ||
    currentUserQuery.data === null ||
    groupQuery.isError ? (
      <GroupQueryError
        resource="group"
        signedOut={currentUserQuery.data === null}
        error={currentUserQuery.error ?? groupQuery.error}
        onRetry={() =>
          void (currentUserQuery.isError
            ? currentUserQuery.refetch()
            : groupQuery.refetch())
        }
      />
    ) : activeTab !== 'members' &&
      (currentUserQuery.isPending || groupQuery.isPending) ? (
      <Skeleton width="100%" height={48} />
    ) : null

  return (
    <Center width="100%">
      <VStack
        width="100%"
        className="max-w-5xl"
        gap={6}
        paddingInline={4}
        paddingBlock={10}
      >
        {/* 메인 헤더 */}
        <VStack width="100%" gap={8}>
          <VStack width="100%" gap={2}>
            <PageBackLink href="/groups" label={copy.backToGroups} />
            <VStack width="100%" hAlign="center" gap={1}>
              {/* 로딩 중에는 Skeleton을 표시하여 깜빡임 방지 */}
              {currentUserQuery.isPending || groupQuery.isLoading ? (
                <Skeleton width="40%" height="var(--spacing-9)" />
              ) : (
                <Heading level={1}>
                  {groupQuery.isError
                    ? copy.title
                    : (groupQuery.data?.name ?? copy.title)}
                </Heading>
              )}
            </VStack>
          </VStack>

          {/* 탭 버튼 */}
          <HStack hAlign="center" gap={2} wrap="wrap">
            <Button
              label={copy.problemSets}
              size="sm"
              variant={activeTab === 'problem-sets' ? 'primary' : 'secondary'}
              icon={<Icon icon={BookOpen} size="sm" />}
              onClick={() => {
                selectTab('problem-sets')
              }}
            />
            <Button
              label={copy.practices}
              size="sm"
              variant={activeTab === 'practice' ? 'primary' : 'secondary'}
              icon={<Icon icon={Dumbbell} size="sm" />}
              onClick={() => {
                selectTab('practice')
              }}
            />
            <Button
              label={copy.members}
              size="sm"
              variant={activeTab === 'members' ? 'primary' : 'secondary'}
              icon={<Icon icon={Users} size="sm" />}
              onClick={() => {
                selectTab('members')
              }}
            />
          </HStack>

          {/* 탭 메인 컨테이너 */}
          <Section
            data-testid="group-tab-content"
            width="100%"
            padding={6}
            dividers={['top', 'bottom', 'start', 'end']}
            className="rounded-lg"
          >
            <VStack width="100%" gap={6}>
              {activeTab === 'practice' ? (
                <PracticeTab
                  key={groupId}
                  groupId={groupId}
                  fallback={groupFallback}
                />
              ) : (
                (groupFallback ??
                (activeTab === 'members' ? (
                  <MemberTab
                    key={currentUserQuery.data?.id}
                    groupId={groupId}
                  />
                ) : (
                  <ProblemSetTab key={groupId} groupId={groupId} />
                )))
              )}
            </VStack>
          </Section>
        </VStack>
      </VStack>
    </Center>
  )
}
