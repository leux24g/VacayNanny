-- New acceptance records are append-only; the previous agreements and PDFs remain intact.
create table public.nanny_agreement_records (
 id uuid primary key default gen_random_uuid(), application_id uuid not null references public.nanny_applications(id) on delete cascade,
 version text not null, document_sha256 text not null, signer_name text not null,
 details jsonb not null, identity_sha256 text not null, details_sha256 text not null check(details_sha256 ~ '^[a-f0-9]{64}$'),
 accepted_at timestamptz not null default now(), accepted_user_id uuid,
 consent_text text not null, document_path text, pdf_sha256 text, generated_at timestamptz,
 unique(application_id,version,details_sha256),
 check ((document_path is null and pdf_sha256 is null and generated_at is null) or (document_path is not null and pdf_sha256 ~ '^[a-f0-9]{64}$' and generated_at is not null))
);
create index nanny_agreement_records_latest on public.nanny_agreement_records(application_id,accepted_at desc);
alter table public.nanny_agreement_records enable row level security;
revoke all on public.nanny_agreement_records from public,anon,authenticated;
grant all on public.nanny_agreement_records to service_role;
create function public.guard_checkbox_agreement() returns trigger language plpgsql set search_path='' as $$
begin
 if (to_jsonb(new)-array['document_path','pdf_sha256','generated_at']) is distinct from (to_jsonb(old)-array['document_path','pdf_sha256','generated_at']) or (old.document_path is not null and new is distinct from old) then raise exception 'Accepted agreements are immutable. Create a new acceptance record.'; end if;
 if new.document_path is not null and new.document_path not like new.application_id::text||'/agreements/accepted/'||new.id::text||'/%' then raise exception 'Invalid private agreement path.'; end if;
 return new;
