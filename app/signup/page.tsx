import Nav from '@/components/Nav'
import AuthVisual from '@/components/AuthVisual'
import EmailOtpForm from '@/components/EmailOtpForm'
import { redirect } from 'next/navigation'
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ role?: string; next?: string }> }) {
  const { role, next } = await searchParams
  if (role === 'nanny') redirect('/become-a-nanny')
  return (
    <>
      <Nav />
      <main className="login-stage" id="main-content">
        <AuthVisual />
        <div className="login-panel">
          <EmailOtpForm next={next} purpose="signup" initialRole={role === 'nanny' ? 'nanny' : 'parent'} />
        </div>
      </main>
    </>
  )
}
