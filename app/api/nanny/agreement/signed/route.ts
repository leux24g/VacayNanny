import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getCurrentProfile } from '@/lib/auth'
import { createServerClient } from '@/lib/supabase/service'
import { loadAgreementSummary, ownNannyApplication } from '@/lib/nanny-onboarding'
import { enqueueJob } from '@/lib/workflow-jobs'
import { limitRoute } from '@/lib/rate-limit'
import { submitOnlineAgreement, OnlineAgreementError } from '@/lib/online-agreement-submission'

export const runtime = 'nodejs'

export async function POST(request: NextRequest) {
  const profile = await getCurrentProfile()
  if (!profile?.emailConfirmed) return NextResponse.json({ error: 'Sign in again to submit your signed agreement.' }, { status: 401 })
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      if (Number(request.headers.get('content-length') || 0) > 16000) return NextResponse.json({ error: 'Signature details are too long.' }, { status: 413 })
      const body = await request.json()
      if (!body || typeof body !== 'object' || JSON.stringify(body).length > 16000) return NextResponse.json({ error: 'Enter valid signature details.' }, { status: 400 })
      const db = createServerClient()
      const blocked = await limitRoute(request, db, 'agreement', { email: profile.email })
      if (blocked) return blocked
      await submitOnlineAgreement(db, profile, body)
      return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (Number(request.headers.get('content-length') || 0) > 4.2 * 1024 * 1024) return NextResponse.json({ error: 'Choose a PDF up to 4 MB.' }, { status: 413 })
    const form = await request.formData(), file = form.get('agreement')
    if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024 || form.get('signed') !== 'true')
      return NextResponse.json({ error: 'Choose a PDF up to 4 MB and confirm that you and your witness have signed it.' }, { status: 400 })
    const bytes = Buffer.from(await file.arrayBuffer())
    if (bytes.subarray(0, 5).toString() !== '%PDF-') return NextResponse.json({ error: 'Upload a PDF file.' }, { status: 400 })
    const db = createServerClient(), app = await ownNannyApplication(db, profile)
    const blocked = await limitRoute(request,db,'agreement',{email:profile.email})
    if(blocked)return blocked
    if (!app || app.status !== 'approved') return NextResponse.json({ error: 'Your application needs approval before you return the signed agreement.' }, { status: 409 })
    if (!(await loadAgreementSummary(db, app.id))?.current) return NextResponse.json({ error: 'Read and accept the current agreement first.' }, { status: 409 })
    const path = `${app.id}/agreements/submitted-${randomUUID()}.pdf`
    await enqueueJob(db,'application_upload_cleanup',{entries:[{bucket:'nanny-documents',path}]},`agreement-upload-cleanup:${path}`)
    const uploaded = await db.storage.from('nanny-documents').upload(path, bytes, { contentType: 'application/pdf', upsert: false })
    if (uploaded.error) throw new Error('Upload failed')
    const saved = await db.rpc('submit_nanny_signed_agreement',{p_application:app.id,p_actor:profile.id,p_path:path})
    if (saved.error) {
      if(/^(23|P0001|42501)/.test(saved.error.code || ''))await db.storage.from('nanny-documents').remove([path])
      // An unknown response may have committed: cleanup checks ownership before deleting.
      throw new Error('Save failed')
    }
    return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return NextResponse.json({ error: error instanceof OnlineAgreementError ? error.message : 'Could not save the signed agreement. Your draft is retained; refresh to check its status before retrying.' }, { status: error instanceof OnlineAgreementError ? error.status : 503 }) }
}
