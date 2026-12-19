import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Center } from '@astryxdesign/core/Center'
import { Dialog } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { List, ListItem } from '@astryxdesign/core/List'
import { Pagination } from '@astryxdesign/core/Pagination'
import { Section } from '@astryxdesign/core/Section'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { VisuallyHidden } from '@astryxdesign/core/VisuallyHidden'
import { VStack } from '@astryxdesign/core/VStack'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Calendar, Layers, Plus, UserCheck, Users } from 'lucide-react'
import { useState } from 'react'

import { AuthSessionExpiredError } from '@/lib/api/client'
import { createGroup, getGroups, joinGroup } from '@/lib/api/groups'
import type { GroupSummary } from '@/lib/api/groups'
import { currentUserQueryOptions } from '@/lib/auth/auth-queries'
import { getAuthErrorMessage } from '@/lib/auth/auth-errors'
import { groupQueryOptions } from '@/lib/groups/group-queries'
import { useI18n } from '@/lib/i18n/use-translations'

export const Route = createFileRoute('/groups')({
  component: GroupListPage,
})

export function GroupListPage() {
  const { locale, t } = useI18n()
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  // 1. 상태 관리
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 20

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [isCheckingGroupId, setIsCheckingGroupId] = useState<string | null>(
    null,
  )

  // i18n 다국어 문구
  const copy = t.groups

  // 2. 그룹 목록 조회 Query -> GET /groups?page=0&size=20
  const groupsQuery = useQuery({
    queryKey: ['groups', currentPage, pageSize],
    queryFn: () => getGroups({ page: currentPage - 1, size: pageSize }),
    placeholderData: (previousData) => previousData,
  })

  const groups = groupsQuery.data?.items ?? []
  const totalPages = groupsQuery.data?.totalPages ?? 1

  // 3. 그룹 가입 POST /groups/{groupId}/members
  const joinGroupMutation = useMutation({
    mutationFn: (groupId: string) => joinGroup(groupId),
    onSuccess: () => {
      alert(copy.joinSuccess)
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.joinError))
    },
  })

  // 4. 그룹 생성 POST /groups
  const createGroupMutation = useMutation({
    mutationFn: (name: string) => createGroup({ name }),
    onSuccess: () => {
      alert(copy.createSuccess)
      handleCloseCreateModal()
      setCurrentPage(1)
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.createError))
    },
  })

  const isAuthRequired = groupsQuery.error instanceof AuthSessionExpiredError

  // 그룹 생성 팝업 열기/닫기
  function handleOpenCreateModal() {
    setNewGroupName('')
    setIsCreateModalOpen(true)
  }

  function handleCloseCreateModal() {
    setNewGroupName('')
    setIsCreateModalOpen(false)
  }

  // 그룹 생성 제출
  function handleSubmitCreateGroup() {
    const trimmedName = newGroupName.trim()
    if (!trimmedName) {
      alert(copy.nameRequired)
      return
    }
    createGroupMutation.mutate(trimmedName)
  }

  // 행(Row) 클릭 시 상세 페이지 이동
  async function handleRowClick(group: GroupSummary) {
    if (!group.isMember) {
      alert(copy.membershipRequired)
      return
    }

    try {
      setIsCheckingGroupId(group.groupId)

      // 그룹 상세 정보 및 접근 권한 사전 검증
      const currentUser = await queryClient.fetchQuery(
        currentUserQueryOptions(),
      )
      if (!currentUser) throw new AuthSessionExpiredError()
      await queryClient.fetchQuery({
        ...groupQueryOptions(group.groupId, currentUser.id),
        staleTime: 0,
      })

      // 성공 시 상세 페이지로 이동
      void navigate({
        to: '/groups/$groupId',
        params: { groupId: group.groupId },
      })
    } catch {
      alert(copy.accessError)
    } finally {
      setIsCheckingGroupId(null)
    }
  }

  return (
    <Center width="100%">
      <VStack
        width="100%"
        className="max-w-5xl"
        gap={6}
        paddingInline={4}
        paddingBlock={10}
      >
        {/* 1. 헤더 & 액션 버튼 영역 */}
        <HStack width="100%" hAlign="between" vAlign="end" wrap="wrap" gap={4}>
          <VStack gap={2} className="max-w-2xl">
            <Text type="supporting" color="secondary">
              {copy.eyebrow}
            </Text>
            <Heading level={1}>{copy.title}</Heading>
            <Text type="body" color="secondary">
              {copy.emptyDescription}
            </Text>
          </VStack>

          <HStack gap={3}>
            <Button
              label={copy.createGroup}
              size="sm"
              variant="primary"
              icon={<Icon icon={Plus} size="sm" />}
              onClick={handleOpenCreateModal}
            />
          </HStack>
        </HStack>

        {/* 2. 조건부 상태 렌더링 */}
        {groupsQuery.isPending ? (
          <GroupListSkeleton label={copy.loading} />
        ) : groupsQuery.isError ? (
          <Banner
            role={isAuthRequired ? 'status' : 'alert'}
            status={isAuthRequired ? 'info' : 'error'}
            title={isAuthRequired ? copy.authRequired : copy.loadError}
            endContent={
              isAuthRequired ? (
                <Button
                  label={copy.login}
                  href="/login"
                  size="sm"
                  variant="secondary"
                />
              ) : (
                <Button
                  label={copy.retry}
                  size="sm"
                  variant="secondary"
                  onClick={() => void groupsQuery.refetch()}
                />
              )
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState
            title={copy.emptyTitle}
            description={copy.emptyDescription}
            icon={<Icon icon={Layers} size="lg" color="secondary" />}
            headingLevel={2}
          />
        ) : (
          /* 3. 데이터 목록 및 Pagination 컴포넌트 */
          <VStack width="100%" gap={6}>
            <Section width="100%" padding={0} dividers={['bottom']}>
              <List density="balanced" hasDividers>
                {groups.map((group) => {
                  const isChecking = isCheckingGroupId === group.groupId
                  const isJoiningThis =
                    joinGroupMutation.isPending &&
                    joinGroupMutation.variables === group.groupId

                  return (
                    <ListItem
                      key={group.groupId}
                      label={group.name}
                      onClick={() => {
                        void handleRowClick(group)
                      }}
                      isDisabled={isChecking}
                      aria-busy={isChecking}
                      aria-description={
                        group.isMember ? copy.openHint : copy.joinHint
                      }
                      startContent={
                        <Icon icon={Layers} size="sm" color="secondary" />
                      }
                      description={<GroupListMetadata group={group} />}
                      endContent={
                        group.isMember ? null : (
                          <Button
                            label={
                              isJoiningThis ? copy.joining : copy.joinGroup
                            }
                            size="sm"
                            variant="secondary"
                            isDisabled={joinGroupMutation.isPending}
                            icon={<Icon icon={UserCheck} size="sm" />}
                            onClick={(e) => {
                              e.stopPropagation()
                              joinGroupMutation.mutate(group.groupId)
                            }}
                          />
                        )
                      }
                    />
                  )
                })}
              </List>
            </Section>

            {/* 4. Pagination 컴포넌트 */}
            <HStack hAlign="center" width="100%">
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                isDisabled={groupsQuery.isFetching}
                onChange={(page: number) => {
                  setCurrentPage(page)
                }}
              />
            </HStack>
          </VStack>
        )}

        {/* 5. 그룹 생성 모달 */}
        <Dialog
          aria-label={copy.createTitle}
          isOpen={isCreateModalOpen}
          onOpenChange={(open) => {
            if (!open) handleCloseCreateModal()
          }}
        >
          <VStack gap={4} padding={4}>
            <Heading level={2}>{copy.createTitle}</Heading>
            <Text type="body">{copy.createDescription}</Text>

            <TextInput
              label={copy.nameLabel}
              placeholder={copy.namePlaceholder}
              value={newGroupName}
              onChange={(valOrEvent: unknown) => {
                if (typeof valOrEvent === 'string') {
                  setNewGroupName(valOrEvent)
                } else if (
                  valOrEvent &&
                  typeof valOrEvent === 'object' &&
                  'target' in valOrEvent
                ) {
                  const target = (
                    valOrEvent as React.ChangeEvent<HTMLInputElement>
                  ).target
                  setNewGroupName(target.value)
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmitCreateGroup()
              }}
            />

            <HStack gap={2} hAlign="end" width="100%">
              <Button
                label={copy.cancel}
                variant="secondary"
                onClick={handleCloseCreateModal}
              />
              <Button
                label={
                  createGroupMutation.isPending
                    ? copy.creating
                    : copy.createSubmit
                }
                variant="primary"
                isDisabled={
                  !newGroupName.trim() || createGroupMutation.isPending
                }
                onClick={handleSubmitCreateGroup}
              />
            </HStack>
          </VStack>
        </Dialog>
      </VStack>
    </Center>
  )
}

interface GroupListMetadataProps {
  group: GroupSummary
}

function GroupListMetadata({ group }: GroupListMetadataProps) {
  const { locale, t } = useI18n()
  const copy = t.groups
  const createdAtFormatted = group.createdAt
    ? new Date(group.createdAt).toLocaleDateString(
        locale === 'ko' ? 'ko-KR' : 'en-US',
      )
    : null

  return (
    <VStack as="span" gap={0.5} width="100%">
      <HStack as="span" gap={1} vAlign="center">
        <Icon icon={Users} size="xsm" color="secondary" />
        <Text type="supporting" color="secondary">
          {copy.ownerLabel.replace('{nickname}', () => group.nickname)}
        </Text>
      </HStack>
      {createdAtFormatted ? (
        <HStack as="span" gap={1} vAlign="center">
          <Icon icon={Calendar} size="xsm" color="secondary" />
          <Text type="supporting" color="secondary">
            {copy.createdAtLabel.replace('{date}', () => createdAtFormatted)}
          </Text>
        </HStack>
      ) : null}
    </VStack>
  )
}

function GroupListSkeleton({ label }: { label: string }) {
  return (
    <VStack role="status" aria-live="polite" gap={3} width="100%">
      <VisuallyHidden>{label}</VisuallyHidden>
      {[0, 1, 2, 3].map((index) => (
        <Section key={index} width="100%" padding={4} dividers={['bottom']}>
          <VStack gap={2}>
            <Skeleton
              width="40%"
              height="var(--spacing-5)"
              radius={2}
              index={index}
            />
            <Skeleton
              width="60%"
              height="var(--spacing-4)"
              radius={2}
              index={index}
            />
          </VStack>
        </Section>
      ))}
    </VStack>
  )
}
