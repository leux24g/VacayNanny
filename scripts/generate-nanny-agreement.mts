import {writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {agreementTemplatePdf} from '../lib/agreement-pdf.js'
const bytes=await agreementTemplatePdf()
await writeFile('public/documents/vacaynanny-nanny-agreement-2026-12-03-formatted.pdf',bytes)
console.log('Agreement SHA-256:',createHash('sha256').update(bytes).digest('hex'))
