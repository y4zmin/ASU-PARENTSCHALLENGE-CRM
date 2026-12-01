/*
Families Served report: how many families are enrolled, where they are, and how many have come to a session.
*/

import type { FamilyReportRow } from './report-data'
import { noCounty } from './report-data'
import {
  escapeHtml, capitalize, percentOf, familyWord, options, pickedValue, printHeading, ringChart,
  downloadCsv, toolbarActions, exportChoice, setActionsEnabled, closeExportMenu, printReport,
} from './report-helpers'

// one county (or status) in the breakdown, with its totals
interface GroupSummary {
  name: string
  families: number
  attended: number
  parents: number
  scholars: number
}

// every family in every program year, passed in by reports.ts
let familyRows: FamilyReportRow[] = []

// the families that match the filters right now, used by the exports
let shownRows: FamilyReportRow[] = []

// the breakdown on screen right now, used by the summary export
let shownGroups: GroupSummary[] = []

// puts families in A to Z order
function byFamilyName(a: FamilyReportRow, b: FamilyReportRow): number {
  return a.familyName.localeCompare(b.familyName)
}

// biggest group first, then A to Z, with 'Not set' always last
function byFamiliesThenName(a: GroupSummary, b: GroupSummary): number {
  if (a.name === noCounty) {
    return 1
  }
  if (b.name === noCounty) {
    return -1
  }
  if (a.families !== b.families) {
    return b.families - a.families
  }
  return a.name.localeCompare(b.name)
}

// gets every county in the data, A to Z, with 'Not set' last
function getCounties(): string[] {
  const counties: string[] = []
  let hasNoCounty = false

  for (const row of familyRows) {
    if (row.county === noCounty) {
      hasNoCounty = true
    } else if (!counties.includes(row.county)) {
      counties.push(row.county)
    }
  }

  counties.sort()
  if (hasNoCounty) {
    counties.push(noCounty)
  }
  return counties
}

// keeps only the families that match the year, county, and status
function filterFamilies(year: string, county: string, status: string): FamilyReportRow[] {
  const matches: FamilyReportRow[] = []

  for (const row of familyRows) {
    if (row.programYear !== year) {
      continue
    }
    if (county !== 'all' && row.county !== county) {
      continue
    }
    if (status !== 'all' && row.status !== status) {
      continue
    }
    matches.push(row)
  }

  matches.sort(byFamilyName)
  return matches
}

// adds up families, attendance, parents, and scholars for each county (or each status)
function getGroups(rows: FamilyReportRow[], groupBy: string): GroupSummary[] {
  const groups: GroupSummary[] = []

  for (const row of rows) {
    let name = row.county
    if (groupBy === 'status') {
      name = capitalize(row.status)
    }

    // find this group, or make a new one
    let group: GroupSummary | null = null
    for (const existing of groups) {
      if (existing.name === name) {
        group = existing
      }
    }

    if (!group) {
      group = { name: name, families: 0, attended: 0, parents: 0, scholars: 0 }
      groups.push(group)
    }

    group.families += 1
    group.parents += row.parentCount
    group.scholars += row.scholarCount
    if (row.attended) {
      group.attended += 1
    }
  }

  groups.sort(byFamiliesThenName)
  return groups
}

// adds every group together for the Total row
function getTotal(groups: GroupSummary[]): GroupSummary {
  const total: GroupSummary = { name: 'Total', families: 0, attended: 0, parents: 0, scholars: 0 }

  for (const group of groups) {
    total.families += group.families
    total.attended += group.attended
    total.parents += group.parents
    total.scholars += group.scholars
  }

  return total
}

// how many different counties are in the rows (not counting 'Not set')
function countCounties(rows: FamilyReportRow[]): number {
  const counties: string[] = []

  for (const row of rows) {
    if (row.county !== noCounty && !counties.includes(row.county)) {
      counties.push(row.county)
    }
  }

  return counties.length
}

// true when County or Family status is set to something other than all
function filtersOn(): boolean {
  return pickedValue('#report-county') !== 'all' || pickedValue('#report-status') !== 'all'
}

// what the filters are set to like 'Adams county · Active families only'
function filtersInWords(): string {
  const county = pickedValue('#report-county')
  const status = pickedValue('#report-status')

  let words = 'All counties'
  if (county !== 'all') {
    words = county + ' county'
  }

  if (status === 'all') {
    words += ' · Active and inactive families'
  } else {
    words += ' · ' + capitalize(status) + ' families only'
  }

  return words
}