end $$;
create trigger immutable_checkbox_agreement before update on public.nanny_agreement_records for each row execute function public.guard_checkbox_agreement();
create function public.record_checkbox_agreement(p_application uuid,p_actor uuid,p_acceptance jsonb) returns uuid language plpgsql set search_path='' as $$
declare a public.nanny_applications; record_id uuid;
begin
 select * into a from public.nanny_applications where id=p_application for update;
 if not found then raise exception 'Application not found.'; end if;
 if p_acceptance->>'version' is distinct from '2026-12-03-consent-22' or p_acceptance->>'document_sha256' is distinct from 'f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874'
 or p_acceptance->>'consent_accepted' is distinct from 'true'
 or lower(regexp_replace(trim(p_acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(a.full_name),'\s+',' ','g'))
 or not coalesce((p_acceptance->'details') ?& array['iv','tag','data'],false)
 or coalesce(p_acceptance->>'details_sha256','') !~ '^[a-f0-9]{64}$' then raise exception 'Read and accept the current agreement using the mandatory checkbox.'; end if;
 insert into public.nanny_agreement_records(application_id,version,document_sha256,signer_name,details,identity_sha256,details_sha256,accepted_user_id,consent_text)
 values(a.id,p_acceptance->>'version',p_acceptance->>'document_sha256',a.full_name,p_acceptance->'details',encode(extensions.digest(convert_to(concat_ws('|',a.full_name,a.email,a.phone,a.country_code,a.national_id_number),'UTF8'),'sha256'),'hex'),p_acceptance->>'details_sha256',p_actor,'I have read, understood and agree to the Nanny Code of Conduct & Marketplace Participation Agreement, including the 22% platform commission, 78% nanny allocation and payment within 24 hours after verified completion.') on conflict do nothing returning id into record_id;
 if record_id is null then select id into record_id from public.nanny_agreement_records where application_id=a.id and version=p_acceptance->>'version' and details_sha256=p_acceptance->>'details_sha256'; end if;
 perform public.enqueue_workflow_job('agreement_pdf',jsonb_build_object('recordId',record_id),'agreement-pdf:'||record_id);
 return record_id;
end $$;
create or replace function public.nanny_agreement_is_current(p_application uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.nanny_agreement_records c join public.nanny_applications a on a.id=c.application_id
 where c.application_id=p_application and c.version='2026-12-03-consent-22' and c.document_sha256='f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874' and lower(regexp_replace(trim(c.signer_name),'\s+',' ','g'))=lower(regexp_replace(trim(a.full_name),'\s+',' ','g'))
 and c.identity_sha256=encode(extensions.digest(convert_to(concat_ws('|',a.full_name,a.email,a.phone,a.country_code,a.national_id_number),'UTF8'),'sha256'),'hex')
 and c.accepted_at=(select max(r.accepted_at) from public.nanny_agreement_records r where r.application_id=p_application));
$$;
drop function public.accept_nanny_agreement(uuid,uuid,jsonb);
create function public.accept_nanny_agreement(p_application uuid,p_actor uuid,p_acceptance jsonb) returns uuid language plpgsql set search_path='' as $$
declare a public.nanny_applications;
begin
 select * into a from public.nanny_applications where id=p_application for update;
 if not found or public.otp_email_user(a.email) is distinct from p_actor or (a.user_id is not null and a.user_id<>p_actor) then raise insufficient_privilege; end if;
 if a.status='rejected' then raise exception 'Contact VacayNanny before updating a rejected application.'; end if;
 return public.record_checkbox_agreement(a.id,p_actor,p_acceptance);
end $$;
-- Account access continues for applicants who accepted the archived agreement.
create or replace function public.nanny_signup_application(p_email text) returns uuid language sql stable set search_path='' as $$
 select a.id from public.nanny_applications a where lower(a.email)=lower(p_email) and a.status<>'rejected' and (exists(select 1 from public.nanny_agreement_records where application_id=a.id) or exists(select 1 from public.nanny_agreement_acceptances where application_id=a.id)) order by a.created_at desc limit 1;
$$;

CREATE OR REPLACE FUNCTION public.save_complete_application(p_row jsonb, p_references jsonb, p_documents jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare a public.nanny_applications; item jsonb; existing public.nanny_applications; acceptance jsonb=p_row->'agreement_acceptance';
begin
 if acceptance->>'consent_accepted' is distinct from 'true' or acceptance->>'version' is distinct from '2026-12-03-consent-22' or acceptance->>'document_sha256' is distinct from 'f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874' or lower(regexp_replace(trim(acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(p_row->>'full_name'),'\s+',' ','g')) then raise exception 'Read and accept the current nanny agreement before submitting.'; end if;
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
 if acceptance->>'consent_accepted' is distinct from 'true' or acceptance->>'version' is distinct from '2026-12-03-consent-22' or acceptance->>'document_sha256' is distinct from 'f097cfedd0258809d0a3028ea92a6d477666126990fb745b89b2fa0dd4519874' or lower(regexp_replace(trim(acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(p_row->>'full_name'),'\s+',' ','g')) then raise exception 'Read and accept the current agreement using your legal name.'; end if;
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

CREATE OR REPLACE FUNCTION public.claim_nanny_applications(p_actor uuid, p_verified_email text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare a public.nanny_applications; linked integer=0;
begin
 if p_verified_email is null then raise exception 'Verify your email before linking an application.'; end if;
 -- The function is server-only; Auth.getUser supplies both arguments.
 perform pg_advisory_xact_lock(hashtextextended(lower(p_verified_email),1));
 for a in select * from public.nanny_applications where lower(email)=lower(p_verified_email) and status<>'rejected' and (exists(select 1 from public.nanny_agreement_records c where c.application_id=nanny_applications.id) or exists(select 1 from public.nanny_agreement_acceptances c where c.application_id=nanny_applications.id)) and (user_id is null or user_id=p_actor) order by created_at desc for update loop
  if exists(select 1 from public.nannies where application_id=a.id and user_id is not null and user_id<>p_actor) then continue; end if;
  if exists(select 1 from public.nannies where user_id=p_actor and application_id<>a.id) then continue; end if;
  update public.nanny_applications set user_id=p_actor where id=a.id;
  update public.nannies set user_id=p_actor where application_id=a.id and user_id is null;
  linked=linked+1;
 end loop;
 if linked>0 then update public.profiles set role='nanny' where id=p_actor and role<>'admin'; end if;
 return linked;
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
  if not exists(select 1 from public.nanny_applications a join public.nanny_agreement_records c on c.application_id=a.id where a.id=new.application_id and a.status='approved' and c.version='2026-12-03-consent-22' and c.document_path is not null and c.accepted_at=(select max(r.accepted_at) from public.nanny_agreement_records r where r.application_id=a.id)) then raise exception 'Approve the application and generate its accepted agreement before activation.'; end if;
  if not exists(select 1 from public.nanny_applications a where a.id=new.application_id and a.vetting_reviewed_at is not null and a.vetting_reviewed_by is not null and a.vetting_checks @> '{"identity":true,"policeClearance":true,"references":true,"qualifications":true}') then raise exception 'Complete and record all verification checks before publishing.'; end if;
 end if;
 return new;
end $function$
;
-- Defaults apply only to new work. NULL identifies historical terms requiring review.
alter table public.bookings add column commission_bps integer check(commission_bps=2200), add column commercial_terms_version text;
alter table public.bookings alter column commission_bps set default 2200, alter column commercial_terms_version set default '2026-12-03-flat-22';
alter table public.contact_messages add column commission_bps integer check(commission_bps=2200), add column commercial_terms_version text;
alter table public.contact_messages alter column commission_bps set default 2200, alter column commercial_terms_version set default '2026-12-03-flat-22';
create table public.nanny_payouts (
 id uuid primary key default gen_random_uuid(), dedupe_key text not null unique,
 booking_id uuid references public.bookings(id), care_enquiry_id uuid references public.contact_messages(id),
 nanny_id uuid not null references public.nannies(id), slot integer, category text not null,
 entry_kind text not null check(entry_kind in ('booking','paid_extra','specialist')),
 description text not null, collection_reference text, verification_note text,
 gross_subunit bigint not null check(gross_subunit>=0), commission_subunit bigint, nanny_subunit bigint,
 commission_bps integer check(commission_bps=2200), terms_version text,
 completion_verified_at timestamptz not null, due_at timestamptz,
 status text not null check(status in ('pending','held','paid','review_required')), hold_reason text,
 paid_at timestamptz, payment_reference text, paid_by uuid,
 created_at timestamptz not null default now(),
 check(num_nonnulls(booking_id,care_enquiry_id)=1),
 check((commission_subunit is null and nanny_subunit is null and status='review_required') or (commission_subunit>=0 and nanny_subunit>=0 and gross_subunit=commission_subunit+nanny_subunit)),
 check((status='paid' and paid_at is not null and length(trim(payment_reference))>=3 and paid_by is not null) or (status<>'paid' and paid_at is null and payment_reference is null and paid_by is null)),
 check(commission_bps is null or due_at=completion_verified_at+interval '24 hours')
);
create index nanny_payouts_outstanding on public.nanny_payouts(status,due_at);
create index nanny_payouts_nanny on public.nanny_payouts(nanny_id,completion_verified_at desc);
create index nanny_payouts_booking on public.nanny_payouts(booking_id);
create index nanny_payouts_care on public.nanny_payouts(care_enquiry_id);
alter table public.nanny_payouts enable row level security;
revoke all on public.nanny_payouts from public,anon,authenticated;
grant all on public.nanny_payouts to service_role;
create function public.require_payout_owner(p_actor uuid) returns void language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from public.staff_access s join public.profiles p on p.id=s.user_id where s.user_id=p_actor and s.is_owner and s.is_active and p.role='admin') then raise insufficient_privilege using message='Owner access is required for nanny finances.'; end if;
end $$;
create function public.guard_nanny_payout() returns trigger language plpgsql set search_path='' as $$
begin
 if old.status='paid' and new is distinct from old then raise exception 'A completed payout cannot be overwritten.'; end if;
 if (to_jsonb(new)-array['status','hold_reason','paid_at','payment_reference','paid_by','commission_subunit','nanny_subunit','verification_note']) is distinct from (to_jsonb(old)-array['status','hold_reason','paid_at','payment_reference','paid_by','commission_subunit','nanny_subunit','verification_note']) then raise exception 'Payout identity, original terms, amount and deadline are immutable.'; end if;
 if old.status<>'review_required' and (new.commission_subunit is distinct from old.commission_subunit or new.nanny_subunit is distinct from old.nanny_subunit or new.verification_note is distinct from old.verification_note) then raise exception 'The recorded earnings split cannot be overwritten.'; end if;
 return new;
end $$;
create trigger immutable_payout_amounts before update on public.nanny_payouts for each row execute function public.guard_nanny_payout();
create function public.record_verified_assignment_payout() returns trigger language plpgsql set search_path='' as $$
declare b public.bookings; n public.nannies; people integer; gross bigint; commission bigint; part bigint; fee bigint; payout_id uuid; consent boolean;
begin
 if new.completed_at is null or (tg_op='UPDATE' and old.completed_at is not null) then return new; end if;
 select * into b from public.bookings where id=new.booking_id;
 select * into n from public.nannies where id=new.nanny_id;
 people=case when b.nannies_needed ~ '^[1-3]$' then b.nannies_needed::integer else 1 end;
 gross=greatest(coalesce(b.total_amount_kes,0),0)::bigint*100;
 commission=round(gross::numeric*22/100)::bigint;
 part=gross/people+case when new.slot<=gross%people then 1 else 0 end;
 fee=commission/people+case when new.slot<=commission%people then 1 else 0 end;
 consent=public.nanny_agreement_is_current(n.application_id);
 insert into public.nanny_payouts(dedupe_key,booking_id,nanny_id,slot,category,entry_kind,description,gross_subunit,commission_subunit,nanny_subunit,commission_bps,terms_version,completion_verified_at,due_at,status,hold_reason)
 values('assignment:'||b.id||':'||new.slot,b.id,n.id,new.slot,n.tier::text,'booking','Verified assignment · '||b.destination,part,
 case when b.commission_bps=2200 then fee end,case when b.commission_bps=2200 then part-fee end,b.commission_bps,b.commercial_terms_version,new.completed_at,
 case when b.commission_bps=2200 then new.completed_at+interval '24 hours' end,
 case when b.commission_bps is null then 'review_required' when not consent then 'held' else 'pending' end,case when b.commission_bps=2200 and not consent then 'The nanny must accept the updated agreement before payment processing. The original deadline still applies.' end)
 on conflict(dedupe_key) do nothing returning id into payout_id;
 if payout_id is not null then perform public.enqueue_workflow_job('payout_notice',jsonb_build_object('payoutId',payout_id,'stage','verified'),'nanny-payout:'||payout_id||':verified'); end if;
 return new;
end $$;
create trigger verified_assignment_payout after insert or update of completed_at on public.booking_assignments for each row execute function public.record_verified_assignment_payout();
create function public.protect_verified_assignment() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.nanny_payouts p where p.booking_id=old.booking_id and p.slot=old.slot and p.entry_kind='booking') and (tg_op='DELETE' or new.nanny_id is distinct from old.nanny_id or new.slot is distinct from old.slot or new.completed_at is distinct from old.completed_at or new.completion_report is distinct from old.completion_report) then raise exception 'Verified work is recorded in the payout ledger. Preserve the completed assignment and arrange new work separately.'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $$;
create trigger preserve_verified_assignment before update or delete on public.booking_assignments for each row execute function public.protect_verified_assignment();
create function public.protect_booking_finances() returns trigger language plpgsql set search_path='' as $$
begin
 if new.commission_bps is distinct from old.commission_bps or new.commercial_terms_version is distinct from old.commercial_terms_version then raise exception 'Existing booking terms cannot be silently changed.'; end if;
 if exists(select 1 from public.nanny_payouts where booking_id=old.id) and (new.total_amount_kes is distinct from old.total_amount_kes or new.nannies_needed is distinct from old.nannies_needed or new.check_in is distinct from old.check_in or new.check_out is distinct from old.check_out) then raise exception 'Preserve verified booking value and dates. Record agreed paid extras separately.'; end if;
 return new;
end $$;
create trigger preserve_booking_finances before update on public.bookings for each row execute function public.protect_booking_finances();
create function public.update_nanny_payout(p_id uuid,p_actor uuid,p_action text,p_reference text default null,p_paid_at timestamptz default null,p_note text default null,p_legacy_nanny_subunit bigint default null) returns void language plpgsql set search_path='' as $$
declare p public.nanny_payouts;
begin
 perform public.require_payout_owner(p_actor);
 select * into p from public.nanny_payouts where id=p_id for update;
 if not found then raise exception 'Payout not found.'; end if;
 if p.status='paid' then
  if p_action='paid' and trim(p_reference)=p.payment_reference and p_paid_at=p.paid_at then return; end if;
  raise exception 'This payment has already been recorded.';
 end if;
 if p_action='legacy_review' then
  if p.status<>'review_required' or p_legacy_nanny_subunit is null or p_legacy_nanny_subunit<0 or p_legacy_nanny_subunit>p.gross_subunit or length(trim(coalesce(p_note,'')))<10 then raise exception 'Record the original agreed nanny earnings and evidence for this historical assignment.'; end if;
  update public.nanny_payouts set commission_subunit=gross_subunit-p_legacy_nanny_subunit,nanny_subunit=p_legacy_nanny_subunit,status='pending',verification_note=p_note where id=p.id;
 elsif p_action='hold' then
  if p.status='review_required' or length(trim(coalesce(p_note,'')))<10 then raise exception 'Record a specific dispute or legal hold reason. Review historical terms first.'; end if;
  update public.nanny_payouts set status='held',hold_reason=trim(p_note) where id=p.id;
 elsif p_action='release' then
  if p.status<>'held' then raise exception 'Only a held payout can be released.'; end if;
  update public.nanny_payouts set status='pending',hold_reason=null where id=p.id;
 elsif p_action='paid' then
  if p.status<>'pending' then raise exception 'Resolve any hold or historical terms before recording payment.'; end if;
  if length(trim(coalesce(p_reference,'')))<3 or length(trim(p_reference))>160 or p_paid_at is null or p_paid_at<p.completion_verified_at or p_paid_at>now()+interval '1 minute' then raise exception 'Record the actual bank/M-Pesa payment reference and valid payment date after verification.'; end if;
  if p.commission_bps=2200 and not exists(select 1 from public.nannies n where n.id=p.nanny_id and public.nanny_agreement_is_current(n.application_id)) then raise exception 'Current agreement acceptance is required before processing payment.'; end if;
  update public.nanny_payouts set status='paid',payment_reference=trim(p_reference),paid_at=p_paid_at,paid_by=p_actor,hold_reason=null where id=p.id;
 else raise exception 'Unknown payout action.'; end if;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'nanny_payout',p.id,p_action,jsonb_build_object('reference',p_reference,'paidAt',p_paid_at,'note',p_note,'previousStatus',p.status,'legacyNannySubunit',p_legacy_nanny_subunit));
end $$;
-- Extras are separate, verified, collected value; the existing payment snapshot is never rewritten.
create function public.record_paid_booking_extra(p_booking uuid,p_nanny uuid,p_actor uuid,p_key uuid,p_gross bigint,p_description text,p_reference text,p_note text) returns uuid language plpgsql set search_path='' as $$
declare b public.bookings; n public.nannies; previous_gross bigint; fee bigint; payout_id uuid;
begin
 perform public.require_payout_owner(p_actor);
 select * into b from public.bookings where id=p_booking for update;
 select id into payout_id from public.nanny_payouts where dedupe_key='extra:'||p_key;
 if found then return payout_id; end if;
 if b.commission_bps is distinct from 2200 then raise exception 'Historical extras require review under their original commercial terms.'; end if;
 select * into n from public.nannies where id=p_nanny;
 if not found or not public.nanny_agreement_is_current(n.application_id) or not exists(select 1 from public.booking_assignments where booking_id=b.id and nanny_id=p_nanny and completed_at is not null) then raise exception 'Choose a nanny with a verified completed assignment and current agreement.'; end if;
 if p_gross is null or p_gross<1 or p_gross>100000000 or length(trim(coalesce(p_description,'')))<5 or length(trim(coalesce(p_reference,'')))<3 or length(trim(coalesce(p_note,'')))<10 then raise exception 'Record the agreed paid extra, collected amount, collection reference and completion verification evidence.'; end if;
 select coalesce(sum(gross_subunit),0)+b.total_amount_kes::bigint*100 into previous_gross from public.nanny_payouts where booking_id=b.id and entry_kind='paid_extra';
 fee=round((previous_gross+p_gross)::numeric*22/100)::bigint-round(previous_gross::numeric*22/100)::bigint;
 insert into public.nanny_payouts(dedupe_key,booking_id,nanny_id,category,entry_kind,description,collection_reference,verification_note,gross_subunit,commission_subunit,nanny_subunit,commission_bps,terms_version,completion_verified_at,due_at,status)
 values('extra:'||p_key,b.id,n.id,n.tier::text,'paid_extra',trim(p_description),trim(p_reference),trim(p_note),p_gross,fee,p_gross-fee,2200,'2026-12-03-flat-22',now(),now()+interval '24 hours','pending') returning id into payout_id;
 perform public.enqueue_workflow_job('payout_notice',jsonb_build_object('payoutId',payout_id,'stage','verified'),'nanny-payout:'||payout_id||':verified');
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'nanny_payout',payout_id,'paid_extra_verified',jsonb_build_object('gross',p_gross,'bookingId',b.id,'nannyId',n.id));
 return payout_id;
end $$;
create function public.verify_specialist_payout(p_care uuid,p_nanny uuid,p_actor uuid,p_reference text,p_note text) returns uuid language plpgsql set search_path='' as $$
declare c public.contact_messages; n public.nannies; gross bigint; fee bigint; payout_id uuid;
begin
 perform public.require_payout_owner(p_actor);
 select * into c from public.contact_messages where id=p_care for update;
 select id into payout_id from public.nanny_payouts where dedupe_key='specialist:'||p_care;
 if found then return payout_id; end if;
 if c.care_service is null or c.care_status not in ('accepted','fulfilled') or c.accepted_at is null or c.quote_amount_kes is null or c.quote_amount_kes<=0 or c.commission_bps is distinct from 2200 then raise exception 'An accepted specialist quote under the new terms is required. Preserve historical service terms for review.'; end if;
 select * into n from public.nannies where id=p_nanny;
 if not found or not public.nanny_agreement_is_current(n.application_id) or not exists(select 1 from public.nanny_applications a where a.id=n.application_id and a.status='approved' and a.vetting_checks @> '{"identity":true,"policeClearance":true,"references":true,"qualifications":true}') then raise exception 'Select a verified provider who accepted the current agreement.'; end if;
 if length(trim(coalesce(p_reference,'')))<3 or length(trim(coalesce(p_note,'')))<10 then raise exception 'Record collection reference and client completion verification evidence.'; end if;
 gross=c.quote_amount_kes::bigint*100; fee=round(gross::numeric*22/100)::bigint;
 insert into public.nanny_payouts(dedupe_key,care_enquiry_id,nanny_id,category,entry_kind,description,collection_reference,verification_note,gross_subunit,commission_subunit,nanny_subunit,commission_bps,terms_version,completion_verified_at,due_at,status)
 values('specialist:'||c.id,c.id,n.id,n.tier::text,'specialist','Specialist service · '||c.care_service,trim(p_reference),trim(p_note),gross,fee,gross-fee,2200,'2026-12-03-flat-22',now(),now()+interval '24 hours','pending') returning id into payout_id;
 update public.contact_messages set care_status='fulfilled' where id=c.id;
 perform public.enqueue_workflow_job('payout_notice',jsonb_build_object('payoutId',payout_id,'stage','verified'),'nanny-payout:'||payout_id||':verified');
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'nanny_payout',payout_id,'specialist_completion_verified',jsonb_build_object('careId',c.id,'nannyId',n.id));
 return payout_id;
