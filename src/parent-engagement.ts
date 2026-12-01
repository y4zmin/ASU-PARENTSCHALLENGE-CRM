/*
Parent Engagement report: how close families are to their 12 hours, and when they came.
*/
import type { FamilyReportRow, VisitRow } from './report-data'
import {
  escapeHtml, percentOf, formatHours, options, pickedValue, printHeading, ringChart,
  downloadCsv, toolbarActions, exportChoice, setActionsEnabled, closeExportMenu, printReport,
} from './report-helpers'

// one family's hours for the picked program year
interface FamilyHours {
  familyName: string
  county: string
  sessions: number
  minutes: number
}

// one step of progress toward 12 hours, like 'Halfway there'
interface ProgressLevel {
  name: string
  className: string
  families: number
}

// one month's totals
interface MonthSummary {
  monthKey: string
  sessionIds: string[]
  familyIds: number[]
  minutes: number
  instructionalMinutes: number
}

// required hours of learning, and the same in minutes
const requiredHours = 12
const requiredMinutes = requiredHours * 60

// passed in by reports.ts
let familyRows: FamilyReportRow[] = []
let visitRows: VisitRow[] = []

// what's on screen right now, used by the exports
let shownFamilies: FamilyHours[] = []
let shownMonths: MonthSummary[] = []

// which progress step a family is on; Deborah's 12 hours are 6 in fall and 6 in spring, so 6 is halfway
function levelIndex(minutes: number): number {
  if (minutes >= requiredMinutes) {
    return 0
  }
  if (minutes >= requiredMinutes / 2) {
    return 1
  }
  if (minutes > 0) {
    return 2
  }
  return 3
}

// the four progress steps, best first
function emptyLevels(): ProgressLevel[] {
  return [
    { name: 'Finished ' + requiredHours + ' hours', className: 'level-1', families: 0 },
    { name: 'Halfway there', className: 'level-2', families: 0 },
    { name: 'Started', className: 'level-3', families: 0 },
    { name: 'Not started', className: 'level-4', families: 0 },
  ]
}

// fewest hours first, so families who need help are at the top of the export
function fewestHoursFirst(a: FamilyHours, b: FamilyHours): number {
  if (a.minutes !== b.minutes) {
    return a.minutes - b.minutes
  }
  return a.familyName.localeCompare(b.familyName)
}

// adds up hours and sessions for every family enrolled in the year, starting everyone at 0
function getFamilyHours(year: string): FamilyHours[] {
  const list: FamilyHours[] = []

  for (const family of familyRows) {
    if (family.programYear !== year) {
      continue
    }

    let sessions = 0
    let minutes = 0
    for (const visit of visitRows) {
      if (visit.programYear === year && visit.familyId === family.familyId) {
        sessions += 1
        minutes += visit.minutes
      }
    }

    list.push({ familyName: family.familyName, county: family.county, sessions: sessions, minutes: minutes })
  }

  list.sort(fewestHoursFirst)
  return list
}

// counts how many families are on each progress step
function getLevels(families: FamilyHours[]): ProgressLevel[] {
  const levels = emptyLevels()

  for (const family of families) {
    levels[levelIndex(family.minutes)].families += 1
  }

  return levels
}

// gets the month part of a date, like 2026-10-06 -> 2026-10
function getMonthKey(date: string): string {
  return date.slice(0, 7)
}

// the month after this one, like 2026-12 -> 2027-01
function nextMonth(monthKey: string): string {
  const parts = monthKey.split('-')
  let year = Number(parts[0])
  let month = Number(parts[1]) + 1

  if (month === 13) {
    month = 1
    year += 1
  }

  return year + '-' + String(month).padStart(2, '0')
}

