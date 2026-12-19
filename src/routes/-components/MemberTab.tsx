import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { Dialog } from '@astryxdesign/core/Dialog'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Heading } from '@astryxdesign/core/Heading'
import { HStack } from '@astryxdesign/core/HStack'
import { Icon } from '@astryxdesign/core/Icon'
import { List, ListItem } from '@astryxdesign/core/List'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useToast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowRightLeft,
  Check,
  Crown,
  LogOut,
  Pencil,
  ShieldAlert,
  User,
  UserMinus,
  Users,
} from 'lucide-react'
import { useState } from 'react'

import { AuthSessionExpiredError } from '@/lib/api/client'
import {
  deleteGroup,
  kickGroupMember,
  leaveGroup,
  transferGroupOwnership,
  updateGroupName,
} from '@/lib/api/groups'
import { currentUserQueryOptions } from '@/lib/auth/auth-queries'
import { getAuthErrorMessage } from '@/lib/auth/auth-errors'
import { notifySessionChange } from '@/lib/auth/session-sync'
import { groupQueryKeys, groupQueryOptions } from '@/lib/groups/group-queries'
import { useI18n, useTranslations } from '@/lib/i18n/use-translations'

interface MemberTabProps {
  groupId: string
}

interface SelectedMember {
  userId: string
  nickname: string
}

