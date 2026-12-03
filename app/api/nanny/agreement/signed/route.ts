import { NextResponse } from 'next/server'
export async function POST() { return NextResponse.json({error:'Separate signatures have been removed. Read and accept the current agreement in your nanny application or portal.'},{status:410}) }
