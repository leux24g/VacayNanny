export const APPLICATION_FIELDS={
 firstName:[0,'First name'],lastName:[0,'Last name'],dateOfBirth:[0,'Date of birth'],gender:[0,'Gender'],phone:[0,'Phone number'],email:[0,'Email address'],county:[0,'County'],town:[0,'Town / city'],languages:[0,'Languages'],bio:[0,'About you'],nationalIdNumber:[0,'National ID number'],kraPin:[0,'KRA PIN'],id_front:[0,'National ID front'],id_back:[0,'National ID back'],passport:[0,'Passport'],photo:[0,'Headshot photo'],selfie:[0,'Identity selfie'],
 cogcStatus:[1,'Police clearance status'],cogcDate:[1,'Police clearance issue date'],cogc:[1,'Police clearance document'],experienceYears:[1,'Years of experience'],ageGroups:[1,'Age groups'],services:[1,'Services'],certifications:[1,'Certifications'],certificate:[1,'Certificate documents'],swimming:[1,'Swimming'],cooking:[1,'Cooking'],tutoring:[1,'Tutoring'],driving:[1,'Driving'],specialNeeds:[1,'Special needs experience'],
 ref1Name:[2,'Reference 1 name'],ref1Relationship:[2,'Reference 1 relationship'],ref1Employer:[2,'Reference 1 employer'],ref1Phone:[2,'Reference 1 phone'],ref1Email:[2,'Reference 1 email'],ref2Name:[2,'Reference 2 name'],ref2Relationship:[2,'Reference 2 relationship'],ref2Employer:[2,'Reference 2 employer'],ref2Phone:[2,'Reference 2 phone'],ref2Email:[2,'Reference 2 email'],availableDays:[2,'Available days'],workingHours:[2,'Working hours'],willingToTravel:[2,'Travel preference'],preferredLocations:[2,'Preferred locations'],comfortablePets:[2,'Pets'],comfortableMultiple:[2,'Multiple children'],
 agreementAccepted:[3,'Agreement consent'],payoutMethod:[3,'Payout method'],payoutAccountName:[3,'Payout account holder'],payoutBankName:[3,'Bank name'],payoutAccountNumber:[3,'Payout account number'],consentBackground:[3,'Background check consent'],consentTerms:[3,'Terms and privacy consent'],consentAccuracy:[3,'Application accuracy declaration'],
} as const
export type ApplicationField=keyof typeof APPLICATION_FIELDS
export type ApplicationIssue={field:ApplicationField;step:0|1|2|3;message:string}
export function applicationIssue(field:ApplicationField,message:string):ApplicationIssue{return {field,step:APPLICATION_FIELDS[field][0],message}}
export const APPLICATION_UPLOAD_FIELDS:Record<string,ApplicationField>={headshot:'photo',nationalId:'id_front',nationalIdBack:'id_back',selfie:'selfie',cogc:'cogc',passport:'passport',certs:'certificate'}
export function mergeApplicationIssues(...groups:ApplicationIssue[][]){
 const fields=new Map<ApplicationField,ApplicationIssue>()
 for(const group of groups)for(const issue of group)if(!fields.has(issue.field))fields.set(issue.field,issue)
 const order=Object.keys(APPLICATION_FIELDS)
 return [...fields.values()].sort((a,b)=>order.indexOf(a.field)-order.indexOf(b.field))
}
export function readApplicationIssues(value:unknown):ApplicationIssue[]{
 if(!Array.isArray(value))return []
 return value.flatMap(issue=>issue&&typeof issue==='object'&&typeof issue.field==='string'&&Object.hasOwn(APPLICATION_FIELDS,issue.field)&&typeof issue.message==='string'&&issue.message.length<=1000?[applicationIssue(issue.field as ApplicationField,issue.message)]:[])
}
