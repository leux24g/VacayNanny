import { NextRequest, NextResponse } from 'next/server'
import { requireOwnerProfile } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/service'
import { agreementPath,downloadAgreement } from '@/lib/agreement-history'
export async function POST() { return NextResponse.json({error:'Accepted agreements are generated automatically from the nanny’s consent. Separate signatures and uploads are no longer required.'},{status:410}) }
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}) {
 if (!(await requireOwnerProfile())) return new NextResponse('Owner access is required for confidential agreements.',{status:403})
 try {
  const {id}=await params,db=createServerClient()
  const path=await agreementPath(db,id,request.nextUrl.searchParams.get('recordId'),request.nextUrl.searchParams.get('legacy')==='true' || request.nextUrl.searchParams.get('submitted')==='true')
  if (!path) return new NextResponse('Agreement not found.',{status:404})
  if (path==='preparing') return new NextResponse('Your accepted agreement is being generated. Refresh shortly.',{status:202,headers:{'Cache-Control':'private, no-store'}})
  const file=await downloadAgreement(db,id,path)
  return new NextResponse(new Uint8Array(file),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="accepted-vacaynanny-agreement.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 } catch { return new NextResponse('Agreement download is temporarily unavailable.',{status:503}) }
}
