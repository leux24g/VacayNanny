export type PaystackSettlement = {
  id: number
  status: 'pending' | 'success' | 'failed'
  currency: string
  total_amount: number
  effective_amount: number
  total_fees: number
  total_processed: number
  settlement_date: string
}

export type SettlementMonitor = {
  initialized: boolean
  last_success_at: string | null
  last_error: string | null
  checked_count: number
}

export type SettlementOverview = {
  records: PaystackSettlement[]
  monitor: SettlementMonitor | null
  unavailable?: boolean
  stale?: boolean
}
