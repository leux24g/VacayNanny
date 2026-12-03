import localFont from 'next/font/local'
export const agreementFont=localFont({
  src:[
    {path:'../app/fonts/DejaVuSans.ttf',weight:'400',style:'normal'},
    {path:'../app/fonts/DejaVuSans-Bold.ttf',weight:'700',style:'normal'},
  ],
  display:'swap',preload:false,
})
