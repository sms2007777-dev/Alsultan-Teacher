-- Run against the migrated database: every assertion must return true.
SELECT
  NOT public.eval_assignment_role_match('وكيل الشؤون التعليمية', 'وكيل شؤون الطلاب') AS students_not_academic,
  NOT public.eval_assignment_role_match('وكيل الشؤون التعليمية', 'وكيل') AS generic_deputy_not_academic,
  public.eval_assignment_role_match('وكيل شؤون الطلاب', 'وكيل شؤون الطلاب') AS students_exact,
  public.eval_assignment_role_match('وكيل الشؤون التعليمية', 'وكيل شؤون المعلمين') AS teacher_affairs_academic,
  NOT public.eval_assignment_role_match('وكيل الشؤون المدرسية', 'وكيل شؤون الطلاب') AS students_not_school;