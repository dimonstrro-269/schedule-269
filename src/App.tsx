import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, RefreshCw, GraduationCap, BookOpen, AlertCircle, ArrowUpRight, ShieldCheck, CalendarCheck2 } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type Group = { id: number; name: string }
type Lesson = {
  id: number
  lesson_date: string
  lesson_number: number
  start_time: string | null
  end_time: string | null
  subject: string
  teacher: string | null
  room: string | null
  source_pdf_url: string | null
}

const TIME_ZONE = 'Asia/Novosibirsk'
const weekdayNames = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота']
const shortDays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const monthNames = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']

function dateKeyInNovosibirsk(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}
function dateFromKey(key: string) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day, 12))
}
function dateKey(date: Date) { return date.toISOString().slice(0, 10) }
function mondayKey(key: string) {
  const date = dateFromKey(key)
  const weekday = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - weekday)
  return dateKey(date)
}
function formatTime(value: string | null) { return value ? value.slice(0, 5) : '—' }

export default function App() {
  const todayKey = useMemo(() => dateKeyInNovosibirsk(), [])
  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [weekStart, setWeekStart] = useState(mondayKey(todayKey))
  const [group, setGroup] = useState<Group | null>(null)
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [introVisible, setIntroVisible] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => setIntroVisible(false), 5200)
    return () => window.clearTimeout(timer)
  }, [])

  const weekDays = useMemo(() => Array.from({ length: 6 }, (_, index) => {
    const date = dateFromKey(weekStart)
    date.setUTCDate(date.getUTCDate() + index)
    return date
  }), [weekStart])

  async function loadSchedule() {
    if (!supabase) { setLoading(false); return }
    setLoading(true)
    setError('')
    try {
      const { data: groups, error: groupError } = await supabase
        .from('groups').select('id,name').eq('name', '269').limit(1)
      if (groupError) throw groupError
      const currentGroup = groups?.[0] as Group | undefined
      if (!currentGroup) { setGroup(null); setLessons([]); return }
      setGroup(currentGroup)
      const untilDate = dateFromKey(weekStart)
      untilDate.setUTCDate(untilDate.getUTCDate() + 6)
      const { data, error: lessonError } = await supabase
        .from('lessons')
        .select('id,lesson_date,lesson_number,start_time,end_time,subject,teacher,room,source_pdf_url')
        .eq('group_id', currentGroup.id)
        .gte('lesson_date', weekStart)
        .lt('lesson_date', dateKey(untilDate))
        .order('lesson_date').order('lesson_number')
      if (lessonError) throw lessonError
      setLessons((data ?? []) as Lesson[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить расписание')
    } finally { setLoading(false) }
  }

  useEffect(() => { void loadSchedule() }, [weekStart])
  const dayLessons = lessons.filter((lesson) => lesson.lesson_date === selectedDate)
  const selectedDateObject = dateFromKey(selectedDate)

  function shiftWeek(direction: number) {
    const next = dateFromKey(weekStart)
    next.setUTCDate(next.getUTCDate() + direction * 7)
    const nextKey = dateKey(next)
    setWeekStart(nextKey)
    setSelectedDate(nextKey)
  }

  return (
    <main className="app-shell">
      {introVisible && <section className="intro-screen" aria-label="Заставка расписания группы 269">
        <div className="intro-grid" />
        <div className="intro-orbit orbit-one" /><div className="intro-orbit orbit-two" />
        <div className="intro-content">
          <div className="intro-emblem"><img src="https://upload.wikimedia.org/wikipedia/commons/e/ee/Great_emblem_of_the_Russian_Ministry_of_Emergency_Situations.svg" alt="Большая эмблема МЧС России" /></div>
          <div className="intro-overline"><span /> СИСТЕМА РАСПИСАНИЯ · НОВОСИБИРСК <span /></div>
          <div className="intro-title">РАСПИСАНИЕ<span>269</span></div>
          <p className="intro-subtitle">ГРУППА 269  /  УЧЕБНЫЙ ГРАФИК</p>
          <div className="intro-loader"><span /></div>
          <button className="intro-enter" onClick={() => setIntroVisible(false)}>ОТКРЫТЬ РАСПИСАНИЕ <ArrowUpRight size={16} /></button>
        </div>
        <div className="intro-footer"><span>УЧЕБНЫЙ ЦЕНТР</span><span>НОВОСИБИРСК  ·  2026</span></div>
      </section>}

      <header className="topbar">
        <a className="brand" href="/schedule-269/" aria-label="Schedule 269">
          <span className="brand-mark"><img src="https://upload.wikimedia.org/wikipedia/commons/e/ee/Great_emblem_of_the_Russian_Ministry_of_Emergency_Situations.svg" alt="" /></span>
          <span>РАСПИСАНИЕ<span className="brand-accent">269</span></span>
        </a>
        <div className="topbar-right"><span className="live-indicator"><i /> ОНЛАЙН-ДОСТУП</span><div className="group-pill"><GraduationCap size={16} /> Группа 269</div></div>
      </header>

      <section className="welcome">
        <div className="welcome-art"><img src="https://upload.wikimedia.org/wikipedia/commons/e/ee/Great_emblem_of_the_Russian_Ministry_of_Emergency_Situations.svg" alt="" /></div>
        <div className="eyebrow"><ShieldCheck size={14} /> СЛУЖЕБНЫЙ ИНФОРМАЦИОННЫЙ ПОРТАЛ</div>
        <h1>УЧЕБНОЕ<br /><span>РАСПИСАНИЕ</span></h1>
        <p>Группа 269 <span className="hero-separator">/</span> Учебный график и аудитории</p>
        <div className="welcome-tags"><span><span className="tag-dot" /> ДОСТУП К РАСПИСАНИЮ</span><span>НОВОСИБИРСК · UTC+7</span></div>
      </section>

      {!isSupabaseConfigured && <div className="notice"><AlertCircle size={18} /><div><strong>База данных ещё не подключена</strong><span>Подключаем расписание группы. Скоро здесь появятся пары.</span></div></div>}

      <section className="schedule-panel"><img className="schedule-watermark" src="https://upload.wikimedia.org/wikipedia/commons/e/ee/Great_emblem_of_the_Russian_Ministry_of_Emergency_Situations.svg" alt="" aria-hidden="true" />
        <div className="panel-heading">
          <div><div className="section-kicker"><CalendarCheck2 size={13} /> ГРАФИК ЗАНЯТИЙ</div><h2>Учебная неделя</h2></div>
          <div className="week-controls">
            <button onClick={() => shiftWeek(-1)} aria-label="Предыдущая неделя"><ChevronLeft size={19} /></button>
            <button onClick={() => shiftWeek(1)} aria-label="Следующая неделя"><ChevronRight size={19} /></button>
            <button onClick={() => void loadSchedule()} aria-label="Обновить расписание"><RefreshCw size={16} /></button>
          </div>
        </div>
        <div className="date-strip">
          {weekDays.map((date) => {
            const key = dateKey(date), active = selectedDate === key, isToday = key === todayKey
            return <button key={key} className={`date-button ${active ? 'active' : ''}`} onClick={() => setSelectedDate(key)}>
              <span className="date-weekday">{shortDays[date.getUTCDay()]}</span><span className="date-number">{date.getUTCDate()}</span>
              {isToday && <span className="today-dot" />}
            </button>
          })}
        </div>
        <div className="day-heading">
          <div><span>{weekdayNames[selectedDateObject.getUTCDay()]}</span><h3>{selectedDateObject.getUTCDate()} {monthNames[selectedDateObject.getUTCMonth()]}</h3></div>
          <div className="day-actions"><span className="lesson-count">{dayLessons.length} {dayLessons.length === 1 ? 'пара' : dayLessons.length >= 2 && dayLessons.length <= 4 ? 'пары' : 'пар'}</span>{dayLessons.find((lesson) => lesson.source_pdf_url)?.source_pdf_url && <a className="source-link" href={dayLessons.find((lesson) => lesson.source_pdf_url)?.source_pdf_url ?? undefined} target="_blank" rel="noreferrer">Исходный PDF ↗</a>}</div>
        </div>
        {loading ? <div className="empty-state"><RefreshCw className="spin" size={22} /><strong>Загружаем расписание…</strong></div>
          : error ? <div className="empty-state error-state"><AlertCircle size={24} /><strong>Не получилось загрузить данные</strong><span>{error}</span><button className="retry-button" onClick={() => void loadSchedule()}>Повторить</button></div>
          : !isSupabaseConfigured ? <div className="empty-state"><BookOpen size={28} /><strong>Скоро здесь появятся пары</strong><span>Подключаем базу расписания.</span></div>
          : dayLessons.length === 0 ? <div className="empty-state"><CalendarDays size={28} /><strong>На этот день пар пока нет</strong><span>Когда расписание загрузится в базу, оно появится здесь.</span></div>
          : <div className="lesson-list">{dayLessons.map((lesson) => <article className="lesson-card" key={lesson.id}>
              <div className="lesson-number">{String(lesson.lesson_number).padStart(2, '0')}</div>
              <div className="lesson-main"><h4>{lesson.subject}</h4><div className="lesson-meta">
                {lesson.teacher && <span><BookOpen size={14} />{lesson.teacher}</span>}
                {lesson.room && <span><MapPin size={14} />{lesson.room === 'дистант' ? 'Дистант' : lesson.room}</span>}
              </div></div>
              <div className="lesson-time"><Clock3 size={14} /><span>{formatTime(lesson.start_time)}{lesson.end_time ? `–${formatTime(lesson.end_time)}` : ''}</span></div>
            </article>)}</div>}
      </section>
      <footer className="footer"><span>© РАСПИСАНИЕ 269 · 2026</span><span>{group ? `ГРУППА ${group.name}` : 'ИНФОРМАЦИОННАЯ СИСТЕМА'}</span></footer>
    </main>
  )
}
