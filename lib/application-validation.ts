import {validIsoDate,todayInNairobi} from './booking-validation'
import {DAYS_OF_WEEK} from './constants'
import {agreementIssues} from './nanny-agreement-rules'
import {workingHoursError} from './working-hours'
import {APPLICATION_FIELDS,applicationIssue,mergeApplicationIssues,type ApplicationField,type ApplicationIssue} from './application-issues'

export function normalizedApplicationPhone(phone:string,countryCode='+254'){
 const country=countryCode.replace(/\D/g,''),digits=phone.replace(/\D/g,'')
 return country+(digits.startsWith(country)?digits.slice(country.length):digits.replace(/^0/,''))
}
function validPhone(phone:string,countryCode:string){
 const normalized=normalizedApplicationPhone(phone,countryCode||'+254')
 return (!countryCode||countryCode==='+254')?/^254[17]\d{8}$/.test(normalized):/^\d{8,15}$/.test(normalized)
}
export function applicationIssues(body:Record<string,unknown>,fileKinds:Iterable<string>,now=new Date()):ApplicationIssue[]{
 const issues:ApplicationIssue[]=[],add=(field:ApplicationField,message:string)=>{if(!issues.some(i=>i.field===field))issues.push(applicationIssue(field,message))}
 const text=(key:string)=>typeof body[key]==='string'?String(body[key]).trim():''
 const list=(key:string)=>Array.isArray(body[key])?(body[key] as unknown[]).filter(v=>typeof v==='string'&&v.trim()):[]
 if('firstName' in body||'lastName' in body){if(!text('firstName'))add('firstName','First name is required.');if(!text('lastName'))add('lastName','Last name is required.')}
 if(text('fullName').length<2||text('fullName').length>120)add('firstName','Enter your full legal name in Personal Information (2–120 characters).')
 for(const [field,label] of Object.entries({gender:'Gender',county:'County',town:'Town / city',nationalIdNumber:'National ID number',cogcStatus:'Police clearance status',willingToTravel:'Travel preference'}))if(!text(field))add(field as ApplicationField,`${label} is required.`)
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text('email')))add('email',text('email')?'Enter a valid email address.':'Email address is required.')
 if(!validPhone(text('phone'),text('countryCode')))add('phone',text('phone')?'Enter a valid phone number for the selected country.':'Phone number is required.')
 const today=todayInNairobi(now),cutoff=new Date(today+'T00:00:00Z');cutoff.setUTCFullYear(cutoff.getUTCFullYear()-21)
 const dob=text('dateOfBirth')
 if(!validIsoDate(dob)||Date.parse(dob)>cutoff.getTime()||Date.parse(dob)<Date.parse(today)-110*365.25*86400000)add('dateOfBirth',dob?'Applicants must be at least 21 years old with a valid date of birth.':'Date of birth is required. Applicants must be at least 21 years old.')
 const cogcDate=text('cogcDate')
 if(['yes','have'].includes(text('cogcStatus'))&&cogcDate&&(!validIsoDate(cogcDate)||cogcDate>today))add('cogcDate','Choose a valid police clearance issue date that is not in the future.')
 for(const [field,label] of Object.entries({languages:'language',ageGroups:'age group',services:'service',availableDays:'available day'}))if(!list(field).length)add(field as ApplicationField,`Select at least one ${label}.`)
 if(list('availableDays').some(v=>!DAYS_OF_WEEK.includes(v as typeof DAYS_OF_WEEK[number])))add('availableDays','Choose valid available days.')
 if(!/^\d{1,2}$/.test(text('experienceYears')))add('experienceYears','Choose your years of childcare experience.')
 for(const index of [1,2] as const){
  const name=`ref${index}Name` as const,rel=`ref${index}Relationship` as const,phone=`ref${index}Phone` as const,email=`ref${index}Email` as const
  if(!text(name))add(name,`Reference ${index} name is required.`)
  if(!text(rel))add(rel,`Choose your relationship to reference ${index}.`)
  if(!validPhone(text(phone),text(`ref${index}Contact`)))add(phone,`Enter a valid phone number for reference ${index}.`)
  if(text(email)&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text(email)))add(email,`Enter a valid email address for reference ${index}, or leave it blank.`)
 }
 if(text('ref1Phone')&&text('ref2Phone')&&normalizedApplicationPhone(text('ref1Phone'),text('ref1Contact')||'+254')===normalizedApplicationPhone(text('ref2Phone'),text('ref2Contact')||'+254'))for(const field of ['ref1Phone','ref2Phone'] as const)add(field,'Provide two different reference phone numbers.')
 if(text('ref1Email')&&text('ref1Email').toLowerCase()===text('ref2Email').toLowerCase())for(const field of ['ref1Email','ref2Email'] as const)add(field,'Provide two different reference emails.')
 const hours=workingHoursError(body.workingHoursAnytime,body.earliestStart,body.latestEnd);if(hours)add('workingHours',hours)
 for(const [field,message] of Object.entries({consentBackground:'Please consent to background checks.',consentTerms:'Please accept the Terms of Service and Privacy Policy.',consentAccuracy:'Please confirm the accuracy of your application.'}))if(body[field]!==true)add(field as ApplicationField,message)
 const kinds=new Set(fileKinds)
 for(const [field,label] of Object.entries({photo:'Passport-style photo',id_front:'National ID front',id_back:'National ID back',selfie:'Identity selfie'}))if(!kinds.has(field))add(field as ApplicationField,`${label} is required.`)
 if(['yes','have'].includes(text('cogcStatus'))&&!kinds.has('cogc'))add('cogc','Upload the police clearance certificate you declared.')
 for(const field of Object.keys(APPLICATION_FIELDS) as ApplicationField[]){
  if(field.startsWith('payout'))continue
  const value=body[field],limit=field==='bio'?2000:field==='firstName'||field==='lastName'?120:300
  if(typeof value==='string'&&value.length>limit)add(field,`${APPLICATION_FIELDS[field][1]} must be ${limit} characters or fewer.`)
  if(Array.isArray(value)&&(value.length>30||value.some(item=>typeof item!=='string'||item.length>150)))add(field,`${APPLICATION_FIELDS[field][1]} contains invalid choices. Review your selections.`)
 }
 return mergeApplicationIssues(issues,agreementIssues(body))
}
export function validateApplication(body:Record<string,unknown>,fileKinds:Iterable<string>,now=new Date()):string[]{return [...new Set(applicationIssues(body,fileKinds,now).map(issue=>issue.message))]}
