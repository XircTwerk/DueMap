import type { PDFPageProxy } from 'pdfjs-dist'

export const MAX_SYLLABUS_CHARACTERS = 250_000
export const SAMPLE_TERM_START = '2027-01-11'

export const SAMPLE_COURSES = [
  { name: 'Data Visualization', path: `${import.meta.env.BASE_URL}samples/data-visualization.txt` },
  { name: 'Writing Studio', path: `${import.meta.env.BASE_URL}samples/writing-studio.txt` },
  { name: 'Systems Design', path: `${import.meta.env.BASE_URL}samples/systems-design.txt` },
] as const

const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_PDF_PAGES = 100
const OVERSIZE_TEXT = 'Keep each syllabus at 250,000 characters or fewer.'

type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>

function pageText(items: TextContent['items']): string {
  const lines: string[] = []
  let line = ''
  let lineY: number | undefined
  let previousEndX: number | undefined

  for (const item of items) {
    if (!('str' in item)) continue
    const { str, transform, height, width, hasEOL } = item
    const [, , , , x, y] = transform

    // Some PDFs omit explicit breaks between table rows or text blocks.
    if (lineY !== undefined && Math.abs(y - lineY) > Math.max(2, height * 0.35)) {
      lines.push(line)
      line = ''
    }

    if (line && previousEndX !== undefined && Math.abs(x - previousEndX) > 1.5) line += ' '
    line += str
    lineY = y
    previousEndX = x + width

    if (hasEOL) {
      lines.push(line)
      line = ''
      lineY = undefined
      previousEndX = undefined
    }
  }

  if (line) lines.push(line)
  return lines.map((row) => row.trim()).filter(Boolean).join('\n')
}

async function readPdf(file: File): Promise<string> {
  const [pdfjs, worker, bytes] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    file.arrayBuffer(),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(bytes) })

  try {
    const pdf = await loadingTask.promise
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new Error(`Upload a PDF with ${MAX_PDF_PAGES} pages or fewer.`)
    }

    const pages: string[] = []
    let characterCount = 0
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      const text = pageText(content.items)
      if (text) {
        characterCount += text.length + (pages.length ? 1 : 0)
        if (characterCount > MAX_SYLLABUS_CHARACTERS) throw new Error(OVERSIZE_TEXT)
        pages.push(text)
      }
      page.cleanup()
    }

    if (pages.length === 0) {
      throw new Error('This PDF has no selectable text. Use a searchable PDF or paste the syllabus text.')
    }
    return pages.join('\n')
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error('This PDF is password-protected. Upload an unlocked copy or paste the text.', { cause: error })
    }
    if (error instanceof Error && error.name === 'InvalidPDFException') {
      throw new Error('This PDF could not be read. Try another copy or paste the syllabus text.', { cause: error })
    }
    throw error
  } finally {
    await loadingTask.destroy()
  }
}

export async function readSyllabusFile(file: File): Promise<string> {
  if (file.size === 0) throw new Error('This file is empty.')
  if (file.size > MAX_FILE_BYTES) throw new Error('Upload a file of 10 MB or less.')

  const name = file.name.toLowerCase()
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return readPdf(file)
  if (!file.type.startsWith('text/') && !/\.(txt|text|md)$/.test(name)) {
    throw new Error('Upload a PDF or plain text file.')
  }

  const text = (await file.text()).trim()
  if (!text) throw new Error('This file has no syllabus text.')
  if (text.includes('\0')) throw new Error('Save this file as UTF-8 plain text or paste its contents.')
  if (text.length > MAX_SYLLABUS_CHARACTERS) throw new Error(OVERSIZE_TEXT)
  return text
}
