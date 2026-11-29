'use client'
import {useState} from 'react'
import PageShell from './PageShell'
import BookingModal from './BookingModal'
export default function BookingPage({specialist=false}:{specialist?:boolean}){
 const [open,setOpen]=useState(true)
 return <PageShell><section className="page-hero"><h1>Book a nanny</h1><p>Standard holiday childcare or assessed specialist childcare, with one clear request process.</p><button className="btn-coral" onClick={()=>setOpen(true)}>Start your request</button></section><BookingModal open={open} onClose={()=>setOpen(false)} defaults={{childcarePath:specialist?'specialist':'standard'}}/></PageShell>
}
