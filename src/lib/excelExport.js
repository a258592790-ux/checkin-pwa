import * as XLSX from 'xlsx'
import {
  formatTaiwanDateTime,
  getTaiwanDateString,
  normalizeCheckinFields,
  normalizeLeaveFields,
  formatGpsSummary,
  formatSignatureSummary,
  normalizeRosterList
} from './codes'

function extractAttendanceFieldValue(att, field) {
  if (field.isPrimary) return att.student_name || ''
  if (att.custom_data && att.custom_data[field.id] !== undefined && att.custom_data[field.id] !== '') {
    return att.custom_data[field.id]
  }
  if (att.custom_data && att.custom_data[field.label] !== undefined && att.custom_data[field.label] !== '') {
    return att.custom_data[field.label]
  }
  if (field.id === 'field_company' || field.label.includes('公司') || field.label.includes('單位')) {
    return att.company_name || ''
  }
  if (field.id === 'field_title' || field.label.includes('職稱')) {
    return att.job_title || ''
  }
  return ''
}

function extractLeaveFieldValue(leave, field) {
  if (field.isPrimary) return leave.student_name || ''
  if (
    leave.custom_data &&
    leave.custom_data[field.id] !== undefined &&
    leave.custom_data[field.id] !== ''
  ) {
    return leave.custom_data[field.id]
  }
  if (
    leave.custom_data &&
    leave.custom_data[field.label] !== undefined &&
    leave.custom_data[field.label] !== ''
  ) {
    return leave.custom_data[field.label]
  }
  if (field.id === 'leave_company' || field.label.includes('公司') || field.label.includes('單位')) {
    return leave.company_name || ''
  }
  if (field.id === 'leave_title' || field.label.includes('職稱')) {
    return leave.job_title || ''
  }
  if (field.id === 'leave_phone' || field.label.includes('手機') || field.label.includes('電話')) {
    return leave.phone || ''
  }
  if (
    field.id === 'leave_email' ||
    field.label.toLowerCase().includes('email') ||
    field.label.includes('信箱')
  ) {
    return leave.email || ''
  }
  if (field.id === 'leave_reason' || field.label.includes('事由') || field.label.includes('原因')) {
    return leave.reason || ''
  }
  return ''
}

