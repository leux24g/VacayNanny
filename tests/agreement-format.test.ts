import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {PDFDocument} from 'pdf-lib'
import agreement from '../lib/nanny-agreement-current.json'
import previous from '../lib/nanny-agreement-2026-12-03-consent-22.json'
import presentation from '../lib/agreement-presentation.json'
import {AGREEMENT_TEMPLATES} from '../lib/agreement-templates'
import {NANNY_AGREEMENT_SHA256,NANNY_AGREEMENT_PDF,NANNY_AGREEMENT_VERSION} from '../lib/nanny-agreement-rules'
import {agreementTemplatePdf} from '../lib/agreement-pdf'

test('visual revision preserves all agreed clauses and commercial terms with a separate immutable version',()=>{
 assert.notEqual(agreement.version,previous.version)
 assert.deepEqual(agreement.sections,previous.sections)
 assert.equal(agreement.consent,previous.consent)
 assert.equal(agreement.commissionBps,2200);assert.equal(agreement.payoutHours,24)
 assert.equal(agreement.version,NANNY_AGREEMENT_VERSION)
})
test('new letter-size PDF retains reference colors and the published bytes are reproducible',async()=>{
 assert.deepEqual([presentation.colors.navy,presentation.colors.coral,presentation.colors.green,presentation.colors.coralFill,presentation.colors.greenFill],['#193653','#e86f4e','#39765d','#f8eee9','#eaf3ee'])
 const bytes=await readFile('public'+NANNY_AGREEMENT_PDF),pdf=await PDFDocument.load(bytes)
 assert.equal(pdf.getPageCount(),9)
 for(const page of pdf.getPages())assert.deepEqual(page.getSize(),{width:612,height:792})
 assert.equal(createHash('sha256').update(await agreementTemplatePdf()).digest('hex'),NANNY_AGREEMENT_SHA256)
})
test('both formatted and previously accepted template fingerprints remain available',async()=>{
 for(const [version,template] of Object.entries(AGREEMENT_TEMPLATES)){
  const bytes=await readFile('public'+template.pdf)
  assert.equal(createHash('sha256').update(bytes).digest('hex'),template.sha256,version)
 }
})
