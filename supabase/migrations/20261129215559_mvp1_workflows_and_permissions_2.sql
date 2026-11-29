SET local check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.accept_nanny_agreement (
  p_application uuid,
  p_actor       uuid,
  p_acceptance  jsonb
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare a public.nanny_applications;
begin
 select * into a from public.nanny_applications where id=p_application for update;
 if not found then raise exception 'Application not found.'; end if;
 if public.otp_email_user(a.email) is distinct from p_actor
 or (a.user_id is not null and a.user_id<>p_actor) then raise insufficient_privilege; end if;
 if a.status='rejected' then raise exception 'Contact VacayNanny before updating a rejected application.'; end if;
 if p_acceptance->>'version' is distinct from '2026-11-24-revised'
 or p_acceptance->>'document_sha256' is distinct from '9eb913dbb9d462385a60abf97ddb478dc48f13519aab258ae78d4257ba98fc71'
 or lower(regexp_replace(trim(p_acceptance->>'signer_name'),'\s+',' ','g')) is distinct from lower(regexp_replace(trim(a.full_name),'\s+',' ','g'))
 then raise exception 'Read and accept the current agreement using your application legal name.'; end if;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) select p_actor,'application',a.id,'agreement_acceptance_renewed',to_jsonb(c) from public.nanny_agreement_acceptances c where application_id=a.id and version=p_acceptance->>'version';
 insert into public.nanny_agreement_acceptances(application_id,version,document_sha256,signer_name,details)
 values(a.id,p_acceptance->>'version',p_acceptance->>'document_sha256',p_acceptance->>'signer_name',p_acceptance->'details') on conflict(application_id,version) do update set signer_name=excluded.signer_name,details=excluded.details,accepted_at=now();
end $function$;

CREATE OR REPLACE FUNCTION public.accept_staff_invitation (
  p_actor uuid,
  p_hash  text,
  p_verified_email text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare invitation public.staff_invitations; verified text; original public.user_role;
begin
 verified=lower(p_verified_email);
 if public.otp_email_user(verified) is distinct from p_actor then raise insufficient_privilege; end if;
 select * into invitation from public.staff_invitations where token_hash=p_hash for update;
 if not found or verified is null or verified<>invitation.email or invitation.revoked_at is not null or invitation.expires_at<now() then raise exception 'This invitation is unavailable, expired or belongs to another verified email.'; end if;
 if invitation.accepted_at is not null then
  if invitation.accepted_by=p_actor then return; end if;
  raise exception 'This invitation has already been used.';
 end if;
 perform public.require_staff_actor(invitation.invited_by,true);
 select role into original from public.profiles where id=p_actor for update;
 if not found then raise exception 'Complete account registration first.'; end if;
 insert into public.staff_access(user_id,is_active,previous_role,changed_by) values(p_actor,true,case when original='admin' then 'parent'::public.user_role else original end,invitation.invited_by)
 on conflict(user_id) do update set is_active=true,changed_by=excluded.changed_by,updated_at=now();
 update public.profiles set role='admin' where id=p_actor;
 update public.staff_invitations set accepted_at=now(),accepted_by=p_actor where id=invitation.id;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'staff_invitation',invitation.id,'accepted',jsonb_build_object('invitedBy',invitation.invited_by));
end $function$;

REVOKE ALL ON FUNCTION "public"."accept_staff_invitation"(uuid, text, text) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.bootstrap_workspace_owner (
  p_user uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
 perform pg_advisory_xact_lock(hashtext('vacaynanny-owner'));
 if exists(select 1 from public.staff_access where is_owner) then raise exception 'An owner is already assigned.'; end if;
 if not exists(select 1 from public.profiles p where p.id=p_user and p.role='admin' and public.otp_email_user(p.email)=p.id) then raise exception 'Choose a verified administrator.'; end if;
 insert into public.staff_access(user_id,is_owner,is_active) values(p_user,true,true)
 on conflict(user_id) do update set is_owner=true,is_active=true,updated_at=now();
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_user,'staff',p_user,'owner_assigned');
end $function$;

