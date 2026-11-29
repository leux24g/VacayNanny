import type {ApplicationStatus,Nanny} from './types'
export function applicationStatusLabel(status:ApplicationStatus|string){return ({pending:'Submitted',reviewing:'Under review',changes_requested:'Changes requested',approved:'Approved: pending activation',rejected:'Rejected',interview:'Under review'} as Record<string,string>)[status]||status}
export function publicationStatus(nanny:Pick<Nanny,'is_active'|'is_suspended'> & {review_status?:string}){
 if(nanny.is_suspended)return {label:'SUSPENDED',tone:'suspended'}
 if(nanny.is_active)return {label:'LIVE',tone:'live'}
 if(nanny.review_status==='pending')return {label:'PENDING APPROVAL',tone:'pending'}
 if(['reviewing','changes_requested','interview'].includes(nanny.review_status||''))return {label:'REQUIRES REVIEW',tone:'pending'}
 return {label:'UNPUBLISHED',tone:'unpublished'}
}
