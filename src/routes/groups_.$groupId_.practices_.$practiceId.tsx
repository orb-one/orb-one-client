import { createFileRoute } from '@tanstack/react-router'
import { Center } from '@astryxdesign/core/Center'
import { VStack } from '@astryxdesign/core/VStack'
import { Heading } from '@astryxdesign/core/Heading'
import { Stack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { usePracticeDetail, useRemovePracticeProblem } from '@/lib/api/practice'
import { PracticeDetailTable } from '@/components/practice/PracticeDetailTable'
import { AddPracticeProblemModal } from '@/components/practice/AddPracticeProblemModal'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useToast } from '@astryxdesign/core/Toast'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { HStack } from '@astryxdesign/core/HStack'
import { GroupQueryError } from '@/components/groups/group-query-error'
import { useTranslations } from '@/lib/i18n/use-translations'
import { PageBackLink } from '@/components/navigation/page-back-link'
import { getReadableErrorMessage } from '@/lib/api/error-message'
import { useMutationState } from '@tanstack/react-query'
import { formatPracticePeriod } from '@/lib/practice/practice-date'

export const Route = createFileRoute(
  '/groups_/$groupId_/practices_/$practiceId',
)({
  component: PracticeDetailPage,
})

function PracticeDetailPage() {
  const { groupId, practiceId } = Route.useParams()
  const copy = useTranslations().groups.detail
  const practiceQuery = usePracticeDetail(groupId, practiceId)
  const practice = practiceQuery.isSuccess ? practiceQuery.data : undefined

  const [isDeleteMode, setIsDeleteMode] = useState(false)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const showToast = useToast()

  const removeProblem = useRemovePracticeProblem(groupId, practiceId)
  const deletingProblemIds = useMutationState<string>({
    filters: {
      mutationKey: ['removePracticeProblem', groupId, practiceId],
      status: 'pending',
      exact: true,
    },
    select: (mutation) => mutation.state.variables as string,
  })

  const handleDeleteProblem = async (problemId: string) => {
    if (deletingProblemIds.includes(problemId)) return
    try {
      await removeProblem.mutateAsync(problemId)
      showToast({ body: '문제가 삭제되었습니다.' })
    } catch (error) {
      const message = getReadableErrorMessage(
        error,
        '문제 삭제에 실패했습니다.',
      )
      showToast({ body: message, type: 'error' })
    }
  }

  return (
    <Center width="100%">
      <VStack
        width="100%"
        maxWidth={1024}
        gap={6}
        paddingInline={4}
        paddingBlock={10}
      >
        <Stack gap={6}>
          <VStack gap={2} width="100%">
            <PageBackLink
              href={`/groups/${encodeURIComponent(groupId)}?tab=practice`}
              label="연습 목록으로 돌아가기"
            />
            <HStack
              hAlign="between"
              vAlign="center"
              width="100%"
              wrap="wrap"
              gap={2}
            >
              <Heading level={1}>
                {practice?.title ?? copy.practiceTitle}
              </Heading>
              {practice && (
                <HStack gap={2}>
                  <Button
                    label={isDeleteMode ? '삭제 취소' : '문제 삭제'}
                    size="sm"
                    variant="secondary"
                    icon={!isDeleteMode && <Icon icon={Trash2} size="sm" />}
                    onClick={() => {
                      setIsDeleteMode(!isDeleteMode)
                    }}
                  />
                  <Button
                    label="문제 추가"
                    size="sm"
                    variant="primary"
                    icon={<Icon icon={Plus} size="sm" />}
                    onClick={() => {
                      setIsAddModalOpen(true)
                    }}
                  />
                </HStack>
              )}
            </HStack>
          </VStack>

          {practice && (
            <Text type="supporting">
              {formatPracticePeriod(practice.startDate, practice.endDate)}
            </Text>
          )}

          {practiceQuery.isPending ? (
            <VStack
              role="status"
              aria-label={copy.loadingPractice}
              width="100%"
            >
              <Skeleton width="100%" height={48} />
            </VStack>
          ) : practiceQuery.isError ? (
            <GroupQueryError
              resource="practice"
              error={practiceQuery.error}
              onRetry={() => void practiceQuery.refetch()}
            />
          ) : (
            <PracticeDetailTable
              practice={practiceQuery.data}
              isDeleteMode={isDeleteMode}
              deletingProblemIds={deletingProblemIds}
              onDeleteProblem={(problemId) => {
                void handleDeleteProblem(problemId)
              }}
            />
          )}
        </Stack>
      </VStack>

      {practice && (
        <AddPracticeProblemModal
          groupId={groupId}
          practiceId={practiceId}
          existingProblemIds={
            practice.problems?.map((problem) => problem.problemId) ?? []
          }
          isOpen={isAddModalOpen}
          onClose={() => {
            setIsAddModalOpen(false)
          }}
        />
      )}
    </Center>
  )
}