// formats a month like 2026-10 into 'Oct' or 'October 2026'
function formatMonth(monthKey: string, style: string): string {
  const parts = monthKey.split('-')
  const dateObject = new Date(Number(parts[0]), Number(parts[1]) - 1, 1)

  if (style === 'short') {
    return dateObject.toLocaleDateString('en-US', { month: 'short' })
  }
  return dateObject.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

// adds up each month from the first session to the last, including months with nothing, so gaps show
function getMonths(year: string): MonthSummary[] {
  const yearVisits: VisitRow[] = []
  for (const visit of visitRows) {
    if (visit.programYear === year) {
      yearVisits.push(visit)
    }
  }

  if (yearVisits.length === 0) {
    return []
  }

  // first and last month that had a session
  let firstMonth = getMonthKey(yearVisits[0].sessionDate)
  let lastMonth = firstMonth
  for (const visit of yearVisits) {
    const monthKey = getMonthKey(visit.sessionDate)
    if (monthKey < firstMonth) {
      firstMonth = monthKey
    }
    if (monthKey > lastMonth) {
      lastMonth = monthKey
    }
  }

  // one empty month for each month in between
  const months: MonthSummary[] = []
  let monthKey = firstMonth
  while (monthKey <= lastMonth) {
    months.push({ monthKey: monthKey, sessionIds: [], familyIds: [], minutes: 0, instructionalMinutes: 0 })
    monthKey = nextMonth(monthKey)
  }

  // add each visit to its month
  for (const visit of yearVisits) {
    for (const month of months) {
      if (month.monthKey !== getMonthKey(visit.sessionDate)) {
        continue
      }

      if (!month.sessionIds.includes(visit.sessionId)) {
        month.sessionIds.push(visit.sessionId)
      }
      if (!month.familyIds.includes(visit.familyId)) {
        month.familyIds.push(visit.familyId)
      }
      month.minutes += visit.minutes
      month.instructionalMinutes += visit.minutes * visit.people
    }
  }

  return months
}

// the big number and one plain sentence at the top
function headline(year: string, families: FamilyHours[], finished: number, instructionalMinutes: number): string {
  let totalMinutes = 0
  for (const family of families) {
    totalMinutes += family.minutes
  }

  let averageMinutes = 0
  if (families.length > 0) {
    averageMinutes = totalMinutes / families.length
  }

  let noun = 'families'
  if (families.length === 1) {
    noun = 'family'
  }

  return `
    <section class="report-headline">
      <p class="headline-number">${finished}</p>
      <div>
        <p class="headline-title">of ${families.length} ${noun} finished ${requiredHours} hours in ${escapeHtml(year)}</p>
        <p class="headline-sentence">
          ${formatHours(averageMinutes)} hours per family on average · ${formatHours(instructionalMinutes)} instructional hours
        </p>
      </div>
    </section>
  `
}

// one bar for each progress step; a full bar would mean every family is on that step
function progressChart(levels: ProgressLevel[], totalFamilies: number): string {
  let rows = ''
  for (const level of levels) {
    let bar = ''
    if (level.families > 0) {
      bar = '<span class="bar-part ' + level.className + '" style="width: ' + percentOf(level.families, totalFamilies) + '%;"></span>'
    }

    rows += `
      <li class="bar-row">
        <span class="bar-label">${level.name}</span>
        <span class="bar-track">${bar}</span>
        <span class="bar-value"><strong>${level.families}</strong> · ${percentOf(level.families, totalFamilies)}% of families</span>
      </li>
    `
  }

  return `
    <section class="chart-panel">
      <div class="panel-heading">
        <h3>Progress toward ${requiredHours} hours</h3>
      </div>
      <ul class="bar-chart">${rows}</ul>
    </section>
  `
}

// one column for each month, as tall as the hours families attended that month
function monthChart(months: MonthSummary[]): string {
  let largest = 1
  for (const month of months) {
    if (month.minutes > largest) {
      largest = month.minutes
    }
  }

  let columns = ''
  for (const month of months) {
    const height = (month.minutes / largest) * 100

    columns += `
      <li class="column" title="${formatMonth(month.monthKey, 'long')}: ${formatHours(month.minutes)} hours">
        <span class="column-value">${formatHours(month.minutes)}</span>
        <span class="column-track">
          <span class="column-bar" style="height: ${height}%;"></span>
        </span>
        <span class="column-label">${formatMonth(month.monthKey, 'short')}</span>
      </li>
    `
  }

  return `
    <section class="chart-panel">
      <div class="panel-heading">
        <h3>Hours attended by month</h3>
      </div>
      <ul class="column-chart">${columns}</ul>
    </section>
  `
}

// one row of the month table
function monthRow(name: string, sessions: number, families: number, minutes: number, instructionalMinutes: number, rowClass: string): string {
  return `
    <tr class="${rowClass}">
      <td>${name}</td>
      <td>${sessions}</td>
      <td>${families}</td>
      <td>${formatHours(minutes)}</td>
      <td>${formatHours(instructionalMinutes)}</td>
    </tr>
  `
}

// counts every different session and family across all months, for the Total row
function countUnique(months: MonthSummary[], field: string): number {
  const seen: string[] = []

  for (const month of months) {
    let values: (string | number)[] = month.sessionIds
    if (field === 'families') {
      values = month.familyIds
    }

    for (const value of values) {
      if (!seen.includes(String(value))) {
        seen.push(String(value))
      }
    }
  }

  return seen.length
}

// the months in a table, with a Total row at the bottom
function monthTable(months: MonthSummary[]): string {
  let rows = ''
  let minutes = 0
  let instructionalMinutes = 0

  for (const month of months) {
    rows += monthRow(formatMonth(month.monthKey, 'long'), month.sessionIds.length, month.familyIds.length,
      month.minutes, month.instructionalMinutes, '')
    minutes += month.minutes
    instructionalMinutes += month.instructionalMinutes
  }

  return `
    <section class="numbers-section">
      <h3>Summary</h3>
      <div class="table-wrapper">
        <table class="attendance-table report-table">
          <thead>
            <tr>
              <th>Month</th>
              <th>Sessions</th>
              <th>Families</th>
              <th>Hours</th>
              <th>Instructional Hours</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
          <tfoot>
            ${monthRow('Total', countUnique(months, 'sessions'), countUnique(months, 'families'), minutes, instructionalMinutes, 'report-total')}
          </tfoot>
        </table>
      </div>
    </section>
  `
}

// downloads the month table
function exportMonths(): void {
  closeExportMenu()
  if (shownMonths.length === 0) {
    return
  }

  const year = pickedValue('#report-year')
  const rows: (string | number)[][] = [
    ['Program Year', 'Month', 'Sessions', 'Families', 'Hours', 'Instructional Hours'],
  ]

  for (const month of shownMonths) {
    rows.push([
      year,
      formatMonth(month.monthKey, 'long'),
      month.sessionIds.length,
      month.familyIds.length,
      Number(formatHours(month.minutes)),
      Number(formatHours(month.instructionalMinutes)),
    ])
  }

  downloadCsv('parent-engagement-by-month-' + year + '.csv', rows)
}

// downloads every family's hours, fewest first
function exportFamilyHours(): void {
  closeExportMenu()
  if (shownFamilies.length === 0) {
    return
  }

  const year = pickedValue('#report-year')
  const levels = emptyLevels()
  const rows: (string | number)[][] = [
    ['Program Year', 'Family', 'County', 'Sessions', 'Hours', 'Hours Left', 'Progress'],
  ]

  for (const family of shownFamilies) {
    let minutesLeft = requiredMinutes - family.minutes
    if (minutesLeft < 0) {
      minutesLeft = 0
    }

    rows.push([
      year,
      family.familyName,
      family.county,
      family.sessions,
      Number(formatHours(family.minutes)),
      Number(formatHours(minutesLeft)),
      levels[levelIndex(family.minutes)].name,
    ])
  }

  downloadCsv('parent-engagement-families-' + year + '.csv', rows)
}

// shows the report for the picked program year
function updateReport(): void {
  const year = pickedValue('#report-year')
  const reportContent = document.querySelector<HTMLElement>('#report-content')!

  shownFamilies = getFamilyHours(year)
  shownMonths = getMonths(year)
  const levels = getLevels(shownFamilies)

  setActionsEnabled(shownFamilies.length > 0)

  if (shownFamilies.length === 0) {
    reportContent.innerHTML = '<p class="empty-state">No families are enrolled in this program year.</p>'
    return
  }

  let instructionalMinutes = 0
  for (const month of shownMonths) {
    instructionalMinutes += month.instructionalMinutes
  }

  let monthParts = '<p class="empty-state">No sessions attended yet this program year.</p>'
  if (shownMonths.length > 0) {
    monthParts = monthChart(shownMonths) + monthTable(shownMonths)
  }

  reportContent.innerHTML = `
    ${printHeading('Parent Engagement')}
    ${headline(year, shownFamilies, levels[0].families, instructionalMinutes)}
    <div class="chart-grid">
      ${progressChart(levels, shownFamilies.length)}
      ${ringChart('Finished ' + requiredHours + ' hours', levels[0].families, shownFamilies.length, 'Finished', 'Not yet', 'finished')}
    </div>
    ${monthParts}
  `
}

// fills in the toolbar and the report; called by reports.ts when this tab is picked
export function showParentEngagement(families: FamilyReportRow[], visits: VisitRow[], programYears: string[], year: string): void {
  familyRows = families
  visitRows = visits

  document.querySelector<HTMLElement>('#report-toolbar')!.innerHTML = `
    <div class="toolbar-fields">
      <label class="toolbar-field">
        <span>Program year</span>
        <select id="report-year">${options(programYears)}</select>
      </label>
    </div>

    ${toolbarActions(
      exportChoice('export-months', 'By month', 'Sessions, families, and hours for each month') +
      exportChoice('export-families', 'Family hours', 'Hours for every family, fewest first')
    )}
  `

  // keep the same program year when switching between reports
  document.querySelector<HTMLSelectElement>('#report-year')!.value = year

  updateReport()

  document.querySelector<HTMLSelectElement>('#report-year')!.addEventListener('change', updateReport)
  document.querySelector<HTMLButtonElement>('#report-print')!.addEventListener('click', printReport)
  document.querySelector<HTMLButtonElement>('#export-months')!.addEventListener('click', exportMonths)
  document.querySelector<HTMLButtonElement>('#export-families')!.addEventListener('click', exportFamilyHours)
}