/*
Loads what the reports need from supabase: every enrolled family, and every session a family came to.
*/

import { supabase } from './supabase'

// one family in one program year, with everything the reports need about them
export interface FamilyReportRow {
  programYear: string
  familyId: number
  familyName: string
  county: string
  status: string
  parentCount: number
  scholarCount: number
  attended: boolean
}

// one session one family came to
export interface VisitRow {
  programYear: string
  familyId: number
  sessionId: string
  sessionDate: string
  minutes: number
  people: number
}

// shown when a family has no county saved
export const noCounty = 'Not set'

// just an id, used to count parents and scholars
interface IdRow {
  id: number
}

// program_years table
interface ProgramYearRow {
  name: string
}

// families table, with its parents and scholars
interface FamilyRow {
  id: number
  family_name: string
  county: string | null
  status: string
  parents: IdRow[]
  scholars: IdRow[]
}

// one family enrolled in one program year (family_program_years table)
interface EnrollmentRow {
  families: FamilyRow | null
  program_years: ProgramYearRow | null
}

// sessions table
interface SessionRow {
  id: string | number
  session_date: string
  start_time: string | null
  end_time: string | null
  program_years: ProgramYearRow | null
}

// registrations table, only which family
interface RegistrationRow {
  family_id: number
}

// one person at a session (attendance_members table)
interface MemberRow {
  attendance_status: string | null
}

// one attendance row with the session, the family, and who came
interface AttendanceRow {
  sessions: SessionRow | null
  registrations: RegistrationRow | null
  attendance_members: MemberRow[]
}

// how long a session was in minutes; 0 if a time is missing
function sessionMinutes(start: string | null, end: string | null): number {
  if (!start || !end) {
    return 0
  }

  const startParts = start.split(':')
  const endParts = end.split(':')
  const minutes = (Number(endParts[0]) * 60 + Number(endParts[1])) - (Number(startParts[0]) * 60 + Number(startParts[1]))

  if (minutes < 0) {
    return 0
  }
  return minutes
}

// gets every session each family came to
export async function loadVisitRows(): Promise<VisitRow[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select(`
      sessions ( id, session_date, start_time, end_time, program_years ( name ) ),
      registrations ( family_id ),
      attendance_members ( attendance_status )
    `)
    .eq('attendance_status', 'present')

  // if this fails, the reports still show, just without attendance
  if (error) {
    console.error('Could not load attendance for reports:', error.message)
    return []
  }

  const visits: VisitRow[] = []
  for (const row of data as unknown as AttendanceRow[]) {
    if (!row.sessions || !row.sessions.program_years || !row.registrations) {
      continue
    }

    // who from the family came
    let people = 0
    for (const member of row.attendance_members) {
      if (member.attendance_status === 'attended') {
        people += 1
      }
    }

    visits.push({
      programYear: row.sessions.program_years.name,
      familyId: row.registrations.family_id,
      sessionId: String(row.sessions.id),
      sessionDate: row.sessions.session_date,
      minutes: sessionMinutes(row.sessions.start_time, row.sessions.end_time),
      people: people,
    })
  }

  return visits
}

// true if the family came to at least one session that program year
function cameThatYear(visits: VisitRow[], year: string, familyId: number): boolean {
  for (const visit of visits) {
    if (visit.programYear === year && visit.familyId === familyId) {
      return true
    }
  }
  return false
}

// gets every family enrolled in each program year, with their county, status, parents and scholars
export async function loadFamilyRows(visits: VisitRow[]): Promise<FamilyReportRow[] | null> {
  const { data, error } = await supabase
    .from('family_program_years')
    .select(`
      program_years ( name ),
      families (
        id, family_name, county, status,
        parents ( id ),
        scholars ( id )
      )
    `)

  if (error) {
    console.error('Could not load families for reports:', error.message)
    return null
  }

  const rows: FamilyReportRow[] = []

  for (const row of data as unknown as EnrollmentRow[]) {
    if (!row.families || !row.program_years) {
      continue
    }

    const family = row.families
    const year = row.program_years.name

    let county = noCounty
    if (family.county) {
      county = family.county
    }

    rows.push({
      programYear: year,
      familyId: family.id,
      familyName: family.family_name,
      county: county,
      status: family.status,
      parentCount: family.parents.length,
      scholarCount: family.scholars.length,
      attended: cameThatYear(visits, year, family.id),
    })
  }

  return rows
}