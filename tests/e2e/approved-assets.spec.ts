import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

test('the approved original sun is used in the favicon, wordmark and public headers',async({page,request})=>{
  const original=await readFile('public/brand/v2/vacaynanny-icon-original.png')
  const expected='a97d2f6cfa6e12d2c85db64361b69abe97ed0360e68ab3eca86793d062dc4be1'
  expect(createHash('sha256').update(original).digest('hex')).toBe(expected)
  const favicon=await request.get('/favicon.ico')
  expect(favicon.status()).toBe(200)
  expect(await favicon.body()).toEqual(await readFile('app/favicon.ico'))
  for(const path of ['/icon.svg','/favicon.svg','/brand/v2/vacaynanny-logo.svg']){
    const response=await request.get(path);expect(response.status()).toBe(200)
    const encoded=(await response.text()).match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)?.[1]
    expect(encoded,path).toBeTruthy()
    expect(createHash('sha256').update(Buffer.from(encoded!,'base64')).digest('hex'),path).toBe(expected)
  }
  for(const path of ['/','/login','/become-a-nanny']){
    await page.goto(path)
    const logo=page.locator('.nav-logo img').first()
    await expect(logo).toHaveAttribute('src','/brand/v2/vacaynanny-logo.svg')
    await expect(logo).toHaveAttribute('alt','VacayNanny')
    await logo.evaluate(el=>(el as HTMLImageElement).decode())
  }
})

test('the complete hero photograph keeps the family, both children and nanny within the visible frame',async({page},info)=>{
  for(const width of [320,390,768,1024,1440,2560]){
    await page.setViewportSize({width,height:1000})
    await page.goto('/')
    const image=page.getByRole('group',{name:'Family holiday moments'}).locator('img')
    await expect(image).toHaveAttribute('src',/family-complete/)
    await image.evaluate(el=>(el as HTMLImageElement).decode())
    const bounds=await image.evaluate(el=>{
      const img=el as HTMLImageElement,box=img.getBoundingClientRect(),style=getComputedStyle(img)
      const scale=Math.max(box.width/1554,box.height/1012)
      const offsetX=box.width-1554*scale,offsetY=(box.height-1012*scale)/2
      return {fit:style.objectFit,position:style.objectPosition,
        left:420*scale+offsetX,right:1537*scale+offsetX,top:46*scale+offsetY,bottom:966*scale+offsetY,
        width:box.width,height:box.height}
    })
    expect(bounds.position).toBe('100% 50%')
    expect(bounds.left,`${width}px: father is visible`).toBeGreaterThanOrEqual(-1)
    expect(bounds.right,`${width}px: nanny is visible`).toBeLessThanOrEqual(bounds.width+1)
    expect(bounds.top,`${width}px: full arch is visible`).toBeGreaterThanOrEqual(-1)
    expect(bounds.bottom,`${width}px: full figures are visible`).toBeLessThanOrEqual(bounds.height+1)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`${width}px layout`).toBe(true)
    if(width===390||width===1440)await page.screenshot({path:info.outputPath(`approved-hero-${width}.png`),fullPage:true})
  }
})