export function MemberTab({ groupId }: MemberTabProps) {
  const { locale, t } = useI18n()
  const copy = t.groups
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const showToast = useToast()

  // 1. 선택 대상 및 모달 상태 관리
  const [selectedMember, setSelectedMember] = useState<SelectedMember | null>(
    null,
  )
  const [isEditNameModalOpen, setIsEditNameModalOpen] = useState(false)
  const [editGroupName, setEditGroupName] = useState('')

  // 2. 현재 로그인 사용자 정보 및 그룹 정보 조회
  const currentUserQuery = useQuery(currentUserQueryOptions())
  const currentUserId = currentUserQuery.data?.id
  const groupQuery = useQuery(groupQueryOptions(groupId, currentUserId))

  const isAuthRequired =
    currentUserQuery.data === null ||
    groupQuery.error instanceof AuthSessionExpiredError
  const groupDetail = groupQuery.data
  const sortedMembers = [...(groupDetail?.members ?? [])].sort(
    (a, b) => Number(b.role === 'OWNER') - Number(a.role === 'OWNER'),
  )

  // 3. OWNER 권한 판별
  const currentUserMember = groupDetail?.members.find(
    (m) => m.userId === currentUserId,
  )
  const isOwner = currentUserMember?.role === 'OWNER'

  // 4. 그룹 이름 수정 (PATCH /groups/{groupId})
  const updateGroupNameMutation = useMutation({
    mutationFn: (name: string) => updateGroupName(groupId, { name }),
    onSuccess: (data) => {
      alert(copy.members.renameSuccess.replace('{name}', () => data.name))
      setIsEditNameModalOpen(false)
      void queryClient.invalidateQueries({
        queryKey: groupQueryKeys.byGroup(groupId),
      })
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.members.renameError))
    },
  })

  // 5. 그룹 소유권 이전 (PATCH /groups/{groupId}/owner)
  const transferOwnershipMutation = useMutation({
    mutationFn: (newOwnerId: string) =>
      transferGroupOwnership(groupId, { newOwnerId }),
    onSuccess: ({ groupId, previousOwnerId }) => {
      setSelectedMember(null)
      void queryClient.resetQueries({
        queryKey: groupQueryKeys.detail(groupId, previousOwnerId),
        exact: true,
      })
      notifySessionChange(queryClient, 'group-access-changed')
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
      showToast({ body: copy.members.transferSuccess })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.members.transferError))
    },
  })

  // 6. 그룹 폐쇄 (DELETE /groups/{groupId}) -> /groups 이동
  const deleteGroupMutation = useMutation({
    mutationFn: () => deleteGroup(groupId),
    onSuccess: () => {
      alert(copy.members.closeSuccess)
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
      void navigate({ to: '/groups' })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.members.closeError))
    },
  })

  // 7. 그룹 멤버 강퇴 (DELETE /groups/{groupId}/members/{memberId})
  const kickMemberMutation = useMutation({
    mutationFn: (target: SelectedMember) =>
      kickGroupMember(groupId, target.userId),
    onSuccess: (_, variables) => {
      alert(
        copy.members.kickSuccess.replace(
          '{nickname}',
          () => variables.nickname,
        ),
      )
      setSelectedMember(null)
      void queryClient.invalidateQueries({
        queryKey: groupQueryKeys.byGroup(groupId),
      })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.members.kickError))
    },
  })

  // 8. 그룹 탈퇴 (DELETE /groups/{groupId}/members/me)
  const leaveGroupMutation = useMutation({
    mutationFn: () => leaveGroup(groupId),
    onSuccess: () => {
      alert(copy.members.leaveSuccess)
      void queryClient.invalidateQueries({ queryKey: ['groups'] })
      void navigate({ to: '/groups' })
    },
    onError: (error) => {
      alert(getAuthErrorMessage(error, locale, copy.members.leaveError))
    },
  })

  // 이름 수정 모달 열기/닫기
  function handleOpenEditNameModal() {
    setEditGroupName(groupDetail?.name ?? '')
    setIsEditNameModalOpen(true)
  }

  function handleCloseEditNameModal() {
    setEditGroupName('')
    setIsEditNameModalOpen(false)
  }

  function handleSubmitEditName() {
    const trimmed = editGroupName.trim()
    if (!trimmed) {
      alert(copy.members.nameRequired)
      return
    }
    updateGroupNameMutation.mutate(trimmed)
  }

  // 소유권 이전 핸들러
  function handleTransferOwnership() {
    if (!selectedMember) {
      alert(copy.members.selectTransferMember)
      return
    }

    if (
      confirm(
        copy.members.transferConfirm.replace(
          '{nickname}',
          () => selectedMember.nickname,
        ),
      )
    ) {
      transferOwnershipMutation.mutate(selectedMember.userId)
    }
  }

  // 강퇴 핸들러
  function handleKickMember() {
    if (!selectedMember) {
      alert(copy.members.selectKickMember)
      return
    }

    if (
      confirm(
        copy.members.kickConfirm.replace(
          '{nickname}',
          () => selectedMember.nickname,
        ),
      )
    ) {
      kickMemberMutation.mutate(selectedMember)
    }
  }

  // 폐쇄 핸들러
  function handleCloseGroup() {
    if (confirm(copy.members.closeConfirm)) {
      deleteGroupMutation.mutate()
    }
  }

  // 탈퇴 핸들러
  function handleLeaveGroup() {
    if (confirm(copy.members.leaveConfirm)) {
      leaveGroupMutation.mutate()
    }
  }

  const isActionPending =
    updateGroupNameMutation.isPending ||
    transferOwnershipMutation.isPending ||
    deleteGroupMutation.isPending ||
    kickMemberMutation.isPending ||
    leaveGroupMutation.isPending

  return (
    <VStack width="100%" gap={6}>
      {/* 1. 상단 액션 버튼 영역 */}
      {currentUserMember ? (
        <HStack width="100%" hAlign="end" gap={2} wrap="wrap" vAlign="center">
          {isOwner ? (
            <>
              <Button
                label={copy.members.rename}
                size="sm"
                variant="secondary"
                isDisabled={isActionPending}
                icon={<Icon icon={Pencil} size="sm" />}
                onClick={handleOpenEditNameModal}
              />
              <Button
                label={
                  transferOwnershipMutation.isPending
                    ? copy.members.transferring
                    : selectedMember
                      ? copy.members.transferTo.replace(
                          '{nickname}',
                          () => selectedMember.nickname,
                        )
                      : copy.members.transfer
                }
                size="sm"
                variant="secondary"
                isDisabled={isActionPending || !selectedMember}
                icon={<Icon icon={ArrowRightLeft} size="sm" />}
                onClick={handleTransferOwnership}
              />
              <Button
                label={
                  kickMemberMutation.isPending
                    ? copy.members.kicking
                    : selectedMember
                      ? copy.members.kickSelected.replace(
                          '{nickname}',
                          () => selectedMember.nickname,
                        )
                      : copy.members.kick
                }
                size="sm"
                variant="destructive"
                isDisabled={isActionPending || !selectedMember}
                icon={<Icon icon={UserMinus} size="sm" />}
                onClick={handleKickMember}
              />
              <Button
                label={
                  deleteGroupMutation.isPending
                    ? copy.members.closing
                    : copy.members.close
                }
                size="sm"
                variant="secondary"
                isDisabled={isActionPending}
                icon={<Icon icon={ShieldAlert} size="sm" />}
                onClick={handleCloseGroup}
              />
            </>
          ) : (
            <Button
              label={
                leaveGroupMutation.isPending
                  ? copy.members.leaving
                  : copy.members.leave
              }
              size="sm"
              variant="secondary"
              isDisabled={isActionPending}
              icon={<Icon icon={LogOut} size="sm" />}
              onClick={handleLeaveGroup}
            />
          )}
        </HStack>
      ) : null}

      {/* 2. 상태별 멤버 목록 */}
      {currentUserQuery.isPending || (currentUserId && groupQuery.isPending) ? (
        <MemberListSkeleton />
      ) : isAuthRequired || currentUserQuery.isError || groupQuery.isError ? (
        <Banner
          role={isAuthRequired ? 'status' : 'alert'}
          status={isAuthRequired ? 'info' : 'error'}
          title={isAuthRequired ? copy.authRequired : copy.members.loadError}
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
                onClick={() => {
                  if (currentUserQuery.isError) {
                    void currentUserQuery.refetch()
                  } else {
                    void groupQuery.refetch()
                  }
                }}
              />
            )
          }
        />
      ) : !groupDetail || groupDetail.members.length === 0 ? (
        <EmptyState
          title={copy.members.emptyTitle}
          description={copy.members.emptyDescription}
          icon={<Icon icon={Users} size="lg" color="secondary" />}
          headingLevel={2}
        />
      ) : (
        <List
          header={
            <HStack vAlign="center" gap={2}>
              <Heading level={2}>{copy.members.title}</Heading>
              <Badge
                label={(groupDetail.members.length === 1
                  ? copy.members.countOne
                  : copy.members.count
                ).replace('{count}', String(groupDetail.members.length))}
                variant="neutral"
              />
            </HStack>
          }
          density="balanced"
          hasDividers
        >
          {sortedMembers.map((member) => {
            const isMemberOwner = member.role === 'OWNER'
            const canSelect = isOwner && !isMemberOwner
            const isSelected =
              canSelect && selectedMember?.userId === member.userId

            return (
              <ListItem
                key={member.userId}
                label={member.nickname}
                isSelected={isSelected}
                isDisabled={canSelect && isActionPending}
                {...(canSelect
                  ? {
                      onClick: () => {
                        setSelectedMember(
                          isSelected
                            ? null
                            : {
                                userId: member.userId,
                                nickname: member.nickname,
                              },
                        )
                      },
                    }
                  : {})}
                aria-description={
                  canSelect
                    ? isSelected
                      ? copy.members.deselectHint
                      : copy.members.selectHint
                    : undefined
                }
                description={
                  member.email ? (
                    <Text
                      type="supporting"
                      display="block"
                      className="break-all"
                    >
                      {member.email}
                    </Text>
                  ) : undefined
                }
                startContent={
                  <Icon
                    icon={isMemberOwner ? Crown : User}
                    size="sm"
                    color={isMemberOwner || isSelected ? 'accent' : 'secondary'}
                  />
                }
                endContent={
                  <VStack
                    as="span"
                    hAlign="end"
                    gap={1}
                    className="sm:flex-row sm:items-center sm:gap-2"
                  >
                    {isSelected && (
                      <HStack as="span" vAlign="center" gap={1}>
                        <Icon icon={Check} size="xsm" color="accent" />
                        <Text type="supporting" color="accent">
                          {copy.members.selected}
                        </Text>
                      </HStack>
                    )}
                    <Text
                      type="supporting"
                      color={isMemberOwner ? 'accent' : 'secondary'}
                    >
                      {isMemberOwner
                        ? copy.memberRoles.owner
                        : copy.memberRoles.member}
                    </Text>
                  </VStack>
                }
              />
            )
          })}
        </List>
      )}

      {/* 3. 그룹 이름 수정 다이얼로그 */}
      <Dialog
        aria-label={copy.members.rename}
        isOpen={isOwner && isEditNameModalOpen}
        onOpenChange={(open) => {
          if (!open) handleCloseEditNameModal()
        }}
      >
        <VStack gap={4} padding={4}>
          <Heading level={2}>{copy.members.rename}</Heading>
          <Text type="body">{copy.members.renameDescription}</Text>

          <TextInput
            label={copy.members.nameLabel}
            placeholder={copy.members.namePlaceholder}
            value={editGroupName}
            onChange={(valOrEvent: unknown) => {
              if (typeof valOrEvent === 'string') {
                setEditGroupName(valOrEvent)
              } else if (
                valOrEvent &&
                typeof valOrEvent === 'object' &&
                'target' in valOrEvent
              ) {
                const target = (
                  valOrEvent as React.ChangeEvent<HTMLInputElement>
                ).target
                setEditGroupName(target.value)
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSubmitEditName()
            }}
          />

          <HStack gap={2} hAlign="end" width="100%">
            <Button
              label={copy.members.cancel}
              variant="secondary"
              onClick={handleCloseEditNameModal}
            />
            <Button
              label={
                updateGroupNameMutation.isPending
                  ? copy.members.renaming
                  : copy.members.renameSubmit
              }
              variant="primary"
              isDisabled={
                !editGroupName.trim() || updateGroupNameMutation.isPending
              }
              onClick={handleSubmitEditName}
            />
          </HStack>
        </VStack>
      </Dialog>
    </VStack>
  )
}

function MemberListSkeleton() {
  const copy = useTranslations().groups.members
  return (
    <VStack
      role="status"
      aria-label={copy.loading}
      aria-live="polite"
      gap={3}
      width="100%"
    >
      <Skeleton width="30%" height="var(--spacing-6)" radius={2} />
      <Skeleton width="100%" height="var(--spacing-12)" radius={2} />
      <Skeleton width="100%" height="var(--spacing-12)" radius={2} />
    </VStack>
  )
}
