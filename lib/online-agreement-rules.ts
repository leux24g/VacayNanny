import { NANNY_AGREEMENT_VERSION } from './nanny-agreement-rules'

export type OnlineSignatureFields = {
  signerName: string
  witnessName: string
  witnessSignature: string
  signatureConsent: boolean
  witnessConsent: boolean
  agreementVersion: string
}
export const EMPTY_SIGNATURE: OnlineSignatureFields = {
  signerName: '', witnessName: '', witnessSignature: '', signatureConsent: false,
  witnessConsent: false, agreementVersion: NANNY_AGREEMENT_VERSION,
}
const normalized = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()
export function validateOnlineSignature(body: Record<string, unknown>, legalName: string) {
  const text = (key: string) => typeof body[key] === 'string' ? String(body[key]).trim() : ''
  const errors: string[] = []
  if (body.agreementVersion !== NANNY_AGREEMENT_VERSION) errors.push('Read the current agreement before signing.')
  if (!text('signerName') || text('signerName').length > 120 || normalized(text('signerName')) !== normalized(legalName)) errors.push('Sign with the full legal name from your application.')
  if (body.signatureConsent !== true) errors.push('Confirm that your typed name is your electronic signature.')
  if (text('witnessName').length < 2 || text('witnessName').length > 120 || normalized(text('witnessName')) === normalized(legalName)) errors.push('An independent witness must enter their own full name.')
  if (!text('witnessSignature') || text('witnessSignature').length > 120 || normalized(text('witnessSignature')) !== normalized(text('witnessName'))) errors.push('The witness must sign using their own full name.')
  if (body.witnessConsent !== true) errors.push('Your witness must confirm that they witnessed your signature and signed personally.')
  return errors
}