end $$;
create function public.refresh_nanny_payout_deadlines() returns integer language plpgsql set search_path='' as $$
declare p public.nanny_payouts; stage text; added integer=0;
begin
 for p in select * from public.nanny_payouts where status in ('pending','held') and due_at<=now()+interval '6 hours' loop
  stage=case when p.due_at<=now() then 'overdue' else 'due_soon' end;
  perform public.enqueue_workflow_job('payout_notice',jsonb_build_object('payoutId',p.id,'stage',stage),'nanny-payout:'||p.id||':'||stage); added=added+1;
 end loop;
 return added;
end $$;
-- Previously completed work is listed for an explicit historical terms review, never repriced.
insert into public.nanny_payouts(dedupe_key,booking_id,nanny_id,slot,category,entry_kind,description,gross_subunit,completion_verified_at,status)
select 'assignment:'||b.id||':'||a.slot,b.id,a.nanny_id,a.slot,n.tier::text,'booking','Historical completed assignment · '||b.destination,
 (greatest(coalesce(b.total_amount_kes,0),0)::bigint*100)/(case when b.nannies_needed ~ '^[1-3]$' then b.nannies_needed::integer else 1 end)+case when a.slot<=(greatest(coalesce(b.total_amount_kes,0),0)::bigint*100)%(case when b.nannies_needed ~ '^[1-3]$' then b.nannies_needed::integer else 1 end) then 1 else 0 end,a.completed_at,'review_required'
