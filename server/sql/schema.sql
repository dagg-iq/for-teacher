-- مخطط نَهج لقاعدة Oracle (19c فأحدث، ومنها Autonomous Database).
-- مولَّد من server/src/schema.mjs — لا تعدّله يدوياً: عدّل المصدر ثم «npm run ddl».
-- كل صف يتبع مدرساً (owner_id = هوية الحساب من رمز الدخول)، و synced_at يضبطه الخادم للسحب التزايدي.

CREATE TABLE "classes" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "name" NVARCHAR2(500),
  "stage" NVARCHAR2(500),
  "subject" NVARCHAR2(500),
  "more_subjects" CLOB CHECK ("more_subjects" IS JSON),
  "hue" NUMBER(10),
  "sort" NUMBER(10),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "classes_owner_synced" ON "classes" ("owner_id", "synced_at");

CREATE TABLE "sections" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "class_id" VARCHAR2(36),
  "name" NVARCHAR2(500),
  "room" NVARCHAR2(500),
  "subjects" CLOB CHECK ("subjects" IS JSON),
  "sort" NUMBER(10),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "sections_owner_synced" ON "sections" ("owner_id", "synced_at");

CREATE TABLE "students" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "section_id" VARCHAR2(36),
  "name" NVARCHAR2(500),
  "number" NUMBER(10),
  "parent_phone" NVARCHAR2(500),
  "notes" NCLOB,
  "gender" NVARCHAR2(500),
  "sort" NUMBER(10),
  "history" CLOB CHECK ("history" IS JSON),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "students_owner_synced" ON "students" ("owner_id", "synced_at");

CREATE TABLE "gradebooks" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "section_id" VARCHAR2(36),
  "subject" NVARCHAR2(500),
  "title" NVARCHAR2(500),
  "template" NVARCHAR2(500),
  "columns" CLOB CHECK ("columns" IS JSON),
  "result" CLOB CHECK ("result" IS JSON),
  "year" NVARCHAR2(500),
  "note" NCLOB,
  "archived" NUMBER(1) DEFAULT 0 NOT NULL,
  "pinned" NUMBER(1) DEFAULT 0 NOT NULL,
  "group_id" VARCHAR2(36),
  "role" NVARCHAR2(500),
  "ord" NUMBER(10),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "gradebooks_owner_synced" ON "gradebooks" ("owner_id", "synced_at");

CREATE TABLE "grades" (
  "id" VARCHAR2(200) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "gradebook_id" VARCHAR2(36),
  "student_id" VARCHAR2(36),
  "column_id" VARCHAR2(120),
  "value" BINARY_DOUBLE,
  "mark" NVARCHAR2(500),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "grades_owner_synced" ON "grades" ("owner_id", "synced_at");

CREATE TABLE "attendance" (
  "id" VARCHAR2(200) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "section_id" VARCHAR2(36),
  "student_id" VARCHAR2(36),
  "date" VARCHAR2(10),
  "status" NVARCHAR2(500),
  "note" NCLOB,
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "attendance_owner_synced" ON "attendance" ("owner_id", "synced_at");

CREATE TABLE "slots" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "day" NUMBER(10),
  "period" NUMBER(10),
  "section_id" VARCHAR2(36),
  "subject" NVARCHAR2(500),
  "label" NVARCHAR2(500),
  "room" NVARCHAR2(500),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "slots_owner_synced" ON "slots" ("owner_id", "synced_at");

CREATE TABLE "tasks" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "title" NVARCHAR2(500),
  "note" NCLOB,
  "kind" NVARCHAR2(500),
  "due" TIMESTAMP(6) WITH TIME ZONE,
  "remind" NUMBER(10),
  "done" NUMBER(1) DEFAULT 0 NOT NULL,
  "section_id" VARCHAR2(36),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "tasks_owner_synced" ON "tasks" ("owner_id", "synced_at");

CREATE TABLE "lesson_plans" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "date" VARCHAR2(10),
  "class_id" VARCHAR2(36),
  "subject" NVARCHAR2(500),
  "section_ids" CLOB CHECK ("section_ids" IS JSON),
  "title" NVARCHAR2(500),
  "objectives" NCLOB,
  "materials" NCLOB,
  "method" NCLOB,
  "steps" NCLOB,
  "evaluation" NCLOB,
  "homework" NCLOB,
  "done" NUMBER(1) DEFAULT 0 NOT NULL,
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "lesson_plans_owner_synced" ON "lesson_plans" ("owner_id", "synced_at");

CREATE TABLE "student_notes" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "student_id" VARCHAR2(36),
  "kind" NVARCHAR2(500),
  "text" NCLOB,
  "date" VARCHAR2(10),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "student_notes_owner_synced" ON "student_notes" ("owner_id", "synced_at");

CREATE TABLE "exams" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "title" NVARCHAR2(500),
  "grade" NVARCHAR2(500),
  "kind" NVARCHAR2(500),
  "total" BINARY_DOUBLE,
  "doc" CLOB CHECK ("doc" IS JSON),
  "status" NVARCHAR2(500),
  "section_ids" CLOB CHECK ("section_ids" IS JSON),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "exams_owner_synced" ON "exams" ("owner_id", "synced_at");

CREATE TABLE "bank_items" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "kind" NVARCHAR2(500),
  "body" CLOB CHECK ("body" IS JSON),
  "grade" NVARCHAR2(500),
  "unit" NVARCHAR2(500),
  "skill" NVARCHAR2(500),
  "difficulty" NVARCHAR2(500),
  "tags" CLOB CHECK ("tags" IS JSON),
  "used_in" CLOB CHECK ("used_in" IS JSON),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "bank_items_owner_synced" ON "bank_items" ("owner_id", "synced_at");

CREATE TABLE "activities" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "section_id" VARCHAR2(36),
  "subject" NVARCHAR2(500),
  "title" NVARCHAR2(500),
  "kind" NVARCHAR2(500),
  "max" BINARY_DOUBLE,
  "date" VARCHAR2(10),
  "due" VARCHAR2(10),
  "note" NCLOB,
  "counted" NUMBER(1) DEFAULT 0 NOT NULL,
  "batch_id" VARCHAR2(36),
  "posted" CLOB CHECK ("posted" IS JSON),
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "activities_owner_synced" ON "activities" ("owner_id", "synced_at");

CREATE TABLE "activity_marks" (
  "id" VARCHAR2(200) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "activity_id" VARCHAR2(36),
  "student_id" VARCHAR2(36),
  "value" BINARY_DOUBLE,
  "mark" NVARCHAR2(500),
  "note" NCLOB,
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "activity_marks_owner_synced" ON "activity_marks" ("owner_id", "synced_at");

CREATE TABLE "points" (
  "id" VARCHAR2(36) PRIMARY KEY,
  "owner_id" VARCHAR2(64) NOT NULL,
  "student_id" VARCHAR2(36),
  "section_id" VARCHAR2(36),
  "subject" NVARCHAR2(500),
  "date" VARCHAR2(10),
  "value" BINARY_DOUBLE,
  "reason" NVARCHAR2(500),
  "note" NCLOB,
  "created_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "deleted" NUMBER(1) DEFAULT 0 NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX "points_owner_synced" ON "points" ("owner_id", "synced_at");

CREATE TABLE "teacher_settings" (
  "owner_id" VARCHAR2(64) PRIMARY KEY,
  "profile" CLOB CHECK ("profile" IS JSON),
  "timetable" CLOB CHECK ("timetable" IS JSON),
  "prefs" CLOB CHECK ("prefs" IS JSON),
  "updated_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  "synced_at" TIMESTAMP(6) WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
