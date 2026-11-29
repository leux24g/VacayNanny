import BookingPage from '@/components/BookingPage'
export const metadata={title:'Book a nanny | VacayNanny'}
export default async function Page({searchParams}:{searchParams:Promise<{path?:string}>}){const {path}=await searchParams;return <BookingPage specialist={path==='specialist'}/>}
