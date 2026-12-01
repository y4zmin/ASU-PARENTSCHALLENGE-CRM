/*
Reports & Analytics tab for the staff dashboard.
Loads the data once, then shows whichever report is picked.
Each report has its own file: families-served.ts and parent-engagement.ts.
*/

import './attendance.css'
import './reports.css'
import type { FamilyReportRow, VisitRow } from './report-data'
import { loadFamilyRows, loadVisitRows } from './report-data'
import { handlePageClick, stopPrinting } from './report-helpers'
import { showFamiliesServed } from './families-served'
import { showParentEngagement } from './parent-engagement'

const reportsSection = document.querySelector<HTMLElement>('#reports-section')!

const sessionDashboard = document.querySelector<HTMLElement>('#events-dashboard')!

// filled in from supabase when the page loads
let familyRows: FamilyReportRow[] = []
let visitRows: VisitRow[] = []
let programYears: string[] = []

// which report is open: 'served' or 'engagement'
let activeReport = 'served'

// title and intro at the top of the tab
const titleAndIntro = `
  <div class="report-header no-print">
    <h2 class="attendance-title">Reports & Analytics</h2>
    <p class="attendance-intro">Program numbers you can share with funders, the board, and your team.</p>
  </div>
`

// gets every program year in the data; newest first
function getProgramYears(): string[] {
  const years: string[] = []

  for (const row of familyRows) {
    if (!years.includes(row.programYear)) {
      years.push(row.programYear)
    }
  }

  years.sort()
  years.reverse()
  return years
}

// the program year picked right now, so switching reports keeps the same year
function currentYear(): string {
  const select = document.querySelector<HTMLSelectElement>('#report-year')
  if (select) {
    return select.value
  }
  return programYears[0]
}

// underlines the picked report tab and shows that report
function showActiveReport(): void {
  const year = currentYear()

  const tabs = document.querySelectorAll<HTMLButtonElement>('.report-tab[data-report]')
  for (const tab of tabs) {
    const isActive = tab.dataset.report === activeReport
    tab.classList.toggle('active', isActive)
    if (isActive) {
      tab.setAttribute('aria-current', 'page')
    } else {
      tab.removeAttribute('aria-current')
    }
  }

  if (activeReport === 'engagement') {
    showParentEngagement(familyRows, visitRows, programYears, year)
  } else {
    showFamiliesServed(familyRows, programYears, year)
  }
}

// runs when a report tab is clicked
function handleReportTabClick(event: Event): void {
  const clickedTab = event.currentTarget as HTMLButtonElement
  activeReport = clickedTab.dataset.report!
  showActiveReport()
}

// loads the data, then fills in the tab
async function startReportsTab(): Promise<void> {
  reportsSection.innerHTML = titleAndIntro + '<p class="attendance-intro">Loading reports...</p>'

  visitRows = await loadVisitRows()
  const rows = await loadFamilyRows(visitRows)

  if (rows === null) {
    reportsSection.innerHTML = titleAndIntro + '<p class="empty-state">Could not load reports right now. Please try again later.</p>'
    return
  }

  familyRows = rows
  programYears = getProgramYears()

  if (programYears.length === 0) {
    reportsSection.innerHTML = titleAndIntro + '<p class="empty-state">No families have been enrolled yet.</p>'
    return
  }

  // report tabs, a toolbar each report fills in, and empty spot for the report
  reportsSection.innerHTML = titleAndIntro + `
    <nav class="report-tabs no-print" aria-label="Reports">
      <button type="button" class="report-tab" data-report="served">Families Served</button>
      <button type="button" class="report-tab" data-report="engagement">Parent Engagement</button>
    </nav>

    <div id="report-toolbar" class="report-toolbar no-print"></div>

    <div id="report-content" class="report-content"></div>
  `

  showActiveReport()

  const tabs = document.querySelectorAll<HTMLButtonElement>('.report-tab[data-report]')
  for (const tab of tabs) {
    tab.addEventListener('click', handleReportTabClick)
  }

  document.addEventListener('click', handlePageClick)
  window.addEventListener('afterprint', stopPrinting)
}

// open/close the reports tab
function showReports(show: boolean): void {
  reportsSection.hidden = !show

  if (show) {
    sessionDashboard.style.display = 'none'
  }
}

// open the tab when the url ends with #reports
function syncReports(): void {
  showReports(window.location.hash === '#reports')
}

window.addEventListener('hashchange', syncReports)
syncReports()

// load the data and fill in the tab
startReportsTab()