'use client'
import {Children,cloneElement,createContext,isValidElement,useContext,type ReactNode,type ReactElement,type CSSProperties} from 'react'
import {type ApplicationField,type ApplicationIssue} from '@/lib/application-issues'
import styles from './ApplicationValidation.module.css'
export const ApplicationValidationContext=createContext<ApplicationIssue[]>([])
const FieldContext=createContext<ApplicationField|null>(null)
export function validationControlProps(issues:ApplicationIssue[],field:ApplicationField){
 const invalid=issues.some(issue=>issue.field===field)
 return {'aria-invalid':invalid?true:undefined,'aria-describedby':invalid?`application-error-${field}`:undefined,'data-application-control':field} as const
}
export function useApplicationControl(){const issues=useContext(ApplicationValidationContext),field=useContext(FieldContext);return field?validationControlProps(issues,field):{}}
function annotateControls(children:ReactNode,attributes:ReturnType<typeof validationControlProps>):ReactNode{
 return Children.map(children,child=>{
  if(!isValidElement(child)||typeof child.type!=='string')return child
  const element=child as ReactElement<{children?:ReactNode;'aria-describedby'?:string}>,props:{children?:ReactNode;'aria-describedby'?:string;'aria-invalid'?:boolean;'data-application-control'?:string}={}
  if(['input','select','textarea'].includes(child.type))Object.assign(props,attributes,{'aria-describedby':[element.props['aria-describedby'],attributes['aria-describedby']].filter(Boolean).join(' ')||undefined})
  if(element.props.children)props.children=annotateControls(element.props.children,attributes)
  return cloneElement(element,props)
 })
}
export function ApplicationField({field,children,className='field',style}:{field:ApplicationField;children:ReactNode;className?:string;style?:CSSProperties}){
 const issues=useContext(ApplicationValidationContext),issue=issues.find(issue=>issue.field===field),attributes=validationControlProps(issues,field)
 return <FieldContext.Provider value={field}><div style={style} id={`application-field-${field}`} data-validation-field={field} data-invalid={Boolean(issue)} tabIndex={-1} role="group" aria-describedby={issue?`application-error-${field}`:undefined} className={`${className} ${styles.field} ${issue?styles.invalid:''}`}>
  {annotateControls(children,attributes)}{issue&&<p id={`application-error-${field}`} className={styles.message}><span aria-hidden="true">!</span>{issue.message}</p>}
 </div></FieldContext.Provider>
}
export function ApplicationErrorSummary({issues,errors,onSelect}:{issues:ApplicationIssue[];errors:string[];onSelect:(issue:ApplicationIssue)=>void}){
 if(!issues.length&&!errors.length)return null
 return <div className={`step-error ${styles.summary}`} role="alert" tabIndex={-1} aria-labelledby="application-error-summary-title">
  <strong id="application-error-summary-title">Please fix the following:</strong><p>{issues.length?`${issues.length} ${issues.length===1?'field needs':'fields need'} attention. Select an item to go to it. Your answers and documents stay saved.`:'Your application has not been submitted. Your answers and selected documents are retained.'}</p>
  <ul>{issues.map(issue=><li key={issue.field}><button type="button" onClick={()=>onSelect(issue)}>Step {issue.step+1}: {issue.message}</button></li>)}{errors.map((error,index)=><li key={`general-${index}`}>{error}</li>)}</ul>
 </div>
}
