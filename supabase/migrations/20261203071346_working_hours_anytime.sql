begin;
alter table public.nanny_applications add column working_hours_anytime boolean not null default false;

-- Generic record inserts from older clients may supply NULL for a new column.
-- Normalize that to false, and persist Anytime without competing time values.
create function public.normalize_application_working_hours() returns trigger
language plpgsql set search_path='' as $$
begin
  new.working_hours_anytime=coalesce(new.working_hours_anytime,false);
  if new.working_hours_anytime then new.earliest_start=null; new.latest_end=null; end if;
  return new;
end $$;
revoke all on function public.normalize_application_working_hours() from public,anon,authenticated;
grant execute on function public.normalize_application_working_hours() to service_role;
create trigger normalize_application_working_hours before insert or update of working_hours_anytime,earliest_start,latest_end
on public.nanny_applications for each row execute function public.normalize_application_working_hours();
alter table public.nanny_applications add constraint application_hours_exclusive
check (not working_hours_anytime or (earliest_start is null and latest_end is null));

CREATE OR REPLACE FUNCTION public.save_application_corrections (
  p_id         uuid,
  p_actor      uuid,
  p_changes    jsonb,
  p_references jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare a public.nanny_applications; revised public.nanny_applications; item jsonb; allowed jsonb;
begin
 select * into a from public.nanny_applications where id=p_id for update;
 if not found or a.user_id is distinct from p_actor or public.otp_email_user(a.email) is distinct from p_actor then raise insufficient_privilege; end if;
 if a.status::text<>'changes_requested' then raise exception 'The application is not awaiting changes. Refresh its status.'; end if;
 select jsonb_object_agg(key,value) into allowed from jsonb_each(p_changes) where key=any(array['full_name','date_of_birth','phone','country_code','gender','languages','county','town','national_id_number','kra_pin','cogc_status','cogc_date','experience_years','age_groups','services','bio','certifications','swimming','cooking','tutoring','driving','special_needs','available_days','earliest_start','latest_end','working_hours_anytime','willing_to_travel','preferred_locations','comfortable_pets','comfortable_multiple']);
 revised=jsonb_populate_record(a,coalesce(allowed,'{}'));
 if length(trim(revised.full_name))<2 or nullif(trim(revised.phone),'') is null or revised.date_of_birth is null or revised.date_of_birth>current_date-interval '21 years' or nullif(trim(revised.national_id_number),'') is null then raise exception 'Provide complete legal details and an adult date of birth.'; end if;
 if jsonb_array_length(p_references)<>2 or exists(select 1 from jsonb_array_elements(p_references) r where length(trim(coalesce(r->>'full_name','')))<2 or length(trim(coalesce(r->>'phone','')))<6) then raise exception 'Provide two complete references.'; end if;
 if p_references->0->>'phone'=p_references->1->>'phone' then raise exception 'Provide two different reference contacts.'; end if;
 update public.nanny_applications set full_name=revised.full_name,date_of_birth=revised.date_of_birth,phone=revised.phone,country_code=revised.country_code,gender=revised.gender,languages=revised.languages,county=revised.county,town=revised.town,national_id_number=revised.national_id_number,kra_pin=revised.kra_pin,cogc_status=revised.cogc_status,cogc_date=revised.cogc_date,experience_years=revised.experience_years,age_groups=revised.age_groups,services=revised.services,bio=revised.bio,certifications=revised.certifications,swimming=revised.swimming,cooking=revised.cooking,tutoring=revised.tutoring,driving=revised.driving,special_needs=revised.special_needs,available_days=revised.available_days,working_hours_anytime=revised.working_hours_anytime,earliest_start=revised.earliest_start,latest_end=revised.latest_end,willing_to_travel=revised.willing_to_travel,preferred_locations=revised.preferred_locations,comfortable_pets=revised.comfortable_pets,comfortable_multiple=revised.comfortable_multiple,status='reviewing',decision_version=decision_version+1,agreement_signed_path=null,agreement_reviewed_at=null,agreement_reviewed_by=null,vetting_checks='{}',vetting_reviewed_at=null,vetting_reviewed_by=null,updated_at=now() where id=a.id;
 delete from public.nanny_references where application_id=a.id;
 for item in select value from jsonb_array_elements(p_references) loop insert into public.nanny_references(application_id,full_name,relationship,employer,phone,email,country_code,permission_to_contact,sort_order) values(a.id,item->>'full_name',item->>'relationship',item->>'employer',item->>'phone',item->>'email',item->>'country_code',item->>'permission_to_contact',coalesce((item->>'sort_order')::integer,0));end loop;
 insert into public.ops_tasks(dedupe_key,kind,summary) values('application-resubmitted:'||a.id||':'||(a.decision_version+1),'application_review','An applicant has returned the requested updates. Review their evidence.');
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'application',a.id,'changes_resubmitted',jsonb_build_object('changedFields',coalesce(allowed,'{}')));
end $function$;