REVOKE ALL ON FUNCTION "public"."bootstrap_workspace_owner"(uuid) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.guard_booking_workflow()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $function$
begin
 if tg_op='INSERT' or new.check_in is distinct from old.check_in or new.check_out is distinct from old.check_out then
  if new.check_out<=new.check_in or new.check_out-new.check_in>366 then raise exception 'Choose a valid care date range of up to one year.'; end if;
 end if;
 if tg_op='UPDATE' and new.status='in_progress' and old.status<>'in_progress' and exists(select 1 from public.booking_assignments x join public.nannies carer on carer.id=x.nanny_id where x.booking_id=new.id and carer.is_suspended) then raise exception 'An assigned carer is suspended. Arrange a replacement before starting care.'; end if;
 if tg_op='UPDATE' and new.status='in_progress' and old.status<>'in_progress' and (new.parent_confirmed_at is null or new.nanny_response is distinct from 'accepted' or (select count(*) from public.booking_assignments where booking_id=new.id and response='accepted')<>new.nannies_needed::integer) then raise exception 'The family and every assigned nanny must accept before care starts.'; end if;
 if (tg_op='INSERT' or new.nannies_needed is distinct from old.nannies_needed) and new.nannies_needed !~ '^[1-3]$' then raise exception 'Choose one, two or three nannies.'; end if;
 if tg_op='UPDATE' then new.version=old.version+1; end if;
 if new.status='matched' and (tg_op='INSERT' or old.status<>'matched' or new.nanny_id is distinct from old.nanny_id or new.check_in is distinct from old.check_in or new.check_out is distinct from old.check_out) then
 new.match_expires_at=least(now()+interval '24 hours',greatest(now()+interval '1 hour',new.check_in::timestamp at time zone 'Africa/Nairobi'));
 elsif new.status<>'matched' then new.match_expires_at=null; end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.guard_nanny_publication()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $function$
begin
 if new.is_active and (tg_op='INSERT' or not old.is_active) then
  if not public.nanny_agreement_is_current(new.application_id) then raise exception 'The nanny must accept the current agreement before activation.'; end if;
  if not exists(select 1 from public.nanny_applications a where a.id=new.application_id and a.status='approved' and a.agreement_signed_path is not null and a.agreement_reviewed_at is not null and a.agreement_reviewed_by is not null) then raise exception 'Approve the application and review the signed agreement before publishing.'; end if;
  if not exists(select 1 from public.nanny_applications a where a.id=new.application_id and a.vetting_reviewed_at is not null and a.vetting_reviewed_by is not null and a.vetting_checks @> '{"identity":true,"policeClearance":true,"references":true,"qualifications":true}') then raise exception 'Complete and record all verification checks before publishing.'; end if;
 end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION public.invite_staff (
  p_actor  uuid,
  p_email  text,
  p_hash   text,
  p_notice jsonb
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare identifier uuid;
begin
 perform public.require_staff_actor(p_actor,true);
 if p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_hash !~ '^[a-f0-9]{64}$' then raise exception 'Provide a valid invitation.'; end if;
 perform pg_advisory_xact_lock(hashtext(lower(p_email)));
 update public.staff_invitations set revoked_at=now() where lower(email)=lower(p_email) and accepted_at is null and revoked_at is null;
 insert into public.staff_invitations(email,token_hash,invited_by) values(lower(p_email),p_hash,p_actor) returning id into identifier;
 perform public.enqueue_workflow_job('email',jsonb_build_object('sealed',p_notice),'staff-invite:'||identifier);
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'staff_invitation',identifier,'invited');
 return identifier;
end $function$;

REVOKE ALL ON FUNCTION "public"."invite_staff"(uuid, text, text, jsonb) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.is_admin()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select public.has_email_otp_session() and exists(select 1 from public.profiles p left join public.staff_access s on s.user_id=p.id
 where p.id=(select auth.uid()) and p.role='admin' and coalesce(s.is_active,true));
$function$;

CREATE OR REPLACE FUNCTION public.is_owner()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select public.has_email_otp_session() and exists(select 1 from public.staff_access s join public.profiles p on p.id=s.user_id
 where s.user_id=(select auth.uid()) and s.is_owner and s.is_active and p.role='admin');
