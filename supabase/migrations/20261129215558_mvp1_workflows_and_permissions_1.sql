SET local check_function_bodies = off;

CREATE TABLE "public"."enquiry_correspondence" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "source_kind" text                     NOT NULL,
  "source_id"   uuid                     NOT NULL,
  "actor_id"    uuid                     NOT NULL,
  "recipient"   text                     NOT NULL,
  "subject"     text                     NOT NULL,
  "body"        text                     NOT NULL,
  "request_key" uuid                     NOT NULL,
  "job_id"      uuid,
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "accepted_at" timestamp with time zone,
  CONSTRAINT "enquiry_correspondence_actor_id_request_key_key" UNIQUE (actor_id, request_key),
  CONSTRAINT "enquiry_correspondence_pkey" PRIMARY KEY (id),
  CONSTRAINT "enquiry_correspondence_source_kind_check" CHECK ((source_kind = ANY (ARRAY['contact'::text, 'waitlist'::text, 'reference'::text])))
);

ALTER TABLE "public"."enquiry_correspondence"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."enquiry_correspondence" FROM "anon", "authenticated";

CREATE TABLE "public"."staff_access" (
  "user_id"       uuid                     NOT NULL,
  "is_owner"      boolean                  NOT NULL DEFAULT false,
  "is_active"     boolean                  NOT NULL DEFAULT true,
  "previous_role" public.user_role         NOT NULL DEFAULT 'parent'::public.user_role,
  "changed_by"    uuid,
  "updated_at"    timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "staff_access_pkey" PRIMARY KEY (user_id)
);

ALTER TABLE "public"."staff_access"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."staff_access" FROM "anon", "authenticated";

CREATE TABLE "public"."staff_invitations" (
  "id"          uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "email"       text                     NOT NULL,
  "token_hash"  text                     NOT NULL,
  "invited_by"  uuid                     NOT NULL,
  "expires_at"  timestamp with time zone NOT NULL DEFAULT (now() + '7 days'::interval),
  "created_at"  timestamp with time zone NOT NULL DEFAULT now(),
  "accepted_at" timestamp with time zone,
  "accepted_by" uuid,
  "revoked_at"  timestamp with time zone,
  CONSTRAINT "staff_invitations_pkey" PRIMARY KEY (id),
  CONSTRAINT "staff_invitations_token_hash_key" UNIQUE (token_hash)
);

ALTER TABLE "public"."staff_invitations"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."staff_invitations" FROM "anon", "authenticated";

ALTER TABLE "public"."contact_messages"
  ADD COLUMN "childcare_details" jsonb;

ALTER TABLE "public"."nanny_applications"
  ADD COLUMN "review_feedback" text;

ALTER TABLE "public"."nanny_applications"
  ADD COLUMN "interview_reason" text;

ALTER TABLE "public"."nanny_applications"
  ADD COLUMN "agreement_submitted_name" text;

ALTER TABLE "public"."ops_tasks"
  ADD COLUMN "due_at" timestamp WITH time zone;

ALTER TABLE "public"."ops_tasks"
  ADD COLUMN "updated_at" timestamp WITH time zone NOT NULL DEFAULT now();

ALTER TYPE "public"."application_status" ADD VALUE 'changes_requested' AFTER 'rejected';

