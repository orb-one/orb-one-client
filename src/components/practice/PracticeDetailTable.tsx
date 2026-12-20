import { EmptyState } from '@astryxdesign/core/EmptyState'
import { useTranslations } from '@/lib/i18n/use-translations'
import { Button } from '@astryxdesign/core/Button'
import { Icon } from '@astryxdesign/core/Icon'
import { Table, proportional, pixel } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { Trash2, ExternalLink, List } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { ProblemDifficultyChip } from '@/components/problems/problem-difficulty-chip'
import type { Practice, PracticeProblem } from '@/lib/api/practice'

interface PracticeDetailTableProps {
  practice: Practice
  isDeleteMode?: boolean
  onDeleteProblem?: (problemId: string) => void
  deletingProblemIds?: readonly string[]
}

export function PracticeDetailTable({
  practice,
  isDeleteMode = false,
  onDeleteProblem,
  deletingProblemIds = [],
}: PracticeDetailTableProps) {
  const copy = useTranslations().groups.detail
  if (!practice.problems || practice.problems.length === 0) {
    return <EmptyState headingLevel={2} title={copy.emptyProblems} />
  }

  return (
    <Table<PracticeProblem & Record<string, unknown>>
      data={practice.problems as (PracticeProblem & Record<string, unknown>)[]}
      idKey="problemId"
      columns={[
        {
          key: 'provider',
          header: '플랫폼',
          width: proportional(1),
          renderCell: (prob: PracticeProblem) => <Text>{prob.provider}</Text>,
        },
        {
          key: 'id',
          header: '문제 ID',
          width: proportional(1),
          renderCell: (prob: PracticeProblem) => (
            <Text type="supporting" color="secondary">
              {prob.externalProblemId}
            </Text>
          ),
        },
        {
          key: 'name',
          header: '문제 이름',
          width: proportional(2),
          renderCell: (prob: PracticeProblem) => (
            <Text className="font-medium">{prob.name}</Text>
          ),
        },
        {
          key: 'difficulty',
          header: '난이도',
          width: proportional(1),
          renderCell: (prob: PracticeProblem) =>
            prob.difficulty ? (
              <ProblemDifficultyChip
                provider={prob.provider}
                difficulty={prob.difficulty}
              />
            ) : (
              <Text type="supporting" color="secondary">
                -
              </Text>
            ),
        },
        {
          key: 'action',
          header: isDeleteMode ? '삭제' : '이동',
          width: pixel(230),
          renderCell: (prob: PracticeProblem) =>
            isDeleteMode ? (
              <Button
                size="sm"
                variant="secondary"
                label="삭제"
                isLoading={deletingProblemIds.includes(prob.problemId)}
                icon={<Icon icon={Trash2} size="sm" />}
                onClick={() => onDeleteProblem?.(prob.problemId)}
              />
            ) : (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  label="문제 열기"
                  icon={<Icon icon={ExternalLink} size="sm" />}
                  href={prob.url ?? ''}
                  target={prob.url ? '_blank' : ''}
                  isDisabled={!prob.url}
                  onClick={(e) => {
                    if (!prob.url) {
                      e.preventDefault()
                    }
                  }}
                />
                <Link
                  to="/solutions"
                  search={{ problemId: prob.problemId }}
                  className="block"
                >
                  <Button
                    size="sm"
                    variant="primary"
                    label="풀이 목록"
                    icon={<Icon icon={List} size="sm" />}
                  />
                </Link>
              </div>
            ),
        },
      ]}
    />
  )
}
