import { calendarDate, monthDay, weekRange } from './lib/format-date'
import { findClashes, rankTonight } from './lib/priorities'
import type { Deadline } from './lib/parser'
import type { groupByWeek } from './lib/planner'

interface PlanInsightsProps {
  items: readonly Deadline[]
  weeks: ReturnType<typeof groupByWeek>
  completed: ReadonlySet<string>
  courseNames: ReadonlyMap<string, string>
  today: string
  deadlineId: (id: string) => string
}

function relativeDueDate(days: number) {
  if (days < 0) return 'Overdue'
  if (days === 0) return 'Due today'
  if (days === 1) return 'Tomorrow'
  return `In ${days} days`
}

export default function PlanInsights({ items, weeks, completed, courseNames, today, deadlineId }: PlanInsightsProps) {
  const tonight = rankTonight(items, completed, today).slice(0, 5)
  const clashes = findClashes(weeks, completed).filter((clash) => clash.end >= today)

  return (
    <div className="plan-insights">
      <section className="insight insight--tonight" aria-labelledby="tonight-title">
        <h3 id="tonight-title">Do this tonight</h3>
        <p>Due dates and grade weight set the order. Items without a weight use an estimate.</p>
        {tonight.length ? (
          <ol className="tonight-list">
            {tonight.map(({ item, daysUntil }) => (
              <li key={item.id}>
                <a href={`#${deadlineId(item.id)}`}>
                  <span className="insight-item">
                    <strong>{item.title}</strong>
                    <span>{courseNames.get(item.courseId)}{item.weight !== null && ` · ${item.weight}%`}</span>
                  </span>
                  {item.date && (
                    <time dateTime={item.date} className={daysUntil <= 0 ? 'is-urgent' : undefined}>
                      {relativeDueDate(daysUntil)}
                      <span>{monthDay.format(calendarDate(item.date))}</span>
                    </time>
                  )}
                </a>
              </li>
            ))}
          </ol>
        ) : <p className="insight-empty">No unfinished items with due dates in this view.</p>}
      </section>

      <section className="insight insight--clashes" aria-labelledby="clashes-title">
        <h3 id="clashes-title">Clash warnings{clashes.length > 0 && <span aria-hidden="true">{clashes.length}</span>}</h3>
        <p>Weeks with multiple major deadlines still open.</p>
        {clashes.length ? (
          <ul className="clash-list">
            {clashes.map((clash) => (
              <li key={clash.start}>
                <a href={`#week-${clash.start}`}>
                  <strong>{weekRange.formatRange(calendarDate(clash.start), calendarDate(clash.end))}</strong>
                  <span>{clash.items.length} major items</span>
                </a>
                <ul>
                  {clash.items.map((item) => (
                    <li key={item.id}>
                      {item.date && <time dateTime={item.date}>{monthDay.format(calendarDate(item.date))}</time>}
                      <span>{item.title} · {courseNames.get(item.courseId)}{item.weight !== null && ` · ${item.weight}%`}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : <p className="insight-empty">No clashes in the current or upcoming weeks in this view.</p>}
      </section>
    </div>
  )
}