from public.booking_assignments a join public.bookings b on b.id=a.booking_id join public.nannies n on n.id=a.nanny_id where a.completed_at is not null on conflict do nothing;

CREATE OR REPLACE FUNCTION public.commit_booking_mutation(p_id uuid, p_version bigint, p_action text, p_updates jsonb, p_actor uuid, p_verified_email text, p_guest_hash text, p_slot integer DEFAULT 1, p_nanny uuid DEFAULT NULL::uuid, p_event text DEFAULT 'matched'::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare b public.bookings; n public.bookings; admin boolean; parent boolean; actor_nanny uuid; filled integer; accepted integer; event text=p_event; old_nanny uuid;
begin
 select * into b from public.bookings where id=p_id for update;
 if not found then raise exception using errcode='P0002',message='Booking not found.'; end if;
 if b.version<>p_version then raise exception using errcode='40001',message='Booking changed. Retry with the current record.'; end if;
 admin=exists(select 1 from public.profiles where id=p_actor and role='admin');
 parent=(b.parent_id=p_actor) or (b.parent_id is null and p_verified_email is not null and lower(b.email)=lower(p_verified_email)) or (p_guest_hash is not null and p_guest_hash=b.guest_access_token_hash);
 select a.nanny_id into actor_nanny from public.booking_assignments a join public.nannies x on x.id=a.nanny_id where a.booking_id=b.id and x.user_id=p_actor and not x.is_suspended;
 if p_action in ('confirm','cancel','reschedule') then
  if not coalesce(parent or admin,false) then raise insufficient_privilege using message='Forbidden'; end if;
 elsif p_action in ('accept','decline') then
  if actor_nanny is null and not admin then raise insufficient_privilege using message='Forbidden'; end if;
 else if not admin then raise insufficient_privilege using message='Forbidden'; end if; end if;

 if p_action='accept' and b.commission_bps=2200 and not exists(select 1 from public.nannies x join public.booking_assignments a on a.nanny_id=x.id where a.booking_id=b.id and (x.id=actor_nanny or (admin and a.slot=p_slot)) and public.nanny_agreement_is_current(x.application_id)) then raise exception 'Read and accept the updated 22%% / 78%% agreement in your nanny portal before accepting this placement.'; end if;
 if b.status in ('completed','cancelled') then raise exception 'This booking is closed.'; end if;
 if p_action in ('accept','confirm') and b.status not in ('matched','confirmed') then raise exception 'Accept the proposed match before care starts.'; end if;
 if p_action in ('accept','confirm') and b.match_expires_at is not null and b.match_expires_at<=now() then raise exception 'This proposal has expired. Ask our team for a new match.'; end if;
 if b.nannies_needed !~ '^[1-3]$' and p_action not in ('cancel','set_status') then raise exception 'This legacy booking needs an operations review before staffing changes.'; end if;
 if p_action='accept' and exists(select 1 from public.booking_assignments where booking_id=b.id and response='accepted' and (nanny_id=actor_nanny or (admin and slot=p_slot))) then return jsonb_build_object('event','nanny_accepted','version',b.version); end if;
 if p_action='confirm' and b.parent_confirmed_at is not null then return jsonb_build_object('event','parent_confirmed','version',b.version); end if;
 if p_action='reschedule' and (p_updates->>'check_in')::date=b.check_in and (p_updates->>'check_out')::date=b.check_out then return jsonb_build_object('event','rescheduled','version',b.version); end if;
 if p_action='assign' and ((p_nanny is null and not exists(select 1 from public.booking_assignments where booking_id=b.id and slot=p_slot)) or exists(select 1 from public.booking_assignments where booking_id=b.id and slot=p_slot and nanny_id=p_nanny)) then return jsonb_build_object('event','matched','version',b.version); end if;
 n=jsonb_populate_record(b,p_updates);
 -- Identity, dates, amount and state are only changed through this validated server RPC.
 n.id=b.id; n.parent_id=b.parent_id; n.email=b.email; n.guest_access_token_hash=b.guest_access_token_hash;
 if p_action='assign' then
  if p_slot>1 and not exists(select 1 from public.booking_assignments where booking_id=b.id and slot=1) then raise exception 'Assign the lead nanny first.'; end if;
  if p_slot<1 or p_slot>b.nannies_needed::integer then raise exception 'Invalid nanny assignment slot.'; end if;
  if p_nanny is null then delete from public.booking_assignments where booking_id=b.id and slot=p_slot;
  else
   if not exists(select 1 from public.nannies where id=p_nanny and is_active and not is_suspended) then raise exception 'Choose an available approved nanny.'; end if;
   perform public.check_booking_nanny(p_nanny,b.check_in,b.check_out,b.children_count,b.nannies_needed,b.youngest_age);
   insert into public.booking_assignments(booking_id,slot,nanny_id) values(b.id,p_slot,p_nanny)
   on conflict(booking_id,slot) do update set nanny_id=excluded.nanny_id,response='pending',responded_at=null;
  end if;
  n.parent_confirmed_at=null; n.status='matched'; n.nanny_response='pending';
  select nanny_id into n.nanny_id from public.booking_assignments where booking_id=b.id and slot=1;
 elsif p_action='accept' then
  if admin then select nanny_id into actor_nanny from public.booking_assignments where booking_id=b.id and slot=p_slot; end if;
  update public.booking_assignments set response='accepted',responded_at=now() where booking_id=b.id and nanny_id=actor_nanny;
  if not found then raise exception 'No nanny is assigned to this slot.'; end if;
  n.status=b.status; n.parent_confirmed_at=b.parent_confirmed_at;
 elsif p_action='confirm' then
  if (select count(*) from public.booking_assignments where booking_id=b.id)<>b.nannies_needed::integer then raise exception 'Wait until your complete care team is proposed before confirming.'; end if;
  n.parent_confirmed_at=now(); n.status=b.status;
 elsif p_action='reschedule' then
  perform public.check_booking_nanny(x.nanny_id,n.check_in,n.check_out,n.children_count,n.nannies_needed,n.youngest_age) from public.booking_assignments x where x.booking_id=b.id order by x.nanny_id;
  n.parent_confirmed_at=null; n.nanny_responded_at=null; n.nanny_response='pending';
  update public.booking_assignments set response='pending',responded_at=null where booking_id=b.id;
  n.status=case when exists(select 1 from public.booking_assignments where booking_id=b.id) then 'matched'::public.booking_status else 'pending'::public.booking_status end;
 elsif p_action in ('decline','replace') then
  if p_action='replace' or admin then select nanny_id into actor_nanny from public.booking_assignments where booking_id=b.id and slot=p_slot; end if;
  old_nanny=actor_nanny;
  delete from public.booking_assignments where booking_id=b.id and nanny_id=actor_nanny;
  n.parent_confirmed_at=null; n.nanny_response=null; n.nanny_responded_at=null;
  select nanny_id into n.nanny_id from public.booking_assignments where booking_id=b.id and slot=1;
  n.status='matched'; n.replaced_nanny_id=old_nanny;
  if b.status in ('confirmed','in_progress') or b.parent_confirmed_at is not null or p_action='replace' then
   n.replacement_requested_at=now(); n.replacement_fulfilled_at=null; event='replacement_started';
  else event='nanny_declined'; end if;
 elsif p_action='set_status' then
  if n.status='in_progress' and b.status<>'confirmed' then raise exception 'Only a confirmed booking can start.'; end if;
  if n.status='completed' and b.status<>'in_progress' then raise exception 'Only care in progress can be completed.'; end if;
  if n.status='matched' and b.status not in ('pending','matched') then raise exception 'Use replacement to change an accepted match.'; end if;
  if n.status='pending' then delete from public.booking_assignments where booking_id=b.id; n.nanny_id=null; n.parent_confirmed_at=null; n.nanny_response=null; end if;
 end if;
 select count(*),count(*) filter(where response='accepted') into filled,accepted from public.booking_assignments where booking_id=b.id;
 if p_action in ('confirm','accept','assign','reschedule') then
  n.nanny_response=case when filled=b.nannies_needed::integer and accepted=filled then 'accepted' else 'pending' end;
  if n.parent_confirmed_at is not null and n.nanny_response='accepted' then n.status='confirmed'; event='confirmed'; end if;
 end if;
 if n.replacement_requested_at is not null and p_action in ('confirm','accept','assign','reschedule') then
  n.replacement_fulfilled_at=case when n.status='confirmed' then now() else null end;
 end if;
 if n.status in ('confirmed','in_progress') and exists(select 1 from public.booking_assignments x join public.nannies carer on carer.id=x.nanny_id where x.booking_id=b.id and carer.is_suspended) then raise exception 'An assigned carer is under review. Operations must arrange a replacement.'; end if;
 if n.status in ('confirmed','in_progress') and (filled<>b.nannies_needed::integer or accepted<>filled or n.parent_confirmed_at is null) then raise exception 'The family and every assigned nanny must accept first.'; end if;
 update public.bookings set nanny_id=n.nanny_id,status=n.status,parent_confirmed_at=n.parent_confirmed_at,nanny_response=n.nanny_response,nanny_responded_at=n.nanny_responded_at,
 check_in=n.check_in,check_out=n.check_out,tier=n.tier,total_amount_kes=n.total_amount_kes,cancelled_at=n.cancelled_at,cancellation_reason=n.cancellation_reason,refund_percent=n.refund_percent,
 replacement_requested_at=n.replacement_requested_at,replacement_fulfilled_at=n.replacement_fulfilled_at,replaced_nanny_id=n.replaced_nanny_id,
 match_expires_at=case when n.status='matched' then case when p_action in ('assign','reschedule','replace','decline') then least(now()+interval '24 hours',greatest(now()+interval '1 hour',n.check_in::timestamp at time zone 'Africa/Nairobi')) else b.match_expires_at end else null end
 where id=b.id returning * into n;
 perform public.enqueue_workflow_job('booking_event',jsonb_build_object('event',event,'booking',to_jsonb(n)||jsonb_build_object('booking_assignments',coalesce((select jsonb_agg(jsonb_build_object('nanny_id',x.nanny_id,'slot',x.slot,'response',x.response)) from public.booking_assignments x where x.booking_id=n.id),'[]'::jsonb)),'extraNannyId',old_nanny,'note',p_note),'booking:'||b.id||':'||n.version);
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'booking',b.id,p_action,jsonb_build_object('previousStatus',b.status,'status',n.status,'slot',p_slot));
 return jsonb_build_object('event',event,'version',n.version);