$function$;

CREATE OR REPLACE FUNCTION public.manage_staff_access (
  p_actor  uuid,
  p_user   uuid,
  p_active boolean,
  p_remove boolean DEFAULT false
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare original public.user_role;
begin
 perform public.require_staff_actor(p_actor,true);
 perform pg_advisory_xact_lock(hashtext('vacaynanny-owner'));
 if exists(select 1 from public.staff_access where user_id=p_user and is_owner) then raise exception 'The owner cannot be deactivated or removed.'; end if;
 select role into original from public.profiles where id=p_user for update;
 if not found then raise exception 'Account not found.'; end if;
 insert into public.staff_access(user_id,is_active,previous_role,changed_by) values(p_user,p_active and not p_remove,case when original='admin' then 'parent'::public.user_role else original end,p_actor)
 on conflict(user_id) do update set is_active=excluded.is_active,changed_by=p_actor,updated_at=now();
 update public.profiles set role=case when p_active and not p_remove then 'admin'::public.user_role else (select previous_role from public.staff_access where user_id=p_user) end where id=p_user;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'staff',p_user,case when p_remove then 'access_removed' when p_active then 'activated' else 'deactivated' end);
end $function$;

REVOKE ALL ON FUNCTION "public"."manage_staff_access"(uuid, uuid, boolean, boolean) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.nanny_agreement_is_current (
  p_application uuid
)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SET search_path TO ''
  AS $function$
 select exists(select 1 from public.nanny_agreement_acceptances c join public.nanny_applications a on a.id=c.application_id
 where c.application_id=p_application and c.version='2026-11-24-revised' and c.document_sha256='9eb913dbb9d462385a60abf97ddb478dc48f13519aab258ae78d4257ba98fc71'
 and lower(regexp_replace(trim(c.signer_name),'\s+',' ','g'))=lower(regexp_replace(trim(a.full_name),'\s+',' ','g')));
$function$;

CREATE OR REPLACE FUNCTION public.protect_workspace_owner()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
 if exists(select 1 from public.staff_access where user_id=old.id and is_owner) and (tg_op='DELETE' or new.role<>'admin') then raise exception 'The workspace owner must retain access.'; end if;
 if tg_op='DELETE' then return old; end if; return new;
end $function$;

REVOKE ALL ON FUNCTION "public"."protect_workspace_owner"() FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.queue_enquiry_reply (
  p_actor   uuid,
  p_kind    text,
  p_source  uuid,
  p_subject text,
  p_body    text,
  p_key     uuid,
  p_notice  jsonb
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare identifier uuid; recipient text; job uuid;
begin
 perform public.require_staff_actor(p_actor);
 if p_kind='contact' then select email into recipient from public.contact_messages where id=p_source;
 elsif p_kind='reference' then select email into recipient from public.nanny_references where id=p_source;
 elsif p_kind='waitlist' then select email into recipient from public.waitlist where id=p_source;
 else raise exception 'Choose an enquiry.'; end if;
 if recipient is null or length(trim(p_body)) not between 1 and 5000 or length(trim(p_subject)) not between 1 and 200 then raise exception 'Provide a subject and reply.'; end if;
 insert into public.enquiry_correspondence(source_kind,source_id,actor_id,recipient,subject,body,request_key) values(p_kind,p_source,p_actor,recipient,p_subject,p_body,p_key)
 on conflict(actor_id,request_key) do nothing returning id into identifier;
 if identifier is null then return (select id from public.enquiry_correspondence where actor_id=p_actor and request_key=p_key); end if;
 job=public.enqueue_workflow_job('email',jsonb_build_object('sealed',p_notice),'enquiry-reply:'||identifier);
 update public.enquiry_correspondence set job_id=job where id=identifier;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'enquiry',p_source,'reply_queued',jsonb_build_object('correspondenceId',identifier));
 return identifier;
end $function$;

