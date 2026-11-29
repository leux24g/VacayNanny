import type {SupabaseClient} from '@supabase/supabase-js'
import type {OpsTask} from '@/components/AdminWorkflowTasks'

/** Newer resolved work must never push an older unresolved follow-up out of view. */
export async function loadOpsTasks(db:SupabaseClient):Promise<OpsTask[]> {
 const open:OpsTask[]=[]
 for(let offset=0;;offset+=200){
  const page=await db.from('ops_tasks').select('*').in('status',['open','acknowledged']).order('created_at',{ascending:true}).order('id').range(offset,offset+199)
  if(page.error)throw new Error('Follow-ups could not be loaded.')
  open.push(...(page.data||[]) as OpsTask[])
  if(!page.data||page.data.length<200)break
 }
 const recent=await db.from('ops_tasks').select('*').eq('status','resolved').order('resolved_at',{ascending:false}).limit(200)
 if(recent.error)throw new Error('Resolved follow-ups could not be loaded.')
 return [...open,...(recent.data||[]) as OpsTask[]]
}