end $function$
;

CREATE OR REPLACE FUNCTION public.run_workflow_automation()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare b public.bookings; changed integer=0;
begin
 for b in select * from public.bookings where status='matched' and match_expires_at<=now() for update skip locked loop
  delete from public.booking_assignments where booking_id=b.id;
  update public.bookings set nanny_id=null,nanny_response=null,parent_confirmed_at=null,status='pending',match_expires_at=null where id=b.id;
  insert into public.ops_tasks(dedupe_key,kind,summary,booking_id) values('proposal-expired:'||b.id||':'||b.version,'match_expired','Match expired; contact the family and propose an available nanny.',b.id) on conflict do nothing;
  perform public.enqueue_workflow_job('ops_notice',jsonb_build_object('summary','A nanny proposal expired. Review the booking in operations.','bookingId',b.id),'expired:'||b.id||':'||b.version);
  changed=changed+1;
 end loop;
 with created_tasks as (insert into public.ops_tasks(dedupe_key,kind,summary,booking_id)
 select 'replacement-overdue:'||pending_booking.id||':'||pending_booking.replacement_requested_at,'replacement_overdue','The replacement deadline has passed. Urgent family follow-up is required.',pending_booking.id from public.bookings pending_booking
 where pending_booking.status not in ('cancelled','completed') and pending_booking.replacement_requested_at is not null and pending_booking.replacement_fulfilled_at is null
 and pending_booking.replacement_requested_at+make_interval(hours=>coalesce((select replacement_sla_hours from public.business_policies limit 1),2))<=now()
 on conflict do nothing returning id,summary,booking_id)
 select count(public.enqueue_workflow_job('ops_notice',jsonb_build_object('summary',summary,'bookingId',booking_id),'escalation:'||id)) into changed from created_tasks;
 update public.ops_tasks t set status='resolved',resolved_at=now() from public.bookings resolved_booking where t.booking_id=resolved_booking.id and t.kind='replacement_overdue' and t.status<>'resolved' and (resolved_booking.replacement_fulfilled_at is not null or resolved_booking.status in ('completed','cancelled'));
 delete from public.workflow_jobs where status='completed' and completed_at<now()-interval '30 days';
 perform public.refresh_nanny_payout_deadlines();
 return changed;