REVOKE ALL ON FUNCTION "public"."queue_enquiry_reply"(uuid, text, uuid, text, text, uuid, jsonb) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.record_nanny_agreement (
  p_id    uuid,
  p_actor uuid,
  p_path  text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $function$
declare a public.nanny_applications;
begin
 perform public.require_staff_actor(p_actor,true);
 select * into a from public.nanny_applications where id=p_id for update;
 if not found or a.status<>'approved' then raise exception 'Approve the application before recording its signed agreement.'; end if;
 if not public.nanny_agreement_is_current(a.id) then raise exception 'The nanny must accept the current agreement before signed-document review.'; end if;
 if p_path like a.id::text||'/agreements/submitted-%' and a.agreement_submitted_path is distinct from p_path then raise exception 'The submitted agreement changed. Refresh before reviewing.'; end if;
 update public.nanny_applications set agreement_signed_path=p_path,agreement_reviewed_at=now(),agreement_reviewed_by=p_actor where id=p_id;
 update public.ops_tasks set status='resolved',resolved_at=now(),assigned_to=p_actor where dedupe_key='agreement-review:'||p_id;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'application',p_id,'agreement_reviewed');
end $function$;

CREATE OR REPLACE FUNCTION public.require_staff_actor (
  p_actor uuid,
  p_owner boolean DEFAULT false
)
  RETURNS void
  LANGUAGE plpgsql
  STABLE
  SET search_path TO ''
  AS $function$
begin
 if not exists(select 1 from public.profiles p left join public.staff_access s on s.user_id=p.id where p.id=p_actor and p.role='admin' and coalesce(s.is_active,true) and (not p_owner or s.is_owner)) then raise insufficient_privilege using message='This action requires an active authorised administrator.'; end if;
end $function$;

REVOKE ALL ON FUNCTION "public"."require_staff_actor"(uuid, boolean) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.review_nanny_application (
  p_id               uuid,
  p_actor            uuid,
  p_changes          jsonb,
  p_notify_interview boolean DEFAULT false
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $function$
declare a public.nanny_applications; old_status public.application_status; check_name text;
begin
 perform public.require_staff_actor(p_actor);
 select * into a from public.nanny_applications where id=p_id for update;
 if not found then raise exception 'Application not found.'; end if;
 old_status=a.status;
 a=jsonb_populate_record(a,p_changes);
 if a.status::text='changes_requested' and length(trim(coalesce(a.review_feedback,'')))<5 then raise exception 'Explain exactly which changes or documents are required.'; end if;
 if a.status='rejected' and length(trim(coalesce(a.admin_notes,'')))<5 then raise exception 'Record the internal reason for rejection.'; end if;
 if (p_notify_interview or (p_changes ? 'interview_at' and a.interview_at is not null)) and (a.interview_at is null or length(trim(coalesce(a.interview_reason,'')))<5) then raise exception 'Record the material concern requiring an exceptional interview.'; end if;
 if a.status='approved' then
  if not public.nanny_agreement_is_current(a.id) then raise exception 'The nanny must accept the current agreement before approval.'; end if;
  foreach check_name in array array['identity','policeClearance','references','qualifications'] loop
   if a.vetting_checks->>check_name is distinct from 'true' then raise exception 'Complete every verification check before approving.'; end if;
  end loop;
  if (select count(*) from public.nanny_references where application_id=a.id)<2 then raise exception 'Two references are required before approval.'; end if;
  if exists(select required_kind.kind from unnest(array['photo','id_front','id_back','selfie','cogc']) required_kind(kind) where not exists(select 1 from public.nanny_documents d where d.application_id=a.id and d.kind::text=required_kind.kind)) then raise exception 'Verify the complete identity and police clearance documents first.'; end if;
  a.vetting_reviewed_at=now();a.vetting_reviewed_by=p_actor;
  update public.ops_tasks set status='resolved',resolved_at=now(),assigned_to=p_actor where dedupe_key='document-review:'||a.id;
 end if;
 if a.status<>old_status then a.decision_version=a.decision_version+1; end if;
 if a.status='approved' and old_status<>'approved' then a.approval_email_sent_at=null; end if;
 update public.nanny_applications set decision_version=a.decision_version,approval_email_sent_at=a.approval_email_sent_at,status=a.status,admin_notes=a.admin_notes,review_feedback=a.review_feedback,interview_reason=a.interview_reason,interview_at=a.interview_at,estimated_tier=a.estimated_tier,vetting_checks=a.vetting_checks,vetting_reviewed_at=a.vetting_reviewed_at,vetting_reviewed_by=a.vetting_reviewed_by where id=p_id;
 if a.status='approved' and a.user_id is not null then update public.profiles set role='nanny' where id=a.user_id and role<>'admin'; end if;
 if old_status='approved' and a.status<>'approved' then update public.nannies set is_active=false,is_suspended=true,suspension_reason='Application approval withdrawn' where application_id=p_id; end if;
 if a.status::text in ('approved','rejected','changes_requested') and (a.status<>old_status or (a.status='approved' and a.approval_email_sent_at is null)) then
  perform public.enqueue_workflow_job('application_status',jsonb_build_object('applicationId',p_id,'status',a.status,'decisionVersion',a.decision_version),'application-status:'||p_id||':'||a.status||':'||a.decision_version);
 end if;
 if p_notify_interview and a.interview_at is not null then perform public.enqueue_workflow_job('application_interview',jsonb_build_object('applicationId',p_id,'interviewAt',a.interview_at),'interview:'||p_id||':'||a.interview_at); end if;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'application',p_id,'review',jsonb_build_object('previousStatus',old_status,'status',a.status,'checks',a.vetting_checks));
