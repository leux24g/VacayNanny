import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PDFDocument, rgb, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import document from './nanny-agreement-current.json'

export async function agreementTemplatePdf() {
  const pdf = await PDFDocument.create()
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(await readFile(join(process.cwd(), 'app/fonts/DejaVuSans.ttf')), { subset: true })
  let page = pdf.addPage([595.28, 841.89]), y = 780
  const newPage = () => { page = pdf.addPage([595.28, 841.89]); y = 780 }
  const write = (value: string, size = 10, heading = false) => {
    const lines = wrapPdfText(value, font, size, 499)
    for (const line of lines) {
      if (y < 65) newPage()
      page.drawText(line, { x: 48, y, size, font, color: heading ? rgb(.28,.42,.33) : rgb(.09,.2,.3) }); y -= size * 1.6
    }
    y -= heading ? 8 : 12
  }
  write('VACAYNANNY', 23, true); write(document.title, 15, true)
  write('Agreement version: ' + document.version, 9); write(document.intro)
  for (const section of document.sections) {
    if (y < 130) newPage()
    write(`${section.number}. ${section.title}`, 12, true)
    for (const paragraph of section.paragraphs) write(paragraph)
  }
  pdf.getPages().forEach((sheet, index, pages) => {
    sheet.drawText(`VacayNanny | ${document.version} | ${index + 1} / ${pages.length}`, { x: 48, y: 35, size: 8, font, color: rgb(.35,.4,.4) })
  })
  pdf.setTitle(document.title); pdf.setCreationDate(new Date('2026-12-03T00:00:00Z')); pdf.setModificationDate(new Date('2026-12-03T00:00:00Z'))
  return Buffer.from(await pdf.save())
}

export function wrapPdfText(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = []; let line = ''
  const words=text.split(/\s+/).flatMap(word=>{
    if(font.widthOfTextAtSize(word,size)<=width)return [word]
    const parts:string[]=[];let part=''
    for(const char of word){if(part&&font.widthOfTextAtSize(part+char,size)>width){parts.push(part);part=''}part+=char}
    if(part)parts.push(part)
    return parts
  })
  for (const word of words) {
    if (line && font.widthOfTextAtSize(line + ' ' + word, size) > width) { lines.push(line); line = word }
    else line += (line ? ' ' : '') + word
  }
  if (line) lines.push(line)
  return lines
}