// the big number and one plain sentence at the top, ready to quote in a report
function headline(year: string, total: GroupSummary, counties: number): string {
  let countyWords = 'across ' + counties + ' counties'
  if (counties === 1) {
    countyWords = 'in 1 county'
  }

  let noun = 'families'
  if (total.families === 1) {
    noun = 'family'
  }

  // only say what the filters are when one is on
  let filtersLine = ''
  if (filtersOn()) {
    filtersLine = '<p class="headline-filters">' + escapeHtml(filtersInWords()) + '</p>'
  }

  return `
    <section class="report-headline">
      <p class="headline-number">${total.families}</p>
      <div>
        <p class="headline-title">${noun} served in ${escapeHtml(year)}</p>
        <p class="headline-sentence">
          ${countyWords} · ${total.attended} of ${total.families} came to at least one session
        </p>
        ${filtersLine}
      </div>
    </section>
  `
}

// horizontal bars, one for each group; the dark part is families who attended, the light part is families who haven't yet
function breakdownChart(groups: GroupSummary[], groupLabel: string): string {
  // the longest bar fills the track, the others are sized to match
  let largest = 1
  for (const group of groups) {
    if (group.families > largest) {
      largest = group.families
    }
  }

  let rows = ''
  for (const group of groups) {
    const notYet = group.families - group.attended
    const attendedWidth = (group.attended / largest) * 100
    const notYetWidth = (notYet / largest) * 100

    let attendedPart = ''
    if (group.attended > 0) {
      attendedPart = '<span class="bar-part attended" style="width: ' + attendedWidth + '%;" title="' +
        escapeHtml(group.name) + ': ' + familyWord(group.attended) + ' attended"></span>'
    }

    let notYetPart = ''
    if (notYet > 0) {
      notYetPart = '<span class="bar-part not-yet" style="width: ' + notYetWidth + '%;" title="' +
        escapeHtml(group.name) + ': ' + familyWord(notYet) + ' not yet"></span>'
    }

    rows += `
      <li class="bar-row">
        <span class="bar-label">${escapeHtml(group.name)}</span>
        <span class="bar-track">${attendedPart}${notYetPart}</span>
        <span class="bar-value"><strong>${group.families}</strong> · ${percentOf(group.attended, group.families)}% attended</span>
      </li>
    `
  }

  return `
    <section class="chart-panel">
      <div class="panel-heading">
        <h3>Families by ${groupLabel.toLowerCase()}</h3>
        <ul class="chart-legend">
          <li><span class="legend-key attended"></span>Attended</li>
          <li><span class="legend-key not-yet"></span>Not yet</li>
        </ul>
      </div>
      <ul class="bar-chart">${rows}</ul>
    </section>
  `
}

// one row of the summary table
function numbersRow(group: GroupSummary, rowClass: string): string {
  const notYet = group.families - group.attended

  return `
    <tr class="${rowClass}">
      <td>${escapeHtml(group.name)}</td>
      <td>${group.families}</td>
      <td>${group.attended}</td>
      <td>${notYet}</td>
      <td>${percentOf(group.attended, group.families)}%</td>
      <td>${group.parents}</td>
      <td>${group.scholars}</td>
    </tr>
  `
}

// the same numbers as the charts in a table, with a Total row at the bottom
function numbersTable(groups: GroupSummary[], total: GroupSummary, groupLabel: string): string {
  let rows = ''
  for (const group of groups) {
    rows += numbersRow(group, '')
  }

  return `
    <section class="numbers-section">
      <h3>Summary</h3>
      <div class="table-wrapper">
        <table class="attendance-table report-table">
          <thead>
            <tr>
              <th>${groupLabel}</th>
              <th>Families</th>
              <th>Attended</th>
              <th>Not Yet</th>
              <th>% Attended</th>
              <th>Parents</th>
              <th>Scholars</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
          <tfoot>
            ${numbersRow(total, 'report-total')}
          </tfoot>
        </table>
      </div>
    </section>
  `
}

// downloads the breakdown on screen: one row per county (or status), plus the total
function exportSummary(): void {
  closeExportMenu()
  if (shownRows.length === 0) {
    return
  }

  const year = pickedValue('#report-year')
  const groupBy = pickedValue('#report-group')

  let groupLabel = 'County'
  if (groupBy === 'status') {
    groupLabel = 'Family Status'
  }

  const rows: (string | number)[][] = [
    ['Program Year', groupLabel, 'Families', 'Attended', 'Not Yet', '% Attended', 'Parents', 'Scholars'],
  ]

  const total = getTotal(shownGroups)
  for (const group of shownGroups.concat([total])) {
    rows.push([
      year,
      group.name,
      group.families,
      group.attended,
      group.families - group.attended,
      percentOf(group.attended, group.families),
      group.parents,
      group.scholars,
    ])
  }

  downloadCsv('families-served-by-' + groupBy + '-' + year + '.csv', rows)
}