end $function$;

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
 select jsonb_object_agg(key,value) into allowed from jsonb_each(p_changes) where key=any(array['full_name','date_of_birth','phone','country_code','gender','languages','county','town','national_id_number','kra_pin','cogc_status','cogc_date','experience_years','age_groups','services','bio','certifications','swimming','cooking','tutoring','driving','special_needs','available_days','earliest_start','latest_end','willing_to_travel','preferred_locations','comfortable_pets','comfortable_multiple']);
 revised=jsonb_populate_record(a,coalesce(allowed,'{}'));
 if length(trim(revised.full_name))<2 or nullif(trim(revised.phone),'') is null or revised.date_of_birth is null or revised.date_of_birth>current_date-interval '21 years' or nullif(trim(revised.national_id_number),'') is null then raise exception 'Provide complete legal details and an adult date of birth.'; end if;
 if jsonb_array_length(p_references)<>2 or exists(select 1 from jsonb_array_elements(p_references) r where length(trim(coalesce(r->>'full_name','')))<2 or length(trim(coalesce(r->>'phone','')))<6) then raise exception 'Provide two complete references.'; end if;
 if p_references->0->>'phone'=p_references->1->>'phone' then raise exception 'Provide two different reference contacts.'; end if;
 update public.nanny_applications set full_name=revised.full_name,date_of_birth=revised.date_of_birth,phone=revised.phone,country_code=revised.country_code,gender=revised.gender,languages=revised.languages,county=revised.county,town=revised.town,national_id_number=revised.national_id_number,kra_pin=revised.kra_pin,cogc_status=revised.cogc_status,cogc_date=revised.cogc_date,experience_years=revised.experience_years,age_groups=revised.age_groups,services=revised.services,bio=revised.bio,certifications=revised.certifications,swimming=revised.swimming,cooking=revised.cooking,tutoring=revised.tutoring,driving=revised.driving,special_needs=revised.special_needs,available_days=revised.available_days,earliest_start=revised.earliest_start,latest_end=revised.latest_end,willing_to_travel=revised.willing_to_travel,preferred_locations=revised.preferred_locations,comfortable_pets=revised.comfortable_pets,comfortable_multiple=revised.comfortable_multiple,status='reviewing',decision_version=decision_version+1,agreement_signed_path=null,agreement_reviewed_at=null,agreement_reviewed_by=null,vetting_checks='{}',vetting_reviewed_at=null,vetting_reviewed_by=null,updated_at=now() where id=a.id;
 delete from public.nanny_references where application_id=a.id;
 for item in select value from jsonb_array_elements(p_references) loop insert into public.nanny_references(application_id,full_name,relationship,employer,phone,email,country_code,permission_to_contact,sort_order) values(a.id,item->>'full_name',item->>'relationship',item->>'employer',item->>'phone',item->>'email',item->>'country_code',item->>'permission_to_contact',coalesce((item->>'sort_order')::integer,0));end loop;
 insert into public.ops_tasks(dedupe_key,kind,summary) values('application-resubmitted:'||a.id||':'||(a.decision_version+1),'application_review','An applicant has returned the requested updates. Review their evidence.');
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'application',a.id,'changes_resubmitted',jsonb_build_object('changedFields',coalesce(allowed,'{}')));
end $function$;

