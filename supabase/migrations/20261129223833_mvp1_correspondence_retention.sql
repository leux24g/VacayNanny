ALTER TABLE "public"."enquiry_correspondence"
  DROP CONSTRAINT "enquiry_correspondence_job_id_fkey";

ALTER TABLE "public"."enquiry_correspondence"
  ADD CONSTRAINT "enquiry_correspondence_job_id_fkey" FOREIGN KEY (job_id) REFERENCES public.workflow_jobs(id) ON DELETE SET NULL;
