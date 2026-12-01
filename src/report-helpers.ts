/*
Small pieces every report uses: formatting, the ring chart, Excel export, and printing.
*/

// stops names typed into forms from being read as html
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// what percent one number is of another, rounded; 0 if there's nothing to divide by
export function percentOf(part: number, whole: number): number {
  if (whole === 0) {
    return 0
  }
  return Math.round((part / whole) * 100)
}

// '1 family' or '3 families'
export function familyWord(count: number): string {
  if (count === 1) {
    return '1 family'
  }
  return count + ' families'
}

// turns minutes into hours, like 80 minutes -> 1.33
export function formatHours(minutes: number): string {
  return String(Math.round((minutes / 60) * 100) / 100)
}

// today's date, like November 30, 2026, for the top of the printout
export function today(): string {
  return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

// one dropdown option for each value
export function options(values: string[]): string {
  let html = ''

  for (const value of values) {
    html += '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + '</option>'
  }

  return html
}

// gets the value of one dropdown
export function pickedValue(id: string): string {
  return document.querySelector<HTMLSelectElement>(id)!.value
}

// the line at the top of a printout, like 'Parents Challenge · Families Served · Printed December 1, 2026'
export function printHeading(reportName: string): string {
  return '<p class="print-only report-eyebrow">Parents Challenge · ' + reportName + ' · Printed ' + today() + '</p>'
}

// one piece of the ring, drawn as part of a circle; the circle's length counts as 100, so sizes are percents
function ringArc(className: string, length: number): string {
  return '<circle class="ring-arc ' + className + '" cx="100" cy="100" r="85" pathLength="100" ' +
    'stroke-dasharray="' + length + ' ' + (100 - length) + '"></circle>'
}

// big ring showing what share of families are in the first group
export function ringChart(title: string, part: number, whole: number, partLabel: string, restLabel: string, centerLabel: string): string {
  const percent = percentOf(part, whole)
  const rest = whole - part

  // a full light circle, with the dark part drawn on top from the top of the ring
  const arcs = ringArc('not-yet', 100) + ringArc('attended', percent)

  return `
    <section class="chart-panel">
      <div class="panel-heading">
        <h3>${title}</h3>
      </div>
      <div class="ring-wrap">
        <div class="ring" role="img" aria-label="${percent}% ${centerLabel}">
          <svg class="ring-svg" viewBox="0 0 200 200" aria-hidden="true">
            <g transform="rotate(-90 100 100)">${arcs}</g>
          </svg>
          <div class="ring-hole">
            <span class="ring-percent">${percent}%</span>
            <span class="ring-label">${centerLabel}</span>
          </div>
        </div>
        <ul class="chart-legend stacked">
          <li><span class="legend-key attended"></span>${partLabel} <strong>${part}</strong></li>
          <li><span class="legend-key not-yet"></span>${restLabel} <strong>${rest}</strong></li>
        </ul>
      </div>
    </section>
  `
}

// gets one cell ready for a csv file
function csvCell(value: string | number): string {
  let text = String(value)

  // text starting with = + - or @ could run as a formula in Excel, so put a ' in front
  if (typeof value === 'string' && /^[=+\-@]/.test(text)) {
    text = "'" + text
  }

  // cells with commas, quotes, or new lines need quotes around them
  if (/[",\r\n]/.test(text)) {
    text = '"' + text.replace(/"/g, '""') + '"'
  }

  return text
}

// builds a csv file from the rows and downloads it
export function downloadCsv(fileName: string, rows: (string | number)[][]): void {
  let csv = ''
  for (const row of rows) {
    const cells: string[] = []
    for (const value of row) {
      cells.push(csvCell(value))
    }
    csv += cells.join(',') + '\r\n'
  }

  // the \uFEFF at the start tells Excel the file is UTF-8, so names with accents show up right
  const file = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(file)

  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()

  // give the download a second to start before freeing the file
  setTimeout(function () {
    URL.revokeObjectURL(url)
  }, 1000)
}

// the Print and Export to Excel buttons; each report fills in its own export choices
export function toolbarActions(exportChoices: string): string {
  return `
    <div class="toolbar-actions">
      <button type="button" id="report-print" class="report-action">Print</button>

      <details id="export-menu" class="export-menu">
        <summary class="report-action primary">Export to Excel</summary>
        <div class="export-options">${exportChoices}</div>
      </details>
    </div>
  `
}

// one choice in the Export to Excel menu
export function exportChoice(id: string, title: string, description: string): string {
  return `
    <button type="button" id="${id}">
      <strong>${title}</strong>
      <span>${description}</span>
    </button>
  `
}

// turns Print and Export on or off; nothing to print or export when the report is empty
export function setActionsEnabled(enabled: boolean): void {
  document.querySelector<HTMLElement>('#export-menu summary')!.classList.toggle('disabled', !enabled)
  document.querySelector<HTMLButtonElement>('#report-print')!.disabled = !enabled
}

// closes the Export to Excel menu
export function closeExportMenu(): void {
  const menu = document.querySelector<HTMLDetailsElement>('#export-menu')
  if (menu) {
    menu.open = false
  }
}

// closes the export menu when someone clicks anywhere outside it
export function handlePageClick(event: Event): void {
  const menu = document.querySelector<HTMLDetailsElement>('#export-menu')
  if (menu && menu.open && !menu.contains(event.target as Node)) {
    menu.open = false
  }
}

// prints only the report; the printing-report class tells the print styles to hide everything else
export function printReport(): void {
  closeExportMenu()
  document.body.classList.add('printing-report')
  window.print()
}

// puts the page back to normal after printing
export function stopPrinting(): void {
  document.body.classList.remove('printing-report')
}