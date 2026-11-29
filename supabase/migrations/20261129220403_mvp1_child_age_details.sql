ALTER TABLE "public"."bookings"
  ADD COLUMN "children_ages" jsonb;

ALTER TABLE "public"."bookings"
  ADD CONSTRAINT "booking_child_ages_shape"
    CHECK (((children_ages IS NULL) OR ((jsonb_typeof(children_ages) = 'array'::text) AND (jsonb_array_length(children_ages) = (children_count)::integer))));


CREATE OR REPLACE FUNCTION public.save_booking_request(p_row jsonb, p_notification jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare b public.bookings;
begin
 if p_row->>'nanny_id' is not null then perform public.check_booking_nanny((p_row->>'nanny_id')::uuid,(p_row->>'check_in')::date,(p_row->>'check_out')::date,p_row->>'children_count',p_row->>'nannies_needed',p_row->>'youngest_age'); end if;
 insert into public.bookings(id,parent_id,nanny_id,parent_name,email,phone,destination,check_in,check_out,children_count,youngest_age,nannies_needed,tier,notes,status,nanny_response,care_type,total_amount_kes,addon_codes,guest_access_token_hash,payment_status,children_ages)
 select r.id,r.parent_id,r.nanny_id,r.parent_name,r.email,r.phone,r.destination,r.check_in,r.check_out,r.children_count,r.youngest_age,r.nannies_needed,r.tier,r.notes,r.status,r.nanny_response,r.care_type,r.total_amount_kes,r.addon_codes,r.guest_access_token_hash,r.payment_status,r.children_ages from jsonb_populate_record(null::public.bookings,p_row) r returning * into b;
 perform public.enqueue_workflow_job('booking_received',jsonb_build_object('booking',to_jsonb(b)||jsonb_build_object('booking_assignments',coalesce((select jsonb_agg(jsonb_build_object('nanny_id',x.nanny_id,'slot',x.slot,'response',x.response)) from public.booking_assignments x where x.booking_id=b.id),'[]'::jsonb)),'notification',p_notification),'booking-received:'||b.id);
 if b.nanny_id is not null then perform public.enqueue_workflow_job('booking_event',jsonb_build_object('event','matched','booking',to_jsonb(b)||jsonb_build_object('booking_assignments',coalesce((select jsonb_agg(jsonb_build_object('nanny_id',x.nanny_id,'slot',x.slot,'response',x.response)) from public.booking_assignments x where x.booking_id=b.id),'[]'::jsonb))),'booking:'||b.id||':0'); end if;
 return b.id;
end $function$

;