export function exportCourseToExcel(
  courseOrName,
  { attendances, leaveRequests, dailyFeedbacks, auditLogs = [] }
) {
  const courseName = typeof courseOrName === 'string' ? courseOrName : courseOrName.name
  const checkinFields = normalizeCheckinFields(
    typeof courseOrName === 'object' ? courseOrName.checkin_fields : null
  )
  const leaveFields = normalizeLeaveFields(
    typeof courseOrName === 'object' ? courseOrName.leave_fields : null
  )

  // 工作表 1：簽到退紀錄（含來源標記與防偽指紋摘要）
  const attRows =
    attendances.length > 0
      ? attendances.map((item, idx) => {
          const row = {
            '序號': idx + 1,
            '上課日期': item.attendance_date
          }
          checkinFields.forEach((f) => {
            row[f.label] = extractAttendanceFieldValue(item, f) || '-'
          })
          row['身分別'] = item.is_walkin ? '臨時插班' : '正取／一般'
          row['簽到時間'] = formatTaiwanDateTime(item.checked_in_at)
          row['簽到方式'] = item.checked_in_at
            ? item.checkin_source === 'manual'
              ? '人工補登'
              : '本人掃碼'
            : '-'
          row['簽到GPS檢核'] = formatGpsSummary(item.checkin_gps_status, item.checkin_distance_m) || '-'
          row['簽到電子簽名'] = formatSignatureSummary(item.checkin_signature_svg)
          row['簽退時間'] = formatTaiwanDateTime(item.checked_out_at)
          row['簽退方式'] = item.checked_out_at
            ? item.checkout_source === 'manual'
              ? '人工補登'
              : '本人掃碼'
            : '-'
          row['簽退GPS檢核'] = formatGpsSummary(item.checkout_gps_status, item.checkout_distance_m) || '-'
          row['簽退電子簽名'] = formatSignatureSummary(item.checkout_signature_svg)
          row['人工補登原因'] = item.manual_reason || '-'
          row['防偽指紋碼(前12碼)'] = (item.checkout_hash || item.checkin_hash || '').slice(0, 12) || '-'
          return row
        })
      : [{ '提示': '尚無任何簽到／簽退紀錄' }]

  // 工作表 2：請假紀錄
  const leaveRows =
    leaveRequests.length > 0
      ? leaveRequests.map((item, idx) => {
          const row = {
            '序號': idx + 1,
            '提交時間': formatTaiwanDateTime(item.created_at)
          }
          leaveFields.forEach((f) => {
            row[f.label] = extractLeaveFieldValue(item, f) || '-'
          })
          row['請假日期'] = item.leave_date
          row['開始時間'] = item.time_start?.slice(0, 5) || item.time_start
          row['結束時間'] = item.time_end?.slice(0, 5) || item.time_end
          row['本次請假時數(hr)'] = Number(item.request_hours)
          row['累計請假時數(hr)'] = Number(item.cumulative_hours)
          return row
        })
      : [{ '提示': '尚無任何請假紀錄' }]

  // 工作表 3：每日回饋
  const feedbackRows =
    dailyFeedbacks.length > 0
      ? dailyFeedbacks.map((item, idx) => ({
          '序號': idx + 1,
          '提交時間': formatTaiwanDateTime(item.created_at),
          '學員姓名': item.student_name,
          '每日課後回饋': item.feedback
        }))
      : [{ '提示': '尚無任何每日回饋紀錄' }]

  // 工作表 4：SHA-256 不可竄改稽核鏈明細
  const auditRows =
    auditLogs.length > 0
      ? auditLogs.map((log) => ({
          '鏈結序號': log.seq_no,
          '伺服器標準時間': formatTaiwanDateTime(log.recorded_at),
          '上課日期': log.attendance_date,
          '學員識別': log.student_name,
          '動作': log.action,
          '紀錄來源': log.record_source === 'manual' ? '助教人工補登' : '學員本人掃碼',
          '補登原因說明': log.manual_reason || '-',
          '操作人員': log.operator_name || '-',
          '上一筆雜湊(prev_hash)': log.prev_hash,
          '本筆SHA256指紋(audit_hash)': log.audit_hash
        }))
      : [{ '提示': '尚無稽核軌跡紀錄' }]

  const wb = XLSX.utils.book_new()

  const wsAtt = XLSX.utils.json_to_sheet(attRows)
  const wsLeave = XLSX.utils.json_to_sheet(leaveRows)
  const wsFeedback = XLSX.utils.json_to_sheet(feedbackRows)
  const wsAudit = XLSX.utils.json_to_sheet(auditRows)

  wsAtt['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    ...checkinFields.map((f) => ({ wch: f.isPrimary ? 16 : 20 })),
    { wch: 12 },
    { wch: 22 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 22 },
    { wch: 12 },
    { wch: 18 },
    { wch: 18 },
    { wch: 24 },
    { wch: 18 }
  ]
  wsLeave['!cols'] = [
    { wch: 6 },
    { wch: 22 },
    ...leaveFields.map((f) => ({ wch: f.isPrimary ? 16 : 22 })),
    { wch: 13 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 }
  ]
  wsFeedback['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 14 }, { wch: 48 }]
  wsAudit['!cols'] = [
    { wch: 10 },
    { wch: 22 },
    { wch: 13 },
    { wch: 16 },
    { wch: 8 },
    { wch: 14 },
    { wch: 26 },
    { wch: 20 },
    { wch: 28 },
    { wch: 28 }
  ]

  XLSX.utils.book_append_sheet(wb, wsAtt, '簽到退紀錄')
  XLSX.utils.book_append_sheet(wb, wsLeave, '請假紀錄')
  XLSX.utils.book_append_sheet(wb, wsFeedback, '每日回饋')
  XLSX.utils.book_append_sheet(wb, wsAudit, '防竄改稽核軌跡')

  // 若課程有設定白名單，自動附加第 5 分頁：白名單出缺席統計
  const rosterList = normalizeRosterList(
    typeof courseOrName === 'object' ? courseOrName.roster_list : []
  )
  if (rosterList.length > 0) {
    const uniqueDates = Array.from(new Set(attendances.map((a) => a.attendance_date))).sort()
    const latestDate = uniqueDates[uniqueDates.length - 1] || ''
    const rosterRows = rosterList.map((person, idx) => {
      const personAtts = attendances.filter(
        (a) => (a.student_name || '').trim().toLowerCase() === person.name.toLowerCase()
      )
      const latestAtt = latestDate
        ? personAtts.find((a) => a.attendance_date === latestDate && a.checked_in_at)
        : personAtts.find((a) => a.checked_in_at)
      return {
        '序號': idx + 1,
        '白名單姓名': person.name,
        '單位／公司': person.company || '-',
        '職稱': person.title || '-',
        '累計簽到天數': personAtts.filter((a) => a.checked_in_at).length,
        '最近上課日狀態': latestDate
          ? latestAtt
            ? `已簽到 (${latestDate})`
            : `缺席／未簽到 (${latestDate})`
          : personAtts.length > 0
            ? '已簽到'
            : '尚未簽到'
      }
    })
    const wsRoster = XLSX.utils.json_to_sheet(rosterRows)
    wsRoster['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 22 },
      { wch: 14 },
      { wch: 14 },
      { wch: 24 }
    ]
    XLSX.utils.book_append_sheet(wb, wsRoster, '白名單出缺席統計')
  }

  const safeCourseName = courseName.replace(/[\\/:*?"<>|]/g, '_')
  const fileName = `${safeCourseName}_出勤請假回饋總表_${getTaiwanDateString()}.xlsx`
  XLSX.writeFile(wb, fileName)
}
