import {applicationIssue,type ApplicationIssue} from './application-issues'
import agreementDocument from './nanny-agreement-current.json'
export const NANNY_AGREEMENT_CONSENT=agreementDocument.consent
export const NANNY_AGREEMENT_VERSION = '2026-12-03-consent-22-formatted'
export const NANNY_AGREEMENT_SHA256 = '5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975'
export const NANNY_AGREEMENT_PDF = '/documents/vacaynanny-nanny-agreement-2026-12-03-formatted.pdf'

export type AgreementFields = {
  agreementAccepted: boolean
  agreementVersion: string
  payoutMethod: string
  payoutAccountName: string
  payoutAccountNumber: string
  payoutBankName: string
}

export const EMPTY_AGREEMENT: AgreementFields = {
  agreementAccepted: false, agreementVersion: NANNY_AGREEMENT_VERSION,
  payoutMethod: '', payoutAccountName: '',
  payoutAccountNumber: '', payoutBankName: '',
}

export function agreementIssues(body:Record<string,unknown>):ApplicationIssue[]{
 const errors:ApplicationIssue[]=[],text=(key:string)=>typeof body[key]==='string'?String(body[key]).trim():''
 if(body.agreementAccepted!==true)errors.push(applicationIssue('agreementAccepted','Read the nanny agreement and tick that you have read, understood and accepted it.'))
 else if(body.agreementVersion!==NANNY_AGREEMENT_VERSION)errors.push(applicationIssue('agreementAccepted','The agreement has been updated. Refresh this page to review the current version; your draft answers will be retained.'))
 if(!['mpesa','bank'].includes(text('payoutMethod')))errors.push(applicationIssue('payoutMethod','Choose M-Pesa or a bank account for payouts.'))
 if(text('payoutAccountName').length<2||text('payoutAccountName').length>120)errors.push(applicationIssue('payoutAccountName','Enter the payout account holder’s name (2–120 characters).'))
 const number=text('payoutAccountNumber').replace(/[\s-]/g,'')
 if(text('payoutMethod')==='mpesa'?!/^(?:\+?254|0)?[17]\d{8}$/.test(number):text('payoutMethod')==='bank'?!/^[a-zA-Z0-9]{5,34}$/.test(number):false)errors.push(applicationIssue('payoutAccountNumber',text('payoutMethod')==='mpesa'?'Enter a valid Kenyan M-Pesa number.':'Enter a valid bank account number (5–34 letters or digits).'))
 if(text('payoutMethod')==='bank'&&(text('payoutBankName').length<2||text('payoutBankName').length>100))errors.push(applicationIssue('payoutBankName','Enter the bank name (2–100 characters).'))
 return errors
}
export function validateAgreement(body:Record<string,unknown>):string[]{return agreementIssues(body).map(issue=>issue.message)}

export const TIER_COMMISSION = {
  bronze: { commission: '22%', payout: '78%' },
  silver: { commission: '22%', payout: '78%' },
  gold: { commission: '22%', payout: '78%' },
} as const