REVOKE ALL ON FUNCTION "public"."save_application_corrections"(uuid, uuid, jsonb, jsonb) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.save_contact_enquiry (
  p_row    jsonb,
  p_notice jsonb DEFAULT NULL::jsonb
)
  RETURNS uuid
  LANGUAGE plpgsql
  SET search_path TO 'public'
  AS $function$
declare c public.contact_messages;
begin
 insert into public.contact_messages(id,name,email,subject,message,care_service,family_id,guest_access_token_hash,childcare_details,service_start,service_end)
 select r.id,r.name,r.email,r.subject,r.message,r.care_service,r.family_id,r.guest_access_token_hash,r.childcare_details,r.service_start,r.service_end from jsonb_populate_record(null::public.contact_messages,p_row) r on conflict(id) do nothing returning * into c;
 if c.id is null then
  select * into c from public.contact_messages where id=(p_row->>'id')::uuid;
  if c.childcare_details is distinct from p_row->'childcare_details' then raise exception using errcode='23505',message='This request was already saved with different details. Review the existing request first.'; end if;
  return c.id;
 end if;
 perform public.enqueue_workflow_job('ops_notice',jsonb_build_object('summary',case when c.care_service is not null then 'A new specialist care enquiry needs assignment and assessment.' else 'A new contact enquiry is waiting in your inbox.' end),'contact-notice:'||c.id);
 if p_notice is not null then perform public.enqueue_workflow_job('email',jsonb_build_object('sealed',p_notice),'care-received:'||c.id); end if;
 return c.id;
end $function$;

CREATE OR REPLACE FUNCTION public.staff_permissions()
  RETURNS jsonb
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO ''
  AS $function$
 select jsonb_build_object('isOwner',coalesce(s.is_owner,false),'isActive',p.role='admin' and coalesce(s.is_active,true))
 from public.profiles p left join public.staff_access s on s.user_id=p.id
 where p.id=(select auth.uid()) and public.has_email_otp_session();
$function$;

REVOKE ALL ON FUNCTION "public"."staff_permissions"() FROM PUBLIC, "anon";

CREATE OR REPLACE FUNCTION public.stage_nanny_agreement (
  p_id    uuid,
  p_actor uuid,
  p_path  text,
  p_name  text
)
  RETURNS void
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
begin
 perform public.require_staff_actor(p_actor);
 if p_path not like p_id::text||'/agreements/%' or not exists(select 1 from storage.objects where bucket_id='nanny-documents' and name=p_path) then raise exception 'Upload the signed PDF first.'; end if;
 update public.nanny_applications set agreement_submitted_path=p_path,agreement_submitted_name=left(p_name,200),agreement_signed_path=null,agreement_reviewed_at=null,agreement_reviewed_by=null where id=p_id and status<>'rejected';
 if not found then raise exception 'This application cannot receive an agreement.'; end if;
 update public.nannies set is_active=false where application_id=p_id and is_active;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action) values(p_actor,'application',p_id,'agreement_uploaded');
end $function$;

REVOKE ALL ON FUNCTION "public"."stage_nanny_agreement"(uuid, uuid, text, text) FROM PUBLIC, "anon", "authenticated";

