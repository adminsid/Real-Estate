import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/context/AuthContext'
import { operationsRequest } from './operations-api'
import type { ConnectionKind } from './ProjectConnections'
export function RelatedProjects({
  kind,
  id,
}: {
  kind: ConnectionKind
  id: string
}) {
  const { user } = useAuth()
  const [data, setData] = useState<{
      projects: { id: string; name: string; currentStage: string }[]
      hasMore: boolean
      canCreate: boolean
    } | null>(null),
    [error, setError] = useState('')
  const userId = user?.id,
    userRole = user?.role
  useEffect(() => {
    if (
      !userId ||
      !['admin', 'broker', 'salesperson', 'assistant'].includes(userRole || '')
    )
      return
    const controller = new AbortController()
    setData(null)
    setError('')
    void operationsRequest<NonNullable<typeof data>>(
      `/related?type=${kind}&id=${encodeURIComponent(id)}`,
      { signal: controller.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [kind, id, userId, userRole])
  if (
    !user ||
    !['admin', 'broker', 'salesperson', 'assistant'].includes(user.role)
  )
    return null
  const source = `sourceType=${kind}&sourceId=${encodeURIComponent(id)}`
  return (
    <section
      className="rounded-xl border border-gray-200 bg-white p-4 space-y-3"
      aria-label="Related projects"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold text-sm">Related projects</h2>
        {data?.canCreate && kind !== 'contact' && (
          <Link
            className="text-sm font-semibold text-teal-700"
            to={`/operations?${source}`}
          >
            Start project
          </Link>
        )}
      </div>
      {error ? (
        <p role="status" className="text-sm text-gray-500">
          Project connections unavailable.
        </p>
      ) : !data ? (
        <p role="status" className="text-sm text-gray-500">
          Loading projects…
        </p>
      ) : (
        <>
          {data.projects.map((project) => (
            <Link
              key={project.id}
              className="block rounded-lg border border-gray-100 p-3 hover:bg-gray-50"
              to={`/operations/projects/${encodeURIComponent(project.id)}`}
            >
              <strong className="block text-sm">{project.name}</strong>
              <span className="text-xs text-gray-500">
                {project.currentStage}
              </span>
            </Link>
          ))}
          {!data.projects.length && (
            <p className="text-sm text-gray-500">
              No projects available in your scope.
            </p>
          )}
          {data.hasMore && (
            <Link to="/operations" className="text-sm text-teal-700">
              View projects
            </Link>
          )}
        </>
      )}
    </section>
  )
}
