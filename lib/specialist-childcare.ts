export const SUPPORT_NEEDS=['Autism','ADHD','Cerebral palsy','Down syndrome','Developmental delays','Physical disabilities','Speech / communication support','Epilepsy / seizure-related care','Other support needs'] as const
export type SpecialistSupport={needs:string[];otherDetails:string;assistance:string;mobility:string;communication:string;feedingRequired:boolean;feeding:string;medication:string;equipment:string;emergency:string}
export const EMPTY_SUPPORT:SpecialistSupport={needs:[],otherDetails:'',assistance:'',mobility:'',communication:'',feedingRequired:false,feeding:'',medication:'',equipment:'',emergency:''}
export function supportQuestions(needs:string[]){return {mobility:needs.some(n=>['Cerebral palsy','Physical disabilities','Down syndrome'].includes(n)),communication:needs.some(n=>['Autism','ADHD','Speech / communication support','Developmental delays','Down syndrome'].includes(n)),equipment:needs.some(n=>['Cerebral palsy','Physical disabilities','Epilepsy / seizure-related care'].includes(n))}}
export function validateSupport(value:unknown):string|null{
 if(!value||typeof value!=='object')return 'Select the additional support needed.'
 const s=value as SpecialistSupport
 if(typeof s.feedingRequired!=='boolean'||['otherDetails','assistance','mobility','communication','feeding','medication','equipment','emergency'].some(k=>typeof (s as unknown as Record<string,unknown>)[k]!=='string'))return 'Provide valid support answers.'
 if(!Array.isArray(s.needs)||!s.needs.length||s.needs.some(n=>!(SUPPORT_NEEDS as readonly string[]).includes(n))||new Set(s.needs).size!==s.needs.length)return 'Select the additional support needed.'
 if(Object.values(s).some(v=>typeof v==='string'&&v.length>2000))return 'Keep each support answer within 2,000 characters.'
 for(const key of ['assistance','emergency'] as const)if(typeof s[key]!=='string'||s[key].trim().length<5)return key==='assistance'?'Describe the assistance your child needs.':'Provide emergency instructions or say that there are no additional instructions.'
 if(s.needs.includes('Other support needs')&&!s.otherDetails?.trim())return 'Describe the other support needed.'
 const questions=supportQuestions(s.needs)
 for(const key of ['mobility','communication','equipment'] as const)if(questions[key]&&!s[key]?.trim())return `Describe ${key} needs, or state none.`
 if(s.feedingRequired&&!s.feeding?.trim())return 'Describe the feeding assistance required.'
 return null
}
