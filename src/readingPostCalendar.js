import { getBeijingCalendarContext, h, safeColor } from './utils.js';
import { CALENDAR_DAY_NAMES } from './readingPostUtils.js';

export function renderReadingActivityCalendar(days, monthDate) {
  const calendar = getBeijingCalendarContext(monthDate);
  const { todayKey, monthPrefix: currentMonth } = getBeijingCalendarContext();
  if (!calendar) return '';
  const {
    year,
    month,
    monthPrefix,
    daysInMonth,
    startDayOfWeek,
    prevMonthDays
  } = calendar;
  const activity = new Map(days.map(item => [item.day, item]));
  const monthTotal = Array.from(activity.entries())
    .filter(([dateKey]) => dateKey.startsWith(monthPrefix))
    .reduce((sum, [, item]) => sum + item.count, 0);
  const todayCount = activity.get(todayKey)?.count || 0;

  let cells = CALENDAR_DAY_NAMES.map(d => `<div class="day-name">${d}</div>`).join('');
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    cells += `<div class="day other-month"><span>${prevMonthDays - i}</span></div>`;
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dayActivity = activity.get(dateKey);
    let cls = 'day';
    if (dayActivity) {
      cls += ' checked';
    } else if (dateKey === todayKey) {
      cls += ' today';
    } else if (dateKey > todayKey) {
      cls += ' future';
    }
    const moodColor = safeColor(dayActivity?.mood_color, '#c17d4b');
    const style = dayActivity ? `style="--mood-dot:${moodColor}"` : '';
    const title = dayActivity ? `title="${dateKey} · ${dayActivity.count} 条动态"` : '';
    cells += `<div class="${cls}" ${style} ${title}><span>${d}</span></div>`;
  }

  const totalCells = startDayOfWeek + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let d = 1; d <= remaining; d++) {
    cells += `<div class="day other-month"><span>${d}</span></div>`;
  }

  return `
    <section class="card reading-circle-calendar-card">
      <div class="card-body">
        <div class="member-panel-head">
          <div>
            <h3>我的书友圈日历</h3>
            <input class="circle-month" aria-label="查看月份" type="month" value="${monthPrefix}" max="${currentMonth}">
          </div>
        </div>
        <div class="reading-circle-calendar-stats">
          <div>
            <span>${currentMonth === monthPrefix ? '今日' : '活跃天数'}</span>
            <strong>${currentMonth === monthPrefix ? h(todayCount) + ' 条' : activity.size + ' 天'}</strong>
          </div>
          <div>
            <span>${month}月</span>
            <strong>${h(monthTotal)} 条</strong>
          </div>
        </div>
        <div class="calendar reading-circle-calendar">
          <div class="calendar-header">
            <h4>${year}年${month}月</h4>
          </div>
          <div class="calendar-grid">${cells}</div>
        </div>
      </div>
    </section>
  `;
}
