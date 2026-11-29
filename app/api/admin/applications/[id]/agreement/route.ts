import {NextRequest,NextResponse} from 'next/server'
import {randomUUID} from 'node:crypto'
import {requireAdminProfile,requireOwnerProfile} from '@/lib/auth'
import {createServerClient} from '@/lib/supabase/service'
import {enqueueJob} from '@/lib/workflow-jobs'
export async function POST(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const admin=await requireAdminProfile();if(!admin)return NextResponse.json({error:'Unauthorized'},{status:401})
 try{
  if(Number(request.headers.get('content-length')||0)>4.2*1024*1024)return NextResponse.json({error:'Choose a PDF up to 4 MB.'},{status:413})
  const {id}=await params,form=await request.formData(),file=form.get('agreement'),db=createServerClient(),review=form.get('reviewed')==='true'
  if(review&&!admin.is_owner)return NextResponse.json({error:'The owner reviews signatures and confidential payout details.'},{status:403})
  const app=await db.from('nanny_applications').select('status,agreement_submitted_path').eq('id',id).maybeSingle()
  if(app.error||!app.data)return NextResponse.json({error:'Application unavailable.'},{status:404})
  if(app.data.status==='rejected')return NextResponse.json({error:'A rejected application cannot receive an agreement.'},{status:409})
  if(review&&app.data.status!=='approved')return NextResponse.json({error:'Approve the application before reviewing its signed agreement. You can upload the PDF first.'},{status:409})
  let path:string|undefined,name='Signed agreement.pdf'
  if(file instanceof File&&file.size>0){
   if(file.size>4*1024*1024)return NextResponse.json({error:'The signed PDF must be up to 4 MB.'},{status:400})
   const bytes=Buffer.from(await file.arrayBuffer());if(bytes.subarray(0,5).toString()!=='%PDF-'||(file.type&&file.type!=='application/pdf'))return NextResponse.json({error:'Choose a valid PDF document.'},{status:400})
   path=`${id}/agreements/${randomUUID()}.pdf`;name=file.name.replace(/[\r\n]/g,'').slice(0,200)
   await enqueueJob(db,'application_upload_cleanup',{entries:[{bucket:'nanny-documents',path}]},`agreement-upload-cleanup:${path}`)
   const upload=await db.storage.from('nanny-documents').upload(path,bytes,{contentType:'application/pdf',upsert:false});if(upload.error)throw new Error('Upload failed')
   const staged=await db.rpc('stage_nanny_agreement',{p_id:id,p_actor:admin.id,p_path:path,p_name:name});if(staged.error)return NextResponse.json({error:staged.error.message},{status:409})
  }else if(form.get('useSubmitted')==='true')path=app.data.agreement_submitted_path||undefined
  if(!path)return NextResponse.json({error:'Choose a signed PDF or the previously submitted copy.'},{status:400})
  if(review){const recorded=await db.rpc('record_nanny_agreement',{p_id:id,p_actor:admin.id,p_path:path});if(recorded.error)return NextResponse.json({error:recorded.error.message},{status:409})}
  return NextResponse.json({success:true,fileName:name,message:review?'Signed agreement reviewed and saved. Activation remains a separate action.':'Signed PDF uploaded. Application approval and owner review are required before activation.'})
 }catch{return NextResponse.json({error:'Could not save the signed PDF. Keep your file and retry.'},{status:503})}
}
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 if(!(await requireOwnerProfile()))return new NextResponse('Owner access is required for signed documents containing payout details.',{status:403})
 try{
  const {id}=await params,db=createServerClient(),app=await db.from('nanny_applications').select('agreement_signed_path,agreement_submitted_path').eq('id',id).maybeSingle()
  if(app.error)throw new Error('Lookup failed')
  const path=request.nextUrl.searchParams.get('submitted')==='true'?app.data?.agreement_submitted_path:app.data?.agreement_signed_path
  if(!path)return new NextResponse('Agreement not found.',{status:404})
  const file=await db.storage.from('nanny-documents').download(path);if(file.error||!file.data)throw new Error('Download failed')
  return new NextResponse(file.data,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="signed-vacaynanny-agreement.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})
 }catch{return new NextResponse('Agreement download is temporarily unavailable.',{status:503})}
}
