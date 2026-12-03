import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { PDFDocument, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { NANNY_AGREEMENT_PDF, NANNY_AGREEMENT_SHA256, NANNY_AGREEMENT_VERSION } from './nanny-agreement-rules'
import type { AgreementDetails } from './nanny-onboarding'
import type { OnlineSignatureFields } from './online-agreement-rules'

export type OnlineAgreementRecord = {
  applicationId: string; actorId: string; email: string; signedAt: string; approvedTier: string
  details: AgreementDetails; signatures: OnlineSignatureFields
}
export async function generateOnlineAgreement(record: OnlineAgreementRecord) {
  const template = await readFile(join(process.cwd(), 'public', NANNY_AGREEMENT_PDF))
  if (createHash('sha256').update(template).digest('hex') !== NANNY_AGREEMENT_SHA256) throw new Error('Agreement template version mismatch.')
  const pdf = await PDFDocument.load(template)
  pdf.registerFontkit(fontkit)
  const font = await pdf.embedFont(await readFile(join(process.cwd(), 'app/fonts/DejaVuSans.ttf')), { subset: true })
  const page = pdf.addPage([595.28, 841.89])
  let y = 790
  const line = (label: string, value: string) => {
    page.drawText(label, { x: 42, y, size: 9, font, color: rgb(.29, .37, .43) }); y -= 18
    // Bound every value to the printable width, preserving the exact Unicode text.
    const size = Math.min(11, 510 / Math.max(1, font.widthOfTextAtSize(value, 1)))
    page.drawText(value, { x: 42, y, size, font, color: rgb(.09, .2, .3) }); y -= 26
  }
  line('VACAYNANNY — COMPLETED ONLINE AGREEMENT', 'Electronic signature and completed personal details')
  line('Agreement version and original document SHA-256', NANNY_AGREEMENT_VERSION + ' | ' + NANNY_AGREEMENT_SHA256)
  line('Application reference', record.applicationId)
  line('Full legal name / national identity number', record.details.fullName + ' / ' + record.details.nationalIdNumber)
  line('Email / phone', record.details.email + ' / ' + record.details.phone)
  line('Approved tier', record.approvedTier)
  line('Payout method / account holder', record.details.payoutMethod + ' / ' + record.details.payoutAccountName)
  line('Payout number / bank', record.details.payoutAccountNumber + (record.details.payoutBankName ? ' / ' + record.details.payoutBankName : ''))
  line('Nanny electronic signature — intentional typed signature', record.signatures.signerName.trim())
  line('Witness name / witness electronic signature', record.signatures.witnessName.trim() + ' / ' + record.signatures.witnessSignature.trim())
  line('Signed on (Africa/Nairobi)', new Date(record.signedAt).toLocaleString('en-GB', { timeZone: 'Africa/Nairobi' }) + ' EAT')
  line('Verified signing account', record.actorId + ' / ' + record.email)
  line('Consent', 'Both signers explicitly confirmed their intent to sign; the witness confirmed personal witnessing.')
  line('VacayNanny review and activation', 'Pending separate owner review. Signing alone does not activate the profile.')
  page.drawText('This completed record accompanies all original agreement pages. A copy is available in the nanny portal.', { x: 42, y: 75, size: 8, font })
  await pdf.attach(Buffer.from(JSON.stringify({ ...record, agreementVersion: NANNY_AGREEMENT_VERSION, documentSha256: NANNY_AGREEMENT_SHA256 })), 'online-signature-record.json', { mimeType: 'application/json', description: 'Completed agreement and explicit signature evidence', creationDate: new Date(record.signedAt) })
  pdf.setTitle('VacayNanny completed nanny agreement')
  return Buffer.from(await pdf.save())
}
