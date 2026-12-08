-- Расписание группы 269 на 08.12.2026
-- Источник: https://nkt-nsk.ru/files/08.12.pdf
-- В PDF для группы 269 (а.304) указаны 3 занятия; время начала/окончания в документе не указано.

insert into public.lessons
  (group_id, lesson_date, lesson_number, subject, teacher, room, source_pdf_url)
select
  g.id, date '2026-12-08', v.lesson_number, v.subject, null, v.room,
  'https://nkt-nsk.ru/files/08.12.pdf'
from public.groups g
cross join (values
  (1, 'Химия', null::text),
  (2, 'Биология', null::text),
  (3, 'Информатика', 'а.204')
) as v(lesson_number, subject, room)
where g.name = '269'
on conflict (group_id, lesson_date, lesson_number)
do update set
  subject = excluded.subject,
  teacher = excluded.teacher,
  room = excluded.room,
  source_pdf_url = excluded.source_pdf_url,
  imported_at = now();
