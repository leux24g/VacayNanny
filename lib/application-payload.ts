import type {NannyDraft} from './application-draft'
export function nannyApplicationPayload(d:NannyDraft,existingApplicationId?:string,fallbackSubmissionKey?:string){
 return {
  submissionKey:d.submissionKey||fallbackSubmissionKey,existingApplicationId,
  firstName:d.firstName.trim(),lastName:d.lastName.trim(),fullName:`${d.firstName.trim()} ${d.lastName.trim()}`.trim(),
  dateOfBirth:d.dob,phone:d.phone,countryCode:d.countryCode,email:d.email,gender:d.gender,languages:d.languages,county:d.county,town:d.town,
  nationalIdNumber:d.idNumber,kraPin:d.kraPin,cogcStatus:d.cogcStatus,cogcDate:d.cogcDate||null,experienceYears:d.expYears,ageGroups:d.ageGroups,services:d.services,bio:d.bio,certifications:d.certifications.filter(Boolean),
  ref1Name:d.ref1Name,ref1Relationship:d.ref1Rel,ref1Phone:d.ref1Phone,ref1Email:d.ref1Email,ref1Employer:d.ref1Employer,ref1Contact:d.ref1Contact,
  ref2Name:d.ref2Name,ref2Relationship:d.ref2Rel,ref2Phone:d.ref2Phone,ref2Email:d.ref2Email,ref2Employer:d.ref2Employer,ref2Contact:d.ref2Contact,
  availableDays:d.availDays,workingHoursAnytime:d.workingHoursAnytime,earliestStart:d.workingHoursAnytime?null:d.earliestStart,latestEnd:d.workingHoursAnytime?null:d.latestEnd,
  willingToTravel:d.willingTravel,preferredLocations:d.prefLocations,comfortablePets:d.comfortPets,comfortableMultiple:d.comfortMultiple,
  swimming:d.swimming,cooking:d.cooking,tutoring:d.tutoring,driving:d.driving,specialNeeds:d.specialNeeds,
  consentBackground:d.consent1,consentTerms:d.consent2,consentAccuracy:d.consent3,
  agreementAccepted:d.agreement.agreementAccepted,agreementVersion:d.agreement.agreementVersion,payoutMethod:d.agreement.payoutMethod,payoutAccountName:d.agreement.payoutAccountName,payoutAccountNumber:d.agreement.payoutAccountNumber,payoutBankName:d.agreement.payoutBankName,
 }
}