end $function$

;

do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any(array['guard_checkbox_agreement','record_checkbox_agreement','accept_nanny_agreement','nanny_agreement_is_current','nanny_signup_application','save_complete_application','complete_existing_application','claim_nanny_applications','guard_nanny_publication','require_payout_owner','guard_nanny_payout','record_verified_assignment_payout','protect_verified_assignment','protect_booking_finances','update_nanny_payout','record_paid_booking_extra','verify_specialist_payout','refresh_nanny_payout_deadlines','commit_booking_mutation','run_workflow_automation']) loop
 execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 execute format('grant execute on function %s to service_role',f.signature);
 end loop;
end $$;
notify pgrst,'reload schema';
-- Agreements contain encrypted-at-rest payout data in a private PDF. General operations
-- staff can review identity documents, but only the owner can read or alter agreements.
create policy owner_only_private_agreements on storage.objects as restrictive for select to authenticated
using (bucket_id<>'nanny-documents' or (name not like '%/agreements/%' and name not like 'agreements/%') or (select public.is_owner()));

create or replace function public.record_paid_specialist_extra(p_care uuid,p_nanny uuid,p_actor uuid,p_key uuid,p_gross bigint,p_description text,p_reference text,p_note text) returns uuid language plpgsql set search_path='' as $$
declare c public.contact_messages; n public.nannies; previous_gross bigint; fee bigint; payout_id uuid;
begin
 perform public.require_payout_owner(p_actor);
 select * into c from public.contact_messages where id=p_care for update;
 select id into payout_id from public.nanny_payouts where dedupe_key='extra:'||p_key;
 if found then return payout_id; end if;
 if c.commission_bps is distinct from 2200 then raise exception 'Historical extras require review under their original commercial terms.'; end if;
 select * into n from public.nannies where id=p_nanny;
 if not found or not public.nanny_agreement_is_current(n.application_id) or not exists(select 1 from public.nanny_payouts where care_enquiry_id=c.id and nanny_id=p_nanny and entry_kind='specialist') then raise exception 'Choose the verified provider with a current agreement.'; end if;
 if p_gross is null or p_gross<1 or p_gross>100000000 or length(trim(coalesce(p_description,'')))<5 or length(trim(coalesce(p_reference,'')))<3 or length(trim(coalesce(p_note,'')))<10 then raise exception 'Record the agreed paid extra, collected amount, collection reference and completion verification evidence.'; end if;
 select coalesce(sum(gross_subunit),0)+c.quote_amount_kes::bigint*100 into previous_gross from public.nanny_payouts where care_enquiry_id=c.id and entry_kind='paid_extra';
 fee=round((previous_gross+p_gross)::numeric*22/100)::bigint-round(previous_gross::numeric*22/100)::bigint;
 insert into public.nanny_payouts(dedupe_key,care_enquiry_id,nanny_id,category,entry_kind,description,collection_reference,verification_note,gross_subunit,commission_subunit,nanny_subunit,commission_bps,terms_version,completion_verified_at,due_at,status)
 values('extra:'||p_key,c.id,n.id,n.tier::text,'paid_extra',trim(p_description),trim(p_reference),trim(p_note),p_gross,fee,p_gross-fee,2200,'2026-12-03-flat-22',now(),now()+interval '24 hours','pending') returning id into payout_id;
 perform public.enqueue_workflow_job('payout_notice',jsonb_build_object('payoutId',payout_id,'stage','verified'),'nanny-payout:'||payout_id||':verified');
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'nanny_payout',payout_id,'paid_extra_verified',jsonb_build_object('gross',p_gross,'careId',c.id,'nannyId',n.id));
 return payout_id;