CREATE OR REPLACE FUNCTION public.update_care_enquiry (
  p_id      uuid,
  p_actor   uuid,
  p_version integer,
  p_changes jsonb,
  p_notice  jsonb   DEFAULT NULL::jsonb
)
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
  c.quoted_at=now();c.accepted_at=null;
 elsif c.care_status='accepted' then raise exception 'The family must accept the quote.';
 elsif c.care_status='fulfilled' and old_status<>'accepted' then raise exception 'Only accepted care can be marked fulfilled.';
 elsif c.care_status='assessing' and c.assigned_to is null then raise exception 'Assign an operator before assessment.';
 end if;
 update public.contact_messages set care_status=c.care_status,assigned_to=c.assigned_to,assessment_notes=c.assessment_notes,provider_details=c.provider_details,quote_summary=c.quote_summary,quote_amount_kes=c.quote_amount_kes,quote_expires_at=c.quote_expires_at,quoted_at=c.quoted_at,accepted_at=c.accepted_at,service_start=c.service_start,service_end=c.service_end,quote_version=quote_version+1 where id=p_id;
 if c.care_status='quoted' then perform public.enqueue_workflow_job('email',jsonb_build_object('sealed',p_notice),'care-quote:'||p_id||':'||(p_version+1)); end if;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'care_enquiry',p_id,'update',jsonb_build_object('previousStatus',old_status,'status',c.care_status));
end $function$;

CREATE OR REPLACE FUNCTION public.update_ops_task (
  p_id       uuid,
  p_actor    uuid,
  p_status   text,
  p_assignee uuid                     DEFAULT NULL::uuid,
  p_due      timestamp with time zone DEFAULT NULL::timestamp WITH time zone,
  p_expected text                     DEFAULT NULL::text
)
  RETURNS jsonb
  LANGUAGE plpgsql
  SET search_path TO ''
  AS $function$
declare t public.ops_tasks;
begin
 perform public.require_staff_actor(p_actor);
 if p_status not in('open','acknowledged','resolved') then raise exception 'Choose a valid follow-up status.'; end if;
 select * into t from public.ops_tasks where id=p_id for update;
 if not found then raise exception 'Follow-up not found.'; end if;
 -- Repeated resolution and stale take requests are safe; never reopen resolved work implicitly.
 if t.status='resolved' then return to_jsonb(t); end if;
 if p_expected is not null and t.status<>p_expected and t.status<>p_status then raise exception 'This follow-up changed. Refresh before updating it.'; end if;
 if p_assignee is not null then perform public.require_staff_actor(p_assignee); end if;
 update public.ops_tasks set status=p_status,assigned_to=coalesce(p_assignee,assigned_to,p_actor),due_at=coalesce(p_due,due_at),resolved_at=case when p_status='resolved' then now() else null end,updated_at=now() where id=p_id returning * into t;
 insert into public.workflow_audit(actor_id,entity_type,entity_id,action,details) values(p_actor,'ops_task',p_id,p_status,jsonb_build_object('assignedTo',t.assigned_to,'dueAt',t.due_at));
 return to_jsonb(t);
end $function$;

REVOKE ALL ON FUNCTION "public"."update_ops_task"(uuid, uuid, text, uuid, timestamp WITH time zone, text) FROM PUBLIC, "anon", "authenticated";

ALTER TABLE "public"."enquiry_correspondence"
  ADD CONSTRAINT "enquiry_correspondence_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES public.profiles(id);

ALTER TABLE "public"."enquiry_correspondence"
  ADD CONSTRAINT "enquiry_correspondence_job_id_fkey" FOREIGN KEY (job_id) REFERENCES public.workflow_jobs(id);

ALTER TABLE "public"."staff_access"
  ADD CONSTRAINT "staff_access_changed_by_fkey" FOREIGN KEY (changed_by) REFERENCES public.profiles(id);

ALTER TABLE "public"."staff_access"
  ADD CONSTRAINT "staff_access_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id);

ALTER TABLE "public"."staff_invitations"
  ADD CONSTRAINT "staff_invitations_accepted_by_fkey" FOREIGN KEY (accepted_by) REFERENCES public.profiles(id);

ALTER TABLE "public"."staff_invitations"
  ADD CONSTRAINT "staff_invitations_invited_by_fkey" FOREIGN KEY (invited_by) REFERENCES public.profiles(id);

CREATE UNIQUE INDEX one_workspace_owner ON public.staff_access USING btree (is_owner)
  WHERE is_owner;

CREATE TRIGGER protect_workspace_owner
  BEFORE DELETE OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_workspace_owner();

