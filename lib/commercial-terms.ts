/** New bookings use these terms; stored historical terms are never inferred. */
export const COMMISSION_BPS = 2200
export const NANNY_SHARE_BPS = 7800
export const PAYOUT_WINDOW_HOURS = 24
export const COMMERCIAL_TERMS_VERSION = '2026-12-03-flat-22'

export function calculateAllocation(grossSubunit: number, nannyCount = 1, slot = 1) {
  if (!Number.isSafeInteger(grossSubunit) || grossSubunit < 0 || !Number.isInteger(nannyCount) || nannyCount < 1 || !Number.isInteger(slot) || slot < 1 || slot > nannyCount)
    throw new Error('Provide a valid booking amount and assignment slot.')
  const commissionTotal = Number((BigInt(grossSubunit)*BigInt(COMMISSION_BPS)+BigInt(5000))/BigInt(10000))
  const portion = (amount: number) => Math.floor(amount / nannyCount) + (slot <= amount % nannyCount ? 1 : 0)
  const gross = portion(grossSubunit), commission = portion(commissionTotal)
  return { grossSubunit: gross, commissionSubunit: commission, nannySubunit: gross - commission, commissionTotal, nannyTotal: grossSubunit - commissionTotal }
}