end $$;
revoke all on function public.record_paid_specialist_extra(uuid,uuid,uuid,uuid,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.record_paid_specialist_extra(uuid,uuid,uuid,uuid,bigint,text,text,text) to service_role;
create function public.protect_verified_care_finances() returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.nanny_payouts where care_enquiry_id=old.id) and (new.quote_amount_kes is distinct from old.quote_amount_kes or new.commission_bps is distinct from old.commission_bps or new.commercial_terms_version is distinct from old.commercial_terms_version or new.accepted_at is distinct from old.accepted_at or new.service_start is distinct from old.service_start or new.service_end is distinct from old.service_end or new.provider_details is distinct from old.provider_details) then raise exception 'Preserve the verified specialist quote. Record agreed paid extras separately.'; end if;
 return new;
end $$;
revoke all on function public.protect_verified_care_finances() from public,anon,authenticated;
grant execute on function public.protect_verified_care_finances() to service_role;
create trigger preserve_verified_care_finances before update on public.contact_messages for each row execute function public.protect_verified_care_finances();

CREATE OR REPLACE FUNCTION public.update_care_enquiry(p_id uuid, p_actor uuid, p_version integer, p_changes jsonb, p_notice jsonb DEFAULT NULL::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare c public.contact_messages; old_status text;
begin
 if p_changes ?| array['quote_amount_kes','quote_summary','quote_expires_at'] or p_changes->>'care_status'='quoted' then perform public.require_staff_actor(p_actor,true); end if;
 perform public.require_staff_actor(p_actor);
 select * into c from public.contact_messages where id=p_id and care_service is not null for update;
 if not found then raise exception 'Specialist care enquiry not found.'; end if;
 if c.quote_version<>p_version then raise exception using errcode='40001',message='This enquiry changed. Refresh and retry.'; end if;
 old_status=c.care_status;
 if old_status in ('accepted','fulfilled','closed') and p_changes ?| array['quote_summary','quote_amount_kes','quote_expires_at','service_start','service_end','provider_details'] then raise exception 'Accepted quote terms cannot be changed.'; end if;
 c=jsonb_populate_record(c,p_changes);
 if c.assigned_to is not null and not exists(select 1 from public.profiles where id=c.assigned_to and role='admin') then raise exception 'Assign a current operations team member.'; end if;
 if old_status in ('accepted','fulfilled','closed') and c.care_status not in ('fulfilled','closed') then raise exception 'Accepted or closed quotes cannot be silently changed.'; end if;
 if c.care_status='quoted' then
  if c.assigned_to is null or length(coalesce(c.assessment_notes,''))<10 or length(coalesce(c.quote_summary,''))<20 or length(coalesce(c.provider_details,''))<10 then raise exception 'Assign an operator and record the assessment, qualified provider details and complete quote scope.'; end if;
  if c.quote_amount_kes is null or c.quote_amount_kes<=0 or c.quote_expires_at<=now() or c.quote_expires_at is null then raise exception 'Provide a positive quote and a future expiry.'; end if;
  if c.service_start is null or c.service_end is null or c.service_end<c.service_start or c.service_start<(now() at time zone 'Africa/Nairobi')::date then raise exception 'Choose valid service dates.'; end if;
  if p_notice is null then raise exception 'The quote notification must be queued with the quote.'; end if;
  c.quoted_at=now();c.accepted_at=null;c.commission_bps=2200;c.commercial_terms_version='2026-12-03-flat-22';
 elsif c.care_status='accepted' then raise exception 'The family must accept the quote.';
 elsif c.care_status='fulfilled' and old_status<>'accepted' then raise exception 'Only accepted care can be marked fulfilled.';
 elsif c.care_status='assessing' and c.assigned_to is null then raise exception 'Assign an operator before assessment.';
 end if;
 update public.contact_messages set commission_bps=c.commission_bps,commercial_terms_version=c.commercial_terms_version,care_status=c.care_status,assigned_to=c.assigned_to,assessment_notes=c.assessment_notes,provider_details=c.provider_details,quote_summary=c.quote_summary,quote_amount_kes=c.quote_amount_kes,quote_expires_at=c.quote_expires_at,quoted_at=c.quoted_at,accepted_at=c.accepted_at,service_start=c.service_start,service_end=c.service_end,quote_version=quote_version+1 where id=p_id;
 if c.care_status='quoted' then perform public.enqueue_workflow_job('email',jsonb_build_object('sealed',p_notice),'care-quote:'||p_id||':'||(p_version+1)); end if;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'care_enquiry',p_id,'update',jsonb_build_object('previousStatus',old_status,'status',c.care_status));
end $function$
;

create policy server_only_agreement_insert on storage.objects as restrictive for insert to authenticated
with check (bucket_id<>'nanny-documents' or (name not like '%/agreements/%' and name not like 'agreements/%'));
create policy server_only_agreement_update on storage.objects as restrictive for update to authenticated
using (bucket_id<>'nanny-documents' or (name not like '%/agreements/%' and name not like 'agreements/%'))
with check (bucket_id<>'nanny-documents' or (name not like '%/agreements/%' and name not like 'agreements/%'));
create policy server_only_agreement_delete on storage.objects as restrictive for delete to authenticated
using (bucket_id<>'nanny-documents' or (name not like '%/agreements/%' and name not like 'agreements/%'));
