-- The unchanged 22%/78% consent terms remain valid across these two visual versions.
-- Visual revision only. Preserve all acceptance rows, original PDFs and financial terms.

CREATE OR REPLACE FUNCTION public.complete_existing_application(p_id uuid, p_actor uuid, p_row jsonb, p_references jsonb, p_documents jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.nanny_applications; fresh public.nanny_applications; item jsonb; acceptance jsonb=p_row->'agreement_acceptance';
begin
 select * into a from public.nanny_applications where id=p_id for update;
 if not found or a.legacy_nanny_id is null or a.user_id is distinct from p_actor or public.otp_email_user(a.email) is distinct from p_actor or lower(a.email) is distinct from lower(p_row->>'email') then raise insufficient_privilege; end if;
 if a.legacy_completed_at is not null then
  if a.submission_key=(p_row->>'submission_key')::uuid then return jsonb_build_object('id',a.id,'agreementRecordId',(select id from public.nanny_agreement_records where application_id=a.id order by accepted_at desc limit 1)); end if;
  raise exception 'Your complete onboarding has already been submitted. Contact the team for corrections.';
 end if;
 if a.status='rejected' then raise exception 'Contact the team about this application decision.'; end if;
 if not coalesce((p_row->>'consent_background')::boolean,false) or not coalesce((p_row->>'consent_terms')::boolean,false) or not coalesce((p_row->>'consent_accuracy')::boolean,false) then raise exception 'All consents are required.'; end if;
 if nullif(trim(p_row->>'national_id_number'),'') is null or nullif(trim(p_row->>'phone'),'') is null or nullif(trim(p_row->>'full_name'),'') is null or p_row->>'date_of_birth' is null or (p_row->>'date_of_birth')::date > current_date-interval '21 years' then raise exception 'Complete your legal details and valid adult date of birth.'; end if;
 if acceptance->>'consent_accepted' is distinct from 'true' or acceptance->>'version' is distinct from '2026-12-03-consent-22-formatted' or acceptance->>'document_sha256' is distinct from '5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975' or lower(regexp_replace(trim(acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(p_row->>'full_name'),'\s+',' ','g')) then raise exception 'Read and accept the current agreement using your legal name.'; end if;
 if jsonb_array_length(p_references)<>2 then raise exception 'Two references are required.'; end if;
 if exists(select kind from unnest(array['photo','id_front','id_back','selfie']) kind where not exists(select 1 from jsonb_array_elements(p_documents) d where d->>'kind'=kind)) then raise exception 'Required identity documents are missing.'; end if;
 if exists(select 1 from jsonb_array_elements(p_documents) d where d->>'storage_path' not like 'nanny-documents/'||a.id::text||'/%') then raise exception 'Invalid document ownership.'; end if;
 fresh=jsonb_populate_record(a,p_row);
 update public.nanny_applications set full_name=fresh.full_name,
 date_of_birth=fresh.date_of_birth,
 phone=fresh.phone,
 country_code=fresh.country_code,
 gender=fresh.gender,
 languages=fresh.languages,
 county=fresh.county,
 town=fresh.town,
 national_id_number=fresh.national_id_number,
 kra_pin=fresh.kra_pin,
 cogc_status=fresh.cogc_status,
 cogc_date=fresh.cogc_date,
 experience_years=fresh.experience_years,
 age_groups=fresh.age_groups,
 services=fresh.services,
 bio=fresh.bio,
 certifications=fresh.certifications,
 swimming=fresh.swimming,
 cooking=fresh.cooking,
 tutoring=fresh.tutoring,
 driving=fresh.driving,
 special_needs=fresh.special_needs,
 available_days=fresh.available_days,
 working_hours_anytime=fresh.working_hours_anytime,
 earliest_start=fresh.earliest_start,
 latest_end=fresh.latest_end,
 willing_to_travel=fresh.willing_to_travel,
 preferred_locations=fresh.preferred_locations,
 comfortable_pets=fresh.comfortable_pets,
 comfortable_multiple=fresh.comfortable_multiple,
 estimated_tier=fresh.estimated_tier,
 consent_background=fresh.consent_background,
 consent_terms=fresh.consent_terms,
 consent_accuracy=fresh.consent_accuracy,
 submission_key=fresh.submission_key,legacy_completed_at=now(),status='pending',vetting_checks='{}',vetting_reviewed_at=null,vetting_reviewed_by=null,updated_at=now() where id=a.id;
 delete from public.nanny_references where application_id=a.id;
 for item in select value from jsonb_array_elements(p_references) loop
  insert into public.nanny_references(application_id,full_name,relationship,employer,phone,email,country_code,permission_to_contact,sort_order) values(a.id,item->>'full_name',item->>'relationship',item->>'employer',item->>'phone',item->>'email',item->>'country_code',item->>'permission_to_contact',(item->>'sort_order')::integer);
 end loop;
 for item in select value from jsonb_array_elements(p_documents) loop
  insert into public.nanny_documents(application_id,kind,storage_path,file_name,mime_type) values(a.id,(item->>'kind')::public.document_kind,item->>'storage_path',item->>'file_name',item->>'mime_type');
 end loop;
 perform public.record_checkbox_agreement(a.id,a.user_id,acceptance);
 perform public.enqueue_workflow_job('application_received',jsonb_build_object('applicationId',a.id),'existing-application-received:'||a.id);
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'application',a.id,'existing_onboarding_completed');
 return jsonb_build_object('id',a.id,'agreementRecordId',(select id from public.nanny_agreement_records where application_id=a.id order by accepted_at desc limit 1));
end $function$
;

CREATE OR REPLACE FUNCTION public.guard_nanny_publication()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
 if new.is_active and (tg_op='INSERT' or not old.is_active) then
  if not public.nanny_agreement_is_current(new.application_id) then raise exception 'The nanny must accept the current agreement before activation.'; end if;
  if not exists(select 1 from public.nanny_applications a join public.nanny_agreement_records c on c.application_id=a.id where a.id=new.application_id and a.status='approved' and c.version in ('2026-12-03-consent-22','2026-12-03-consent-22-formatted') and c.document_path is not null and c.accepted_at=(select max(r.accepted_at) from public.nanny_agreement_records r where r.application_id=a.id)) then raise exception 'Approve the application and generate its accepted agreement before activation.'; end if;
  if not exists(select 1 from public.nanny_applications a where a.id=new.application_id and a.vetting_reviewed_at is not null and a.vetting_reviewed_by is not null and a.vetting_checks @> '{"identity":true,"policeClearance":true,"references":true,"qualifications":true}') then raise exception 'Complete and record all verification checks before publishing.'; end if;
 end if;
 return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.nanny_agreement_is_current(p_application uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.nanny_agreement_records c join public.nanny_applications a on a.id=c.application_id
 where c.application_id=p_application and (c.version,c.document_sha256) in (('2026-12-03-consent-22','f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874'),('2026-12-03-consent-22-formatted','5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975')) and lower(regexp_replace(trim(c.signer_name),'\s+',' ','g'))=lower(regexp_replace(trim(a.full_name),'\s+',' ','g'))
 and c.identity_sha256=encode(extensions.digest(convert_to(concat_ws('|',a.full_name,a.email,a.phone,a.country_code,a.national_id_number),'UTF8'),'sha256'),'hex')
 and c.accepted_at=(select max(r.accepted_at) from public.nanny_agreement_records r where r.application_id=p_application));
$function$
;

CREATE OR REPLACE FUNCTION public.record_checkbox_agreement(p_application uuid, p_actor uuid, p_acceptance jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.nanny_applications; record_id uuid;
begin
 select * into a from public.nanny_applications where id=p_application for update;
 if not found then raise exception 'Application not found.'; end if;
 if p_acceptance->>'version' is distinct from '2026-12-03-consent-22-formatted' or p_acceptance->>'document_sha256' is distinct from '5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975'
 or p_acceptance->>'consent_accepted' is distinct from 'true'
 or lower(regexp_replace(trim(p_acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(a.full_name),'\s+',' ','g'))
 or not coalesce((p_acceptance->'details') ?& array['iv','tag','data'],false)
 or coalesce(p_acceptance->>'details_sha256','') !~ '^[a-f0-9]{64}$' then raise exception 'Read and accept the current agreement using the mandatory checkbox.'; end if;
 insert into public.nanny_agreement_records(application_id,version,document_sha256,signer_name,details,identity_sha256,details_sha256,accepted_user_id,consent_text)
 values(a.id,p_acceptance->>'version',p_acceptance->>'document_sha256',a.full_name,p_acceptance->'details',encode(extensions.digest(convert_to(concat_ws('|',a.full_name,a.email,a.phone,a.country_code,a.national_id_number),'UTF8'),'sha256'),'hex'),p_acceptance->>'details_sha256',p_actor,'I have read, understood and agree to the Nanny Code of Conduct & Marketplace Participation Agreement, including the 22% platform commission, 78% nanny allocation and payment within 24 hours after verified completion.') on conflict do nothing returning id into record_id;
 if record_id is null then select id into record_id from public.nanny_agreement_records where application_id=a.id and version=p_acceptance->>'version' and details_sha256=p_acceptance->>'details_sha256'; end if;
 perform public.enqueue_workflow_job('agreement_pdf',jsonb_build_object('recordId',record_id),'agreement-pdf:'||record_id);
 return record_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.save_complete_application(p_row jsonb, p_references jsonb, p_documents jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare a public.nanny_applications; item jsonb; existing public.nanny_applications; acceptance jsonb=p_row->'agreement_acceptance';
begin
 if acceptance->>'consent_accepted' is distinct from 'true' or acceptance->>'version' is distinct from '2026-12-03-consent-22-formatted' or acceptance->>'document_sha256' is distinct from '5bdb4b00bc7f76563904e2e469c9ba7205402d134546c8c845c8d480979bc975' or lower(regexp_replace(trim(acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(p_row->>'full_name'),'\s+',' ','g')) then raise exception 'Read and accept the current nanny agreement before submitting.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_row->>'submission_key',0));
 select * into existing from public.nanny_applications where submission_key=(p_row->>'submission_key')::uuid;
 if found then
  if lower(existing.email)<>lower(p_row->>'email') then raise exception 'Submission key already used.'; end if;
  return jsonb_build_object('id',existing.id,'agreementRecordId',(select id from public.nanny_agreement_records where application_id=existing.id order by accepted_at desc limit 1));
 end if;
 if not coalesce((p_row->>'consent_background')::boolean,false) or not coalesce((p_row->>'consent_terms')::boolean,false) or not coalesce((p_row->>'consent_accuracy')::boolean,false) then raise exception 'All application consents are required.'; end if;
 if (p_row->>'date_of_birth')::date > current_date-interval '21 years' then raise exception 'Applicants must be 21 years or older.'; end if;
 if jsonb_array_length(p_references)<>2 then raise exception 'Two references are required.'; end if;
 if exists(select kind from unnest(array['photo','id_front','id_back','selfie']) kind where not exists(select 1 from jsonb_array_elements(p_documents) d where d->>'kind'=kind)) then raise exception 'Required identity documents are missing.'; end if;
 insert into public.nanny_applications select (jsonb_populate_record(null::public.nanny_applications,p_row||jsonb_build_object('created_at',now(),'updated_at',now(),'status','pending','decision_version',0,'vetting_checks','{}'::jsonb))).* returning * into a;
 for item in select value from jsonb_array_elements(p_references) loop
  insert into public.nanny_references select (jsonb_populate_record(null::public.nanny_references,item||jsonb_build_object('id',gen_random_uuid(),'application_id',a.id,'created_at',now()))).*;
 end loop;
 for item in select value from jsonb_array_elements(p_documents) loop
  insert into public.nanny_documents select (jsonb_populate_record(null::public.nanny_documents,item||jsonb_build_object('id',gen_random_uuid(),'application_id',a.id,'created_at',now()))).*;
 end loop;
 perform public.record_checkbox_agreement(a.id,a.user_id,acceptance);
 perform public.enqueue_workflow_job('application_received',jsonb_build_object('applicationId',a.id),'application-received:'||a.id);
 return jsonb_build_object('id',a.id,'agreementRecordId',(select id from public.nanny_agreement_records where application_id=a.id order by accepted_at desc limit 1));
end $function$
;

do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_proc p where p.pronamespace='public'::regnamespace and p.proname=any(array['record_checkbox_agreement','nanny_agreement_is_current','save_complete_application','complete_existing_application','guard_nanny_publication']) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
notify pgrst,'reload schema';
