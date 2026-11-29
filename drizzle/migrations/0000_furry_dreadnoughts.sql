CREATE TABLE "job_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"tutor_id" uuid NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"bridge_application_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"username" text,
	"bio" text,
	"role" text,
	"not_hiring_count" integer DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE "tuition_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"subject" text NOT NULL,
	"location" text NOT NULL,
	"hourly_rate" integer NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"application_count" integer DEFAULT 0 NOT NULL,
	"hired_tutor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"location_geo" "geography(Point, 4326)",
	"student_area" text,
	"preferred_areas" text[],
	"subjects" text[],
	"budget_min" integer,
	"budget_max" integer,
	"hours_per_class" double precision,
	"days_per_week" integer,
	"location_accuracy" double precision
);
--> statement-breakpoint
CREATE TABLE "tutors" (
	"id" uuid PRIMARY KEY NOT NULL,
	"primary_area" text,
	"basic_info" jsonb,
	"teaching_details" jsonb,
	"varsity_infos" jsonb,
	"custom_course" jsonb,
	"verification" jsonb,
	"varsity_verified" boolean DEFAULT false,
	"location" "geography(Point, 4326)"
);
--> statement-breakpoint
CREATE INDEX "idx_tutors_location_gist" ON "tutors" USING btree ("location");