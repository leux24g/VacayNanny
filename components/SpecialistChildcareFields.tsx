'use client'
import {SUPPORT_NEEDS,supportQuestions,type SpecialistSupport} from '@/lib/specialist-childcare'
export default function SpecialistChildcareFields({value,onChange}:{value:SpecialistSupport;onChange:(v:SpecialistSupport)=>void}){
 const q=supportQuestions(value.needs)
 const question=(key:keyof SpecialistSupport,label:string,required=false)=><label className="mfield">{label}<textarea required={required} maxLength={2000} value={String(value[key]||'')} onChange={e=>onChange({...value,[key]:e.target.value})}/></label>
 return <fieldset className="form-card"><legend>Additional childcare support</legend><p>Select relevant needs. Our team assesses the request and confirms a care plan and price before any commitment.</p><div className="check-grid">{SUPPORT_NEEDS.map(need=><label className="force-assign" key={need}><input type="checkbox" checked={value.needs.includes(need)} onChange={e=>onChange({...value,needs:e.target.checked?[...value.needs,need]:value.needs.filter(n=>n!==need)})}/>{need}</label>)}</div>
 {value.needs.includes('Other support needs')&&question('otherDetails','Other support needs',true)}{question('assistance','What assistance does your child need?',true)}
 {q.mobility&&question('mobility','Mobility and physical support (state none if not needed)',true)}{q.communication&&question('communication','Communication preferences and support',true)}
 <label className="force-assign"><input type="checkbox" checked={value.feedingRequired} onChange={e=>onChange({...value,feedingRequired:e.target.checked})}/>Feeding assistance is needed</label>{value.feedingRequired&&question('feeding','Feeding assistance and existing instructions',true)}
 {question('medication','Existing medication or care routines (optional)')}{q.equipment&&question('equipment','Equipment requirements (state none if not needed)',true)}{question('emergency','Emergency instructions and existing care plan (state none if not applicable)',true)}
 <p>Clinical nursing and adult care use their separate assessed enquiry paths.</p></fieldset>
}