// downloads every family that matches the filters, one row each
function exportFamilyList(): void {
  closeExportMenu()
  if (shownRows.length === 0) {
    return
  }

  const year = pickedValue('#report-year')

  const rows: (string | number)[][] = [
    ['Program Year', 'Family', 'County', 'Status', 'Parents', 'Scholars', 'Came to a Session'],
  ]

  for (const row of shownRows) {
    let attended = 'No'
    if (row.attended) {
      attended = 'Yes'
    }

    rows.push([
      row.programYear,
      row.familyName,
      row.county,
      capitalize(row.status),
      row.parentCount,
      row.scholarCount,
      attended,
    ])
  }

  downloadCsv('families-served-list-' + year + '.csv', rows)
}

// shows the report for the picked filters
function updateReport(): void {
  const year = pickedValue('#report-year')
  const groupBy = pickedValue('#report-group')
  const reportContent = document.querySelector<HTMLElement>('#report-content')!

  shownRows = filterFamilies(year, pickedValue('#report-county'), pickedValue('#report-status'))
  shownGroups = getGroups(shownRows, groupBy)
  const total = getTotal(shownGroups)

  // only show "Clear filters" when a filter is on
  document.querySelector<HTMLButtonElement>('#report-clear')!.hidden = !filtersOn()

  let groupLabel = 'County'
  if (groupBy === 'status') {
    groupLabel = 'Status'
  }

  setActionsEnabled(shownRows.length > 0)

  if (shownRows.length === 0) {
    reportContent.innerHTML = '<p class="empty-state">No families match these filters. Try "Clear filters".</p>'
    return
  }

  reportContent.innerHTML = `
    ${printHeading('Families Served')}
    ${headline(year, total, countCounties(shownRows))}
    <div class="chart-grid">
      ${breakdownChart(shownGroups, groupLabel)}
      ${ringChart('Participation', total.attended, total.families, 'Attended', 'Not yet', 'attended')}
    </div>
    ${numbersTable(shownGroups, total, groupLabel)}
  `
}

// sets County and Family status back to all
function clearFilters(): void {
  document.querySelector<HTMLSelectElement>('#report-county')!.value = 'all'
  document.querySelector<HTMLSelectElement>('#report-status')!.value = 'all'
  updateReport()
}

// fills in the toolbar and the report; called by reports.ts when this tab is picked
export function showFamiliesServed(rows: FamilyReportRow[], programYears: string[], year: string): void {
  familyRows = rows

  document.querySelector<HTMLElement>('#report-toolbar')!.innerHTML = `
    <div class="toolbar-fields">
      <label class="toolbar-field">
        <span>Program year</span>
        <select id="report-year">${options(programYears)}</select>
      </label>

      <label class="toolbar-field">
        <span>Break down by</span>
        <select id="report-group">
          <option value="county">County</option>
          <option value="status">Family status</option>
        </select>
      </label>

      <span class="toolbar-divider" aria-hidden="true"></span>

      <label class="toolbar-field">
        <span>County</span>
        <select id="report-county">
          <option value="all">All counties</option>
          ${options(getCounties())}
        </select>
      </label>

      <label class="toolbar-field">
        <span>Family status</span>
        <select id="report-status">
          <option value="all">Active and inactive</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
      </label>

      <button type="button" id="report-clear" class="link-button" hidden>Clear filters</button>
    </div>

    ${toolbarActions(
      exportChoice('export-summary', 'Summary', 'One row per county or status, with totals') +
      exportChoice('export-list', 'Family list', 'Every family that matches the filters')
    )}
  `

  // keep the same program year when switching between reports
  document.querySelector<HTMLSelectElement>('#report-year')!.value = year

  updateReport()

  // update the report when any dropdown changes
  document.querySelector<HTMLSelectElement>('#report-year')!.addEventListener('change', updateReport)
  document.querySelector<HTMLSelectElement>('#report-group')!.addEventListener('change', updateReport)
  document.querySelector<HTMLSelectElement>('#report-county')!.addEventListener('change', updateReport)
  document.querySelector<HTMLSelectElement>('#report-status')!.addEventListener('change', updateReport)
  document.querySelector<HTMLButtonElement>('#report-clear')!.addEventListener('click', clearFilters)

  // print and export buttons
  document.querySelector<HTMLButtonElement>('#report-print')!.addEventListener('click', printReport)
  document.querySelector<HTMLButtonElement>('#export-summary')!.addEventListener('click', exportSummary)
  document.querySelector<HTMLButtonElement>('#export-list')!.addEventListener('click', exportFamilyList)
}