import { useState, type ReactNode } from 'react'

import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { HStack } from '@astryxdesign/core/HStack'
import { Stack } from '@astryxdesign/core/Stack'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { useMutationState } from '@tanstack/react-query'
import { Icon } from '@astryxdesign/core/Icon'
import { useToast } from '@astryxdesign/core/Toast'
import { Plus, Trash2 } from 'lucide-react'

import { GroupQueryError } from '@/components/groups/group-query-error'
import { useTranslations } from '@/lib/i18n/use-translations'
import {
  deletePracticeKey,
  useGroupPractices,
  useDeletePractice,
} from '@/lib/api/practice'
import { getReadableErrorMessage } from '@/lib/api/error-message'
import { PracticeList } from '@/components/practice/PracticeList'
import { CreatePracticeModal } from '@/components/practice/CreatePracticeModal'
import { EditPracticeModal } from '@/components/practice/EditPracticeModal'
import type { Practice } from '@/lib/api/practice'

interface PracticeTabProps {
  groupId: string
  fallback: ReactNode
}

export function PracticeTab({ groupId, fallback }: PracticeTabProps) {
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isDeleteMode, setIsDeleteMode] = useState(false)
  const [editPractice, setEditPractice] = useState<Practice | null>(null)

  const showToast = useToast()

  const copy = useTranslations().groups.detail
  const practicesQuery = useGroupPractices(groupId, !fallback)
  const deletePractice = useDeletePractice(groupId)
  const deletingIds = useMutationState({
    filters: {
      mutationKey: deletePracticeKey(groupId),
      exact: true,
      status: 'pending',
    },
    select: (mutation) => mutation.state.variables as string,
  })

  async function handleDeletePractice(practiceId: string) {
    if (deletingIds.includes(practiceId)) return
    try {
      await deletePractice.mutateAsync(practiceId)
      showToast({ body: copy.practiceDeleted })
    } catch (error) {
      showToast({
        body: getReadableErrorMessage(error, copy.deletePracticeError),
        type: 'error',
      })
    }
  }

  return (
    <>
      {fallback ??
        (practicesQuery.isPending ? (
          <Stack role="status" aria-label={copy.loadingPractices} width="100%">
            <Skeleton width="100%" height={48} />
          </Stack>
        ) : practicesQuery.isError ? (
          <GroupQueryError
            resource="practices"
            error={practicesQuery.error}
            onRetry={() => void practicesQuery.refetch()}
          />
        ) : (
          <Stack gap={6} width="100%">
            <HStack width="100%" hAlign="end" gap={2}>
              <Button
                label={isDeleteMode ? '삭제 취소' : '연습 삭제'}
                size="sm"
                variant="secondary"
                icon={!isDeleteMode && <Icon icon={Trash2} size="sm" />}
                onClick={() => {
                  setIsDeleteMode(!isDeleteMode)
                }}
              />
              <Button
                label="연습 생성"
                size="sm"
                variant="primary"
                icon={<Icon icon={Plus} size="sm" />}
                onClick={() => {
                  setIsModalOpen(true)
                }}
              />
            </HStack>

            <Card>
              <PracticeList
                practices={practicesQuery.data}
                deletingIds={deletingIds}
                isDeleteMode={isDeleteMode}
                onDeletePractice={(id) => void handleDeletePractice(id)}
                onEditPractice={setEditPractice}
              />
            </Card>
          </Stack>
        ))}

      <CreatePracticeModal
        groupId={groupId}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
        }}
      />

      <EditPracticeModal
        groupId={groupId}
        practice={editPractice}
        isOpen={editPractice !== null}
        onClose={() => {
          setEditPractice(null)
        }}
      />
    </>
  )
}
