import 'server-only'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {PDFDocument,rgb,degrees,type PDFFont,type PDFPage} from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import document from './nanny-agreement-current.json'
import presentation from './agreement-presentation.json'

export function agreementColor(hex:string){return rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255)}
/** Shared print design for the agreement and its private acceptance evidence. */
export async function createAgreementPaper(pdf:PDFDocument,version:string){
 pdf.registerFontkit(fontkit)
 const [regular,bold,mark]=await Promise.all([
  readFile(join(process.cwd(),'app/fonts/DejaVuSans.ttf')),
  readFile(join(process.cwd(),'app/fonts/DejaVuSans-Bold.ttf')),
  readFile(join(process.cwd(),'public/brand/v2/vacaynanny-icon-original.png')),
 ])
 const font=await pdf.embedFont(regular,{subset:true}),headingFont=await pdf.embedFont(bold,{subset:true}),logo=await pdf.embedPng(mark),colors=presentation.colors
 function addPage(){
  const page=pdf.addPage([612,792]),number=pdf.getPageCount()
  page.drawText(presentation.runningHeader,{x:72,y:762,size:7.1,font,color:agreementColor(colors.muted)})
  for(const y of [754,35])page.drawLine({start:{x:72,y},end:{x:540,y},thickness:.5,color:agreementColor(colors.rule)})
  const footer=`${presentation.footer} • Page ${number}`
  page.drawText(footer,{x:(612-font.widthOfTextAtSize(footer,7))/2,y:22,size:7,font,color:agreementColor(colors.muted)})
  const versionLine=`Agreement version ${version}`
  page.drawText(versionLine,{x:(612-font.widthOfTextAtSize(versionLine,5.8))/2,y:11,size:5.8,font,color:agreementColor(colors.muted)})
  return page
 }
 function brand(page:PDFPage,top=727){
  page.drawImage(logo,{x:65,y:top-43,width:43,height:43})
  page.drawText(presentation.brandName,{x:117,y:top-17,size:17,font,color:agreementColor(colors.navy)})
  page.drawText(presentation.tagline,{x:117,y:top-37,size:7.5,font,color:agreementColor(colors.muted)})
 }
 return {font,headingFont,colors,addPage,brand}
}

export async function agreementTemplatePdf(){
 const pdf=await PDFDocument.create(),paper=await createAgreementPaper(pdf,document.version),{font,headingFont,colors}=paper
 let page=paper.addPage(),y=727
 const nextPage=()=>{page=paper.addPage();y=727}
 const ensure=(height:number)=>{if(y-height<61)nextPage()}
 const text=(value:string,{size=8.65,bold=false,color=colors.body,gap=8,indent=0,leading=13.2}:{size?:number;bold?:boolean;color?:string;gap?:number;indent?:number;leading?:number}={})=>{
  const chosen=bold?headingFont:font,lines=wrapPdfText(value,chosen,size,456-indent)
  for(const line of lines){ensure(leading);page.drawText(line,{x:78+indent,y,size,font:chosen,color:agreementColor(color)});y-=leading}
  y-=gap
 }
 const callout=(box:{title:string;text:string;tone:string})=>{
  const lines=wrapPdfText(box.text,font,8.1,444),height=20+11.7*(lines.length+1)
  ensure(height+10)
  const fill=box.tone==='coral'?colors.coralFill:box.tone==='green'?colors.greenFill:colors.neutralFill
  const border=box.tone==='coral'?colors.coralBorder:box.tone==='green'?colors.greenBorder:colors.rule
  page.drawRectangle({x:72,y:y-height,width:468,height,color:agreementColor(fill),borderWidth:.5,borderColor:agreementColor(border)})
  if(box.tone!=='neutral')page.drawLine({start:{x:72,y},end:{x:72,y:y-height},thickness:2.5,color:agreementColor(box.tone==='coral'?colors.coral:colors.green)})
  let baseline=y-18
  for(const line of [box.title,...lines]){page.drawText(line,{x:84,y:baseline,size:8.1,font,color:agreementColor(colors.calloutText)});baseline-=11.7}
  y-=height+10
 }
 const commissionTable=()=>{
  const height=104,rowHeight=26,columnWidth=152;ensure(height+12)
  const rows=[['APPROVED TIER','VACAYNANNY COMMISSION','NANNY SHARE'],['Bronze','22%','78%'],['Silver','22%','78%'],['Gold','22%','78%']]
  rows.forEach((row,index)=>{
   const top=y-index*rowHeight
   page.drawRectangle({x:78,y:top-rowHeight,width:456,height:rowHeight,color:agreementColor(index===0?colors.navy:index%2===0?colors.tableAlternate:'#ffffff'),borderColor:agreementColor(colors.rule),borderWidth:.4})
   row.forEach((value,column)=>page.drawText(value,{x:88+column*columnWidth,y:top-17,size:index===0?7.2:8.65,font:index===0?headingFont:font,color:agreementColor(index===0?'#ffffff':colors.body)}))
  })
  y-=height+14
 }
 paper.brand(page)
 y=662
 const titleLines=wrapPdfText(document.title.toUpperCase(),headingFont,9.4,468)
 for(const line of titleLines){page.drawText(line,{x:(612-headingFont.widthOfTextAtSize(line,9.4))/2,y,size:9.4,font:headingFont,color:agreementColor(colors.muted)});y-=13}
 const subtitle=presentation.subtitle
 page.drawText(subtitle,{x:(612-font.widthOfTextAtSize(subtitle,8.4))/2,y:y-4,size:8.4,font,ySkew:degrees(10),color:agreementColor(colors.muted)})
 y-=30
 for(const box of presentation.callouts)callout(box)
 y-=8
 for(const section of document.sections){
  ensure(65);text(`${section.number}. ${section.title.toUpperCase()}`,{size:11.2,bold:true,color:colors.navy,leading:14.5,gap:6})
  section.paragraphs.forEach((paragraph,index)=>{
   if(paragraph.startsWith('•')){ensure(13.2);page.drawText('•',{x:81,y,size:8.65,font,color:agreementColor(colors.body)});text(paragraph.replace(/^•\s*/,''),{indent:11,gap:4})}
   else text(paragraph)
   if(section.number===10&&index===0)commissionTable()
  });y-=7
 }
 callout(presentation.consentRecord)
 ensure(65);text(presentation.activation.title,{size:9.4,bold:true,color:colors.green,gap:4})
 text(presentation.activation.text)
 pdf.setTitle(document.title);pdf.setCreationDate(new Date('2026-12-03T00:00:00Z'));pdf.setModificationDate(new Date('2026-12-03T00:00:00Z'))
 return Buffer.from(await pdf.save())
}

export function wrapPdfText(text:string,font:PDFFont,size:number,width:number){
 const lines:string[]=[];let line=''
 const words=text.split(/\s+/).flatMap(word=>{
  if(font.widthOfTextAtSize(word,size)<=width)return [word]
  const parts:string[]=[];let part=''
  for(const char of word){if(part&&font.widthOfTextAtSize(part+char,size)>width){parts.push(part);part=''}part+=char}
  if(part)parts.push(part)
  return parts
 })
 for(const word of words){if(line&&font.widthOfTextAtSize(line+' '+word,size)>width){lines.push(line);line=word}else line+=(line?' ':'')+word}
 if(line)lines.push(line)
 return lines
}
