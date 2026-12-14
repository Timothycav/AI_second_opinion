CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"case_set_id" uuid NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_by_user_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_set_cases" (
	"case_set_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "case_set_cases_case_set_id_case_id_pk" PRIMARY KEY("case_set_id","case_id")
);
--> statement-breakpoint
CREATE TABLE "case_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"faculty_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"none_fraction_bp" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_sets_none_fraction_bp_range" CHECK ("case_sets"."none_fraction_bp" BETWEEN 0 AND 10000)
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"faculty_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"term" text,
	"join_code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"student_user_id" uuid NOT NULL,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_case_set_id_case_sets_id_fk" FOREIGN KEY ("case_set_id") REFERENCES "public"."case_sets"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_set_cases" ADD CONSTRAINT "case_set_cases_case_set_id_case_sets_id_fk" FOREIGN KEY ("case_set_id") REFERENCES "public"."case_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_set_cases" ADD CONSTRAINT "case_set_cases_case_id_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_sets" ADD CONSTRAINT "case_sets_faculty_user_id_users_id_fk" FOREIGN KEY ("faculty_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_faculty_user_id_users_id_fk" FOREIGN KEY ("faculty_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_user_id_users_id_fk" FOREIGN KEY ("student_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assignments_course_set_idx" ON "assignments" USING btree ("course_id","case_set_id");--> statement-breakpoint
CREATE INDEX "assignments_course_idx" ON "assignments" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "case_set_cases_set_order_idx" ON "case_set_cases" USING btree ("case_set_id","order_index");--> statement-breakpoint
CREATE INDEX "case_sets_faculty_user_id_idx" ON "case_sets" USING btree ("faculty_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "courses_join_code_idx" ON "courses" USING btree ("join_code");--> statement-breakpoint
CREATE INDEX "courses_faculty_user_id_idx" ON "courses" USING btree ("faculty_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "enrollments_course_student_idx" ON "enrollments" USING btree ("course_id","student_user_id");--> statement-breakpoint
CREATE INDEX "enrollments_student_idx" ON "enrollments" USING btree ("student_user_id");