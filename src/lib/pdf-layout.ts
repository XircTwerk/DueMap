import type { PDFPageProxy } from 'pdfjs-dist'

type PageItems = Awaited<ReturnType<PDFPageProxy['getTextContent']>>['items']
type TextItem = Extract<PageItems[number], { str: string }>

interface PositionedText {
  item: TextItem
  index: number
  x: number
  y: number
}

interface Cell {
  text: string
  x: number
  endX: number
}

interface ScheduleTable {
  firstIndex: number
  indexes: Set<number>
  lines: string[]
}

const dateHeader = /^(?:date|due date|deadline|due)$/i
const assessmentHeader = /^(?:assignments?|assessments?|tasks?|deliverables?)$/i
const dateText = /\b(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}|[a-z]{3,9}\.?\s+\d{1,2}\b|\d{1,2}\s+[a-z]{3,9}\b)/i

function cellsIn(row: PositionedText[]): Cell[] {
  const cells: Cell[] = []
  for (const { item, x } of row.sort((a, b) => a.x - b.x)) {
    const previous = cells.at(-1)
    if (previous && x - previous.endX < 18) {
      const gap = x - previous.endX > 1.5 ? ' ' : ''
      previous.text += gap + item.str
      previous.endX = Math.max(previous.endX, x + item.width)
    } else {
      cells.push({ text: item.str, x, endX: x + item.width })
    }
  }
  return cells
}

function scheduleTables(items: PageItems): ScheduleTable[] {
  const positioned: PositionedText[] = []
  for (const [index, item] of items.entries()) {
    if (!('str' in item) || !item.str.trim()) continue
    const [, , , , x, y] = item.transform
    positioned.push({ item, index, x, y })
  }
  if (!positioned.some(({ item }) => dateHeader.test(item.str.trim()))) return []

  const rows: PositionedText[][] = []
  for (const fragment of positioned.sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1)
    if (row && Math.abs(row[0].y - fragment.y) <= 2) row.push(fragment)
    else rows.push([fragment])
  }

  const cells = rows.map(cellsIn)
  const tables: ScheduleTable[] = []
  for (const [index, row] of cells.entries()) {
    const date = row.find((cell) => dateHeader.test(cell.text.trim()))
    const assessment = row.find((cell) => assessmentHeader.test(cell.text.trim()))
    if (!date || !assessment) continue

    let end = index + 1
    while (end < rows.length && cells[end].some((cell) => Math.abs(cell.x - date.x) <= 12 && dateText.test(cell.text))
      && cells[end].some((cell) => Math.abs(cell.x - assessment.x) <= 12)) {
      end += 1
    }
    if (end < index + 3) continue

    const indexes = new Set<number>()
    let firstIndex = items.length
    for (const tableRow of rows.slice(index, end)) {
      for (const fragment of tableRow) {
        indexes.add(fragment.index)
        firstIndex = Math.min(firstIndex, fragment.index)
      }
    }
    const lines = cells.slice(index, end).map((part) => part.map((cell) => cell.text.trim()).join(' | '))
    tables.push({ firstIndex, indexes, lines })
  }
  return tables
}

export function pageText(items: PageItems): string {
  const tables = scheduleTables(items)
  const inserted = new Map(tables.map(({ firstIndex, lines }) => [firstIndex, lines]))
  const skipped = new Set(tables.flatMap(({ indexes }) => [...indexes]))
  const lines: string[] = []
  let line = ''
  let lineY: number | undefined
  let previousEndX: number | undefined

  function endLine() {
    if (line.trim()) lines.push(line.trim())
    line = ''
    lineY = undefined
    previousEndX = undefined
  }

  for (const [index, item] of items.entries()) {
    const reconstructed = inserted.get(index)
    if (reconstructed) {
      endLine()
      lines.push(...reconstructed)
    }
    if (skipped.has(index) || !('str' in item)) continue

    const { str, transform, height, width, hasEOL } = item
    const [, , , , x, y] = transform
    // Some PDFs omit explicit breaks between rows or text blocks.
    if (lineY !== undefined && Math.abs(y - lineY) > Math.max(2, height * 0.35)) endLine()

    if (line && previousEndX !== undefined && Math.abs(x - previousEndX) > 1.5) line += ' '
    line += str
    lineY = y
    previousEndX = x + width
    if (hasEOL) endLine()
  }

  endLine()
  return lines.join('\n')
}
