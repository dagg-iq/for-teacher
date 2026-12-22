-- ترقية قاعدة Oracle موجودة إلى مخطط كانون الأول ٢٠٢٦ (المواد المتعددة، وسجل نقل الطالب).
-- الجداول الجديدة (exams, bank_items, activities, activity_marks, points): انسخ أوامر CREATE الخاصة بها من schema.sql.
ALTER TABLE "classes" ADD ("more_subjects" CLOB CHECK ("more_subjects" IS JSON));
ALTER TABLE "sections" ADD ("subjects" CLOB CHECK ("subjects" IS JSON));
ALTER TABLE "students" ADD ("history" CLOB CHECK ("history" IS JSON));
ALTER TABLE "gradebooks" ADD ("subject" NVARCHAR2(500));
ALTER TABLE "slots" ADD ("subject" NVARCHAR2(500));
ALTER TABLE "lesson_plans" ADD ("subject" NVARCHAR2(500));