REVOKE ALL ON FUNCTION "public"."save_application_corrections"(uuid, uuid, jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

create or replace function public.complete_existing_application(p_id uuid,p_actor uuid,p_row jsonb,p_references jsonb,p_documents jsonb) returns jsonb language plpgsql set search_path='' as $$
declare a public.nanny_applications; fresh public.nanny_applications; item jsonb; acceptance jsonb=p_row->'agreement_acceptance';
begin
 select * into a from public.nanny_applications where id=p_id for update;
 if not found or a.legacy_nanny_id is null or a.user_id is distinct from p_actor or public.otp_email_user(a.email) is distinct from p_actor or lower(a.email) is distinct from lower(p_row->>'email') then raise insufficient_privilege; end if;
 if a.legacy_completed_at is not null then
  if a.submission_key=(p_row->>'submission_key')::uuid then return jsonb_build_object('id',a.id); end if;
  raise exception 'Your complete onboarding has already been submitted. Contact the team for corrections.';
 end if;
 if a.status='rejected' then raise exception 'Contact the team about this application decision.'; end if;
 if not coalesce((p_row->>'consent_background')::boolean,false) or not coalesce((p_row->>'consent_terms')::boolean,false) or not coalesce((p_row->>'consent_accuracy')::boolean,false) then raise exception 'All consents are required.'; end if;
 if nullif(trim(p_row->>'national_id_number'),'') is null or nullif(trim(p_row->>'phone'),'') is null or nullif(trim(p_row->>'full_name'),'') is null or p_row->>'date_of_birth' is null or (p_row->>'date_of_birth')::date > current_date-interval '21 years' then raise exception 'Complete your legal details and valid adult date of birth.'; end if;
 if acceptance->>'version' is distinct from '2026-11-24-revised' or acceptance->>'document_sha256' is distinct from '9eb913dbb9d462385a60abf97ddb478dc48f13519aab258ae78d4257ba98fc71' or lower(regexp_replace(trim(acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(p_row->>'full_name'),'\s+',' ','g')) then raise exception 'Read and accept the current agreement using your legal name.'; end if;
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
 insert into public.nanny_agreement_acceptances(application_id,version,document_sha256,signer_name,details) values(a.id,acceptance->>'version',acceptance->>'document_sha256',acceptance->>'signer_name',acceptance->'details');
 perform public.enqueue_workflow_job('application_received',jsonb_build_object('applicationId',a.id),'existing-application-received:'||a.id);
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'application',a.id,'existing_onboarding_completed');
 return jsonb_build_object('id',a.id);
end $$;

revoke all on function public.save_application_corrections(uuid,uuid,jsonb,jsonb), public.complete_existing_application(uuid,uuid,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_application_corrections(uuid,uuid,jsonb,jsonb), public.complete_existing_application(uuid,uuid,jsonb,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
