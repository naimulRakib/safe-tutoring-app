-- drizzle-kit generated, with ONE manual fix applied: drizzle-kit renders
-- the geography(Point, 4326) customType (db/schema/_shared.ts) by quoting
-- the whole dataType() string as a single identifier — "geography(Point,
-- 4326)" — which Postgres cannot parse as a type name. Every occurrence
-- below has had those surrounding quotes removed. Any future
-- `drizzle-kit generate` that touches a geography column will reintroduce
-- the quoted form and needs the same fix:
--   sed -i '' 's/"geography(Point, 4326)"/geography(Point, 4326)/g' <file>

CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TYPE "app"."alert_status" AS ENUM('active', 'acknowledged', 'resolved', 'false_alarm');--> statement-breakpoint
CREATE TYPE "app"."application_status" AS ENUM('pending', 'shortlisted', 'accepted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TYPE "app"."class_level" AS ENUM('primary', 'jsc', 'ssc', 'hsc', 'o_level', 'a_level', 'admission', 'university');--> statement-breakpoint
CREATE TYPE "app"."contract_status" AS ENUM('proposed', 'active', 'paused', 'ended');--> statement-breakpoint
CREATE TYPE "app"."curriculum" AS ENUM('bangla_medium', 'english_version', 'english_medium', 'madrasah');--> statement-breakpoint
CREATE TYPE "app"."document_kind" AS ENUM('nid', 'student_id', 'cv', 'certificate');--> statement-breakpoint
CREATE TYPE "app"."gender_pref" AS ENUM('male', 'female', 'any');--> statement-breakpoint
CREATE TYPE "app"."initiated_by" AS ENUM('tutor_applied', 'family_invited');--> statement-breakpoint
CREATE TYPE "app"."locale" AS ENUM('bn', 'en');--> statement-breakpoint
CREATE TYPE "app"."notification_kind" AS ENUM('application_received', 'application_accepted', 'application_declined', 'new_message', 'session_reminder', 'session_overdue', 'contract_proposed', 'ledger_due', 'review_received', 'verification_update', 'safety_alert');--> statement-breakpoint
CREATE TYPE "app"."report_reason" AS ENUM('unsafe_behaviour', 'no_show', 'harassment', 'payment_dispute', 'fake_profile', 'other');--> statement-breakpoint
CREATE TYPE "app"."report_status" AS ENUM('open', 'reviewing', 'closed');--> statement-breakpoint
CREATE TYPE "app"."request_status" AS ENUM('open', 'paused', 'filled', 'closed', 'expired');--> statement-breakpoint
CREATE TYPE "app"."session_kind" AS ENUM('demo', 'regular');--> statement-breakpoint
CREATE TYPE "app"."session_status" AS ENUM('scheduled', 'checked_in', 'completed', 'missed', 'cancelled', 'overdue');--> statement-breakpoint
CREATE TYPE "app"."teaching_mode" AS ENUM('home', 'online', 'both');--> statement-breakpoint
CREATE TYPE "app"."user_role" AS ENUM('family', 'tutor', 'admin');--> statement-breakpoint
CREATE TYPE "app"."verification_status" AS ENUM('unverified', 'pending', 'verified', 'rejected');--> statement-breakpoint
CREATE TABLE "app"."area_links" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."area_links_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"from_area_id" integer NOT NULL,
	"to_area_id" integer NOT NULL,
	"travel_minutes" integer NOT NULL,
	CONSTRAINT "area_links_travel_minutes_check" CHECK ("app"."area_links"."travel_minutes" > 0),
	CONSTRAINT "area_links_not_self_check" CHECK ("app"."area_links"."from_area_id" <> "app"."area_links"."to_area_id")
);
--> statement-breakpoint
CREATE TABLE "app"."areas" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."areas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"city_id" integer NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"centroid" geography(Point, 4326),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."cities" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."cities_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name_en" text NOT NULL,
	"name_bn" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "app"."subjects" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."subjects_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subjects_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "app"."emergency_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"relation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."family_profiles" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"guardian_name" text NOT NULL,
	"student_name" text NOT NULL,
	"class_level" "app"."class_level" NOT NULL,
	"curriculum" "app"."curriculum" NOT NULL,
	"institution" text
);
--> statement-breakpoint
CREATE TABLE "app"."profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"role" "app"."user_role" NOT NULL,
	"full_name" text NOT NULL,
	"display_name" text NOT NULL,
	"phone" text NOT NULL,
	"phone_verified_at" timestamp with time zone,
	"gender" text,
	"locale" "app"."locale" DEFAULT 'bn' NOT NULL,
	"area_id" integer,
	"avatar_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "profiles_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE "app"."tutor_areas" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."tutor_areas_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tutor_id" uuid NOT NULL,
	"area_id" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	CONSTRAINT "tutor_areas_tutor_area_key" UNIQUE("tutor_id","area_id")
);
--> statement-breakpoint
CREATE TABLE "app"."tutor_profiles" (
	"profile_id" uuid PRIMARY KEY NOT NULL,
	"headline" text,
	"bio" text,
	"institution" text NOT NULL,
	"department" text,
	"education_level" text,
	"experience_years" numeric(4, 1),
	"rate_min" integer,
	"rate_max" integer,
	"max_students" integer DEFAULT 5 NOT NULL,
	"accepting" boolean DEFAULT true NOT NULL,
	"teaching_mode" "app"."teaching_mode" DEFAULT 'home' NOT NULL,
	"verification_status" "app"."verification_status" DEFAULT 'unverified' NOT NULL,
	"reliability_score" numeric(5, 2) DEFAULT '0' NOT NULL,
	"location" geography(Point, 4326),
	"search_tsv" "tsvector",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tutor_profiles_rate_check" CHECK ("app"."tutor_profiles"."rate_min" is null or "app"."tutor_profiles"."rate_max" is null or "app"."tutor_profiles"."rate_min" <= "app"."tutor_profiles"."rate_max"),
	CONSTRAINT "tutor_profiles_reliability_check" CHECK ("app"."tutor_profiles"."reliability_score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "app"."tutor_subjects" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "app"."tutor_subjects_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"tutor_id" uuid NOT NULL,
	"subject_id" integer NOT NULL,
	"class_levels" "app"."class_level"[] NOT NULL,
	CONSTRAINT "tutor_subjects_tutor_subject_key" UNIQUE("tutor_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "app"."university_verifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"domain" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."verification_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "app"."document_kind" NOT NULL,
	"storage_path" text NOT NULL,
	"status" "app"."verification_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid,
	"family_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"initiated_by" "app"."initiated_by" NOT NULL,
	"message" text,
	"status" "app"."application_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "applications_request_tutor_key" UNIQUE("request_id","tutor_id")
);
--> statement-breakpoint
CREATE TABLE "app"."conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"contact_unlocked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
CREATE TABLE "app"."messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."request_subjects" (
	"request_id" uuid NOT NULL,
	"subject_id" integer NOT NULL,
	CONSTRAINT "request_subjects_request_subject_key" UNIQUE("request_id","subject_id")
);
--> statement-breakpoint
CREATE TABLE "app"."tuition_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"family_id" uuid NOT NULL,
	"title" text NOT NULL,
	"class_level" "app"."class_level" NOT NULL,
	"curriculum" "app"."curriculum" NOT NULL,
	"area_id" integer NOT NULL,
	"location" geography(Point, 4326),
	"days_per_week" integer NOT NULL,
	"minutes_per_class" integer NOT NULL,
	"budget_min" integer,
	"budget_max" integer,
	"tutor_gender_pref" "app"."gender_pref" DEFAULT 'any' NOT NULL,
	"mode" "app"."teaching_mode" DEFAULT 'home' NOT NULL,
	"status" "app"."request_status" DEFAULT 'open' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tuition_requests_budget_check" CHECK ("app"."tuition_requests"."budget_min" is null or "app"."tuition_requests"."budget_max" is null or "app"."tuition_requests"."budget_min" <= "app"."tuition_requests"."budget_max"),
	CONSTRAINT "tuition_requests_days_check" CHECK ("app"."tuition_requests"."days_per_week" between 1 and 7)
);
--> statement-breakpoint
CREATE TABLE "app"."contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"monthly_fee" integer NOT NULL,
	"days_per_week" integer NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"status" "app"."contract_status" DEFAULT 'proposed' NOT NULL,
	"ended_reason" text,
	"ended_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contracts_application_id_unique" UNIQUE("application_id"),
	CONSTRAINT "contracts_monthly_fee_check" CHECK ("app"."contracts"."monthly_fee" > 0),
	CONSTRAINT "contracts_days_check" CHECK ("app"."contracts"."days_per_week" between 1 and 7)
);
--> statement-breakpoint
CREATE TABLE "app"."fee_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"period_month" timestamp with time zone NOT NULL,
	"classes_held" integer DEFAULT 0 NOT NULL,
	"amount_due" integer NOT NULL,
	"tutor_marked_paid_at" timestamp with time zone,
	"family_confirmed_at" timestamp with time zone,
	CONSTRAINT "fee_ledger_contract_period_key" UNIQUE("contract_id","period_month"),
	CONSTRAINT "fee_ledger_classes_check" CHECK ("app"."fee_ledger"."classes_held" >= 0),
	CONSTRAINT "fee_ledger_amount_check" CHECK ("app"."fee_ledger"."amount_due" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"reviewee_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reviews_contract_reviewer_key" UNIQUE("contract_id","reviewer_id"),
	CONSTRAINT "reviews_rating_check" CHECK ("app"."reviews"."rating" between 1 and 5),
	CONSTRAINT "reviews_not_self_check" CHECK ("app"."reviews"."reviewer_id" <> "app"."reviews"."reviewee_id")
);
--> statement-breakpoint
CREATE TABLE "app"."sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"application_id" uuid NOT NULL,
	"contract_id" uuid,
	"kind" "app"."session_kind" NOT NULL,
	"scheduled_start" timestamp with time zone NOT NULL,
	"scheduled_end" timestamp with time zone NOT NULL,
	"status" "app"."session_status" DEFAULT 'scheduled' NOT NULL,
	"check_in_code_hash" text,
	"check_out_code_hash" text,
	"checked_in_at" timestamp with time zone,
	"checked_out_at" timestamp with time zone,
	"check_in_location" geography(Point, 4326),
	CONSTRAINT "sessions_time_check" CHECK ("app"."sessions"."scheduled_end" > "app"."sessions"."scheduled_start")
);
--> statement-breakpoint
CREATE TABLE "app"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "app"."notification_kind" NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh_key" text NOT NULL,
	"auth_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "app"."reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reporter_id" uuid NOT NULL,
	"reported_id" uuid NOT NULL,
	"context_type" text NOT NULL,
	"context_id" uuid NOT NULL,
	"reason" "app"."report_reason" NOT NULL,
	"details" text,
	"status" "app"."report_status" DEFAULT 'open' NOT NULL,
	"handled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_not_self_check" CHECK ("app"."reports"."reporter_id" <> "app"."reports"."reported_id")
);
--> statement-breakpoint
CREATE TABLE "app"."safety_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid,
	"status" "app"."alert_status" DEFAULT 'active' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid
);
--> statement-breakpoint
CREATE TABLE "app"."safety_pings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"alert_id" uuid NOT NULL,
	"location" geography(Point, 4326) NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."share_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "app"."area_links" ADD CONSTRAINT "area_links_from_area_id_areas_id_fk" FOREIGN KEY ("from_area_id") REFERENCES "app"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."area_links" ADD CONSTRAINT "area_links_to_area_id_areas_id_fk" FOREIGN KEY ("to_area_id") REFERENCES "app"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."areas" ADD CONSTRAINT "areas_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "app"."cities"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."emergency_contacts" ADD CONSTRAINT "emergency_contacts_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."family_profiles" ADD CONSTRAINT "family_profiles_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."profiles" ADD CONSTRAINT "profiles_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "app"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tutor_areas" ADD CONSTRAINT "tutor_areas_tutor_id_tutor_profiles_profile_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "app"."tutor_profiles"("profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tutor_areas" ADD CONSTRAINT "tutor_areas_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "app"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tutor_profiles" ADD CONSTRAINT "tutor_profiles_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tutor_subjects" ADD CONSTRAINT "tutor_subjects_tutor_id_tutor_profiles_profile_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "app"."tutor_profiles"("profile_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tutor_subjects" ADD CONSTRAINT "tutor_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "app"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."university_verifications" ADD CONSTRAINT "university_verifications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."verification_documents" ADD CONSTRAINT "verification_documents_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."verification_documents" ADD CONSTRAINT "verification_documents_reviewed_by_profiles_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."applications" ADD CONSTRAINT "applications_request_id_tuition_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "app"."tuition_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."applications" ADD CONSTRAINT "applications_family_id_profiles_id_fk" FOREIGN KEY ("family_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."applications" ADD CONSTRAINT "applications_tutor_id_profiles_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD CONSTRAINT "conversations_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "app"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD CONSTRAINT "conversations_family_id_profiles_id_fk" FOREIGN KEY ("family_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."conversations" ADD CONSTRAINT "conversations_tutor_id_profiles_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_sender_id_profiles_id_fk" FOREIGN KEY ("sender_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request_subjects" ADD CONSTRAINT "request_subjects_request_id_tuition_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "app"."tuition_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request_subjects" ADD CONSTRAINT "request_subjects_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "app"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tuition_requests" ADD CONSTRAINT "tuition_requests_family_id_profiles_id_fk" FOREIGN KEY ("family_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tuition_requests" ADD CONSTRAINT "tuition_requests_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "app"."areas"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contracts" ADD CONSTRAINT "contracts_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "app"."applications"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contracts" ADD CONSTRAINT "contracts_family_id_profiles_id_fk" FOREIGN KEY ("family_id") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contracts" ADD CONSTRAINT "contracts_tutor_id_profiles_id_fk" FOREIGN KEY ("tutor_id") REFERENCES "app"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contracts" ADD CONSTRAINT "contracts_ended_by_profiles_id_fk" FOREIGN KEY ("ended_by") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fee_ledger" ADD CONSTRAINT "fee_ledger_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "app"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "app"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_reviewer_id_profiles_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reviews" ADD CONSTRAINT "reviews_reviewee_id_profiles_id_fk" FOREIGN KEY ("reviewee_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."sessions" ADD CONSTRAINT "sessions_application_id_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "app"."applications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."sessions" ADD CONSTRAINT "sessions_contract_id_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "app"."contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."audit_log" ADD CONSTRAINT "audit_log_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."notifications" ADD CONSTRAINT "notifications_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reports" ADD CONSTRAINT "reports_reporter_id_profiles_id_fk" FOREIGN KEY ("reporter_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reports" ADD CONSTRAINT "reports_reported_id_profiles_id_fk" FOREIGN KEY ("reported_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."reports" ADD CONSTRAINT "reports_handled_by_profiles_id_fk" FOREIGN KEY ("handled_by") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."safety_alerts" ADD CONSTRAINT "safety_alerts_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."safety_alerts" ADD CONSTRAINT "safety_alerts_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "app"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."safety_alerts" ADD CONSTRAINT "safety_alerts_resolved_by_profiles_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."safety_pings" ADD CONSTRAINT "safety_pings_alert_id_safety_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "app"."safety_alerts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_links" ADD CONSTRAINT "share_links_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "app"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "area_links_from_to_key" ON "app"."area_links" USING btree ("from_area_id","to_area_id");--> statement-breakpoint
CREATE UNIQUE INDEX "areas_city_slug_key" ON "app"."areas" USING btree ("city_id","slug");