CREATE POLICY "owner_financial_bookings" ON "public"."bookings"
  AS RESTRICTIVE
  FOR SELECT
  TO "authenticated"
  USING (((NOT ( SELECT public.is_admin() AS is_admin)) OR ( SELECT public.is_owner() AS is_owner) OR (parent_id = ( SELECT auth.uid() AS uid))));

CREATE POLICY "owner_financial_enquiries" ON "public"."contact_messages"
  AS RESTRICTIVE
  FOR SELECT
  TO "authenticated"
  USING (((NOT ( SELECT public.is_admin() AS is_admin)) OR ( SELECT public.is_owner() AS is_owner)));

REVOKE ALL ON FUNCTION "public"."accept_staff_invitation"(uuid, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."accept_staff_invitation"(uuid, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."accept_staff_invitation"(uuid, text, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."bootstrap_workspace_owner"(uuid) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."bootstrap_workspace_owner"(uuid) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."bootstrap_workspace_owner"(uuid) TO "service_role";

REVOKE ALL ON FUNCTION "public"."invite_staff"(uuid, text, text, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."invite_staff"(uuid, text, text, jsonb) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."invite_staff"(uuid, text, text, jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."is_owner"() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION "public"."is_owner"() TO "anon", "authenticated";

REVOKE ALL ON FUNCTION "public"."is_owner"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_owner"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."is_owner"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."manage_staff_access"(uuid, uuid, boolean, boolean) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."manage_staff_access"(uuid, uuid, boolean, boolean) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."manage_staff_access"(uuid, uuid, boolean, boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."protect_workspace_owner"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."protect_workspace_owner"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."protect_workspace_owner"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."queue_enquiry_reply"(uuid, text, uuid, text, text, uuid, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."queue_enquiry_reply"(uuid, text, uuid, text, text, uuid, jsonb) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."queue_enquiry_reply"(uuid, text, uuid, text, text, uuid, jsonb) TO "service_role";

REVOKE ALL ON FUNCTION "public"."require_staff_actor"(uuid, boolean) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."require_staff_actor"(uuid, boolean) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."require_staff_actor"(uuid, boolean) TO "service_role";

REVOKE ALL ON FUNCTION "public"."save_application_corrections"(uuid, uuid, jsonb, jsonb) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."save_application_corrections"(uuid, uuid, jsonb, jsonb) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."save_application_corrections"(uuid, uuid, jsonb, jsonb) TO "service_role";

GRANT EXECUTE ON FUNCTION "public"."staff_permissions"() TO "authenticated";

REVOKE ALL ON FUNCTION "public"."staff_permissions"() FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_permissions"() TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."staff_permissions"() TO "service_role";

REVOKE ALL ON FUNCTION "public"."stage_nanny_agreement"(uuid, uuid, text, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."stage_nanny_agreement"(uuid, uuid, text, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."stage_nanny_agreement"(uuid, uuid, text, text) TO "service_role";

REVOKE ALL ON FUNCTION "public"."update_ops_task"(uuid, uuid, text, uuid, timestamp WITH time zone, text) FROM "postgres";

GRANT EXECUTE ON FUNCTION "public"."update_ops_task"(uuid, uuid, text, uuid, timestamp WITH time zone, text) TO "postgres";

GRANT EXECUTE ON FUNCTION "public"."update_ops_task"(uuid, uuid, text, uuid, timestamp WITH time zone, text) TO "service_role";

REVOKE ALL ON TABLE "public"."enquiry_correspondence" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."enquiry_correspondence" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."enquiry_correspondence" TO "service_role";

REVOKE ALL ON TABLE "public"."staff_access" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_access" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_access" TO "service_role";

REVOKE ALL ON TABLE "public"."staff_invitations" FROM "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_invitations" TO "postgres";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."staff_invitations" TO "service_role";


-- Existing administrators retain operations access; the owner is assigned separately
-- by verified identity during release, never inferred from editable metadata.
insert into public.staff_access(user_id) select id from public.profiles where role='admin' on conflict do nothing;
update public.nanny_applications set status='reviewing' where status='interview';
