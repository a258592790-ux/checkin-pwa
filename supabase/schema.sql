-- ==========================================================================
-- 課程限時簽到／簽退系統（PWA 政府核銷防竄改加強版）Supabase 正式生產環境腳本
-- 符合 Supabase Security & Performance Advisors 最佳實踐
-- ==========================================================================

create extension if not exists pgcrypto;

-- 1. 建立核心資料表
create table if not exists public.courses (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references auth.users(id) on delete cascade not null,
  name text not null,
  leave_code text unique not null,
  verify_code text unique not null default substr(md5(random()::text), 1, 8),
  allow_leave boolean default true,
  leave_hour_limit numeric default 6,
  checkin_fields jsonb default '[
    {"id":"primary_name","label":"學員姓名","placeholder":"請輸入真實姓名（同日簽到退請一致）","type":"text","options":[],"required":true,"isPrimary":true},
    {"id":"field_company","label":"公司／單位名稱","placeholder":"請輸入任職公司或機構名稱","type":"text","options":[],"required":true,"isPrimary":false},
    {"id":"field_title","label":"職稱","placeholder":"例如：專員、工程師、課長","type":"text","options":[],"required":true,"isPrimary":false}
  ]'::jsonb not null,
  leave_fields jsonb default '[
    {"id":"primary_name","label":"學員姓名","placeholder":"請填寫真實姓名（須與簽到一致以累計時數）","type":"text","options":[],"required":true,"isPrimary":true},
    {"id":"leave_company","label":"公司／單位名稱","placeholder":"請填寫任職單位","type":"text","options":[],"required":true,"isPrimary":false},
    {"id":"leave_title","label":"職稱","placeholder":"例如：專員、經理","type":"text","options":[],"required":true,"isPrimary":false},
    {"id":"leave_phone","label":"聯絡手機","placeholder":"例如：0912-345-678","type":"text","options":[],"required":true,"isPrimary":false},
    {"id":"leave_email","label":"電子信箱 (Email)","placeholder":"name@example.com","type":"text","options":[],"required":true,"isPrimary":false},
    {"id":"leave_reason","label":"請假事由","placeholder":"請簡述請假原因（如：公務出差、身體不適等）","type":"text","options":[],"required":true,"isPrimary":false}
  ]'::jsonb not null,
  gps_mode text default 'off' not null,
  gps_lat double precision,
  gps_lng double precision,
  gps_radius_meters integer default 200 not null,
  signature_mode text default 'off' not null,
  roster_mode text default 'open' not null,
  roster_allow_walkin boolean default true not null,
  roster_list jsonb default '[]'::jsonb not null,
  created_at timestamptz default now()
);

create table if not exists public.attendance_sessions (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  owner_id uuid references auth.users(id) on delete cascade not null,
  short_code text unique not null,
  action_type text not null check (action_type in ('checkin', 'checkout', 'both')),
  expires_at timestamptz not null,
  is_active boolean default true,
  gps_mode text default 'off' not null,
  gps_lat double precision,
  gps_lng double precision,
  gps_radius_meters integer default 200 not null,
  signature_mode text default 'off' not null,
  roster_mode text default 'open' not null,
  roster_allow_walkin boolean default true not null,
  created_at timestamptz default now()
);

create table if not exists public.attendances (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  session_id uuid references public.attendance_sessions(id) on delete set null,
  attendance_date date not null,
  student_name text not null,
  company_name text default '' not null,
  job_title text default '' not null,
  custom_data jsonb default '{}'::jsonb not null,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  checkin_source text default 'qr_scan',
  checkout_source text default 'qr_scan',
  checkin_distance_m integer,
  checkin_gps_status text default 'off' not null,
  checkout_distance_m integer,
  checkout_gps_status text default 'off' not null,
  checkin_signature_svg text default '' not null,
  checkout_signature_svg text default '' not null,
  is_walkin boolean default false not null,
  manual_reason text default '' not null,
  manual_by text default '' not null,
  checkin_hash text default '' not null,
  checkout_hash text default '' not null,
  created_at timestamptz default now(),
  unique (course_id, attendance_date, student_name)
);

create table if not exists public.attendance_audit_logs (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  seq_no integer not null,
  attendance_date date not null,
  student_name text not null,
  action text not null,
  record_source text not null,
  manual_reason text default '' not null,
  operator_name text default '' not null,
  recorded_at timestamptz not null default now(),
  prev_hash text not null,
  audit_hash text not null,
  unique (course_id, seq_no)
);

create table if not exists public.daily_feedbacks (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  session_id uuid references public.attendance_sessions(id) on delete set null,
  student_name text not null,
  feedback text not null,
  created_at timestamptz default now()
);

create table if not exists public.leave_requests (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  company_name text default '' not null,
  student_name text not null,
  job_title text default '' not null,
  phone text default '' not null,
  email text default '' not null,
  leave_date date not null,
  time_start time not null,
  time_end time not null,
  reason text default '' not null,
  custom_data jsonb default '{}'::jsonb not null,
  request_hours numeric(5,2) not null,
  cumulative_hours numeric(6,2) not null,
  created_at timestamptz default now()
);

-- 外鍵效能索引（Postgres 最佳實踐）
create index if not exists idx_courses_owner_id on public.courses(owner_id);
create index if not exists idx_sessions_course_id on public.attendance_sessions(course_id);
create index if not exists idx_sessions_owner_id on public.attendance_sessions(owner_id);
create index if not exists idx_attendances_course_id on public.attendances(course_id);
create index if not exists idx_attendances_session_id on public.attendances(session_id);
create index if not exists idx_audit_logs_course_id on public.attendance_audit_logs(course_id);
create index if not exists idx_feedbacks_course_id on public.daily_feedbacks(course_id);
create index if not exists idx_feedbacks_session_id on public.daily_feedbacks(session_id);
create index if not exists idx_leave_requests_course_id on public.leave_requests(course_id);

-- ==========================================
-- 2. 資料庫防竄改鎖定觸發器
-- ==========================================
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception '政府核銷防竄改保護：稽核軌跡紀錄嚴禁任何事後修改！';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_immutable_audit_logs on public.attendance_audit_logs;
create trigger trg_immutable_audit_logs
  before update on public.attendance_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

create or replace function public.prevent_attendance_timestamp_tamper()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.checked_in_at is not null and new.checked_in_at is distinct from old.checked_in_at then
    raise exception '政府核銷防竄改保護：已寫入之簽到時間嚴禁事後修改！';
  end if;
  if old.checked_out_at is not null and new.checked_out_at is distinct from old.checked_out_at then
    raise exception '政府核銷防竄改保護：已寫入之簽退時間嚴禁事後修改！';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_attendance_timestamps on public.attendances;
create trigger trg_protect_attendance_timestamps
  before update on public.attendances
  for each row execute function public.prevent_attendance_timestamp_tamper();

-- ==========================================
-- 3. 開啟 RLS 多租戶資料隔離（使用 TO authenticated 與 (select auth.uid()) 效能優化）
-- ==========================================
alter table public.courses enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendances enable row level security;
alter table public.attendance_audit_logs enable row level security;
alter table public.daily_feedbacks enable row level security;
alter table public.leave_requests enable row level security;

create policy "主辦方管理自己的課程" on public.courses
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "主辦方管理自己的場次" on public.attendance_sessions
  for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "主辦方檢視自己課程的簽到" on public.attendances
  for select to authenticated
  using (course_id in (select id from public.courses where owner_id = (select auth.uid())));

create policy "主辦方檢視自己課程的稽核鏈" on public.attendance_audit_logs
  for select to authenticated
  using (course_id in (select id from public.courses where owner_id = (select auth.uid())));

create policy "主辦方檢視自己課程的回饋" on public.daily_feedbacks
  for select to authenticated
  using (course_id in (select id from public.courses where owner_id = (select auth.uid())));

create policy "主辦方檢視自己課程的請假" on public.leave_requests
  for select to authenticated
  using (course_id in (select id from public.courses where owner_id = (select auth.uid())));

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'attendances'
  ) then
    alter publication supabase_realtime add table public.attendances;
  end if;
end $$;

-- ==========================================
-- 4. 內部雜湊鏈寫入函式（不對外公開，僅供內部簽到與補登 RPC 呼叫）
-- ==========================================
create or replace function public.append_attendance_audit_log(
  p_course_id uuid,
  p_attendance_date date,
  p_student_name text,
  p_action text,
  p_record_source text,
  p_manual_reason text,
  p_operator_name text,
  p_recorded_at timestamptz
)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_last record;
  v_seq integer;
  v_prev_hash text;
  v_epoch bigint;
  v_payload text;
  v_hash text;
begin
  select seq_no, audit_hash into v_last
  from public.attendance_audit_logs
  where course_id = p_course_id
  order by seq_no desc
  limit 1
  for update;

  if found then
    v_seq := v_last.seq_no + 1;
    v_prev_hash := v_last.audit_hash;
  else
    v_seq := 1;
    v_prev_hash := 'GENESIS';
  end if;

  v_epoch := floor(extract(epoch from p_recorded_at))::bigint;
  v_payload := v_prev_hash || '|' || p_course_id::text || '|' || v_seq::text || '|' ||
               p_attendance_date::text || '|' || trim(p_student_name) || '|' ||
               p_action || '|' || p_record_source || '|' || coalesce(trim(p_manual_reason), '') || '|' ||
               v_epoch::text;

  v_hash := encode(digest(convert_to(v_payload, 'UTF8'), 'sha256'), 'hex');

  insert into public.attendance_audit_logs (
    course_id, seq_no, attendance_date, student_name, action,
    record_source, manual_reason, operator_name, recorded_at, prev_hash, audit_hash
  ) values (
    p_course_id, v_seq, p_attendance_date, trim(p_student_name), p_action,
    p_record_source, coalesce(trim(p_manual_reason), ''), coalesce(trim(p_operator_name), ''),
    p_recorded_at, v_prev_hash, v_hash
  );

  return v_hash;
end;
$$;

revoke all on function public.append_attendance_audit_log(uuid, date, text, text, text, text, text, timestamptz) from public, anon, authenticated;

-- ==========================================
-- 5. 安全 RPC 端點（含純資料庫 Haversine 球面距離計算與 GPS 雙模式檢核）
-- ==========================================

create or replace function public.calculate_haversine_meters(
  lat1 double precision,
  lng1 double precision,
  lat2 double precision,
  lng2 double precision
)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  r constant double precision := 6371000.0;
  dlat double precision;
  dlng double precision;
  a double precision;
  c double precision;
begin
  if lat1 is null or lng1 is null or lat2 is null or lng2 is null then
    return null;
  end if;
  dlat := radians(lat2 - lat1);
  dlng := radians(lng2 - lng1);
  a := power(sin(dlat / 2.0), 2)
       + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(dlng / 2.0), 2);
  c := 2.0 * asin(least(1.0, sqrt(a)));
  return round(r * c)::integer;
end;
$$;

create or replace function public.get_session_info(p_short_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
  v_today date := (now() at time zone 'Asia/Taipei')::date;
  v_roster_out jsonb := '[]'::jsonb;
  v_checked_in_names jsonb := '[]'::jsonb;
  v_checked_out_names jsonb := '[]'::jsonb;
begin
  select s.id, s.course_id, s.action_type, s.expires_at, s.is_active,
         coalesce(s.gps_mode, 'off') as gps_mode,
         coalesce(s.gps_radius_meters, 200) as gps_radius_meters,
         coalesce(s.signature_mode, 'off') as signature_mode,
         coalesce(s.roster_mode, 'open') as roster_mode,
         coalesce(s.roster_allow_walkin, true) as roster_allow_walkin,
         c.name as course_name, c.leave_code, c.allow_leave, c.checkin_fields,
         coalesce(c.roster_list, '[]'::jsonb) as roster_list
  into v_session
  from public.attendance_sessions s
  join public.courses c on c.id = s.course_id
  where s.short_code = p_short_code;

  if not found then
    return jsonb_build_object('valid', false, 'message', '無效的簽到網址');
  end if;

  if not v_session.is_active or now() > v_session.expires_at then
    return jsonb_build_object(
      'valid', false,
      'expired', true,
      'courseName', v_session.course_name,
      'leaveCode', v_session.leave_code,
      'allowLeave', v_session.allow_leave,
      'message', '本場次簽到已截止'
    );
  end if;

  if v_session.roster_mode = 'dropdown' then
    v_roster_out := v_session.roster_list;
    select coalesce(jsonb_agg(student_name) filter (where checked_in_at is not null), '[]'::jsonb),
           coalesce(jsonb_agg(student_name) filter (where checked_out_at is not null), '[]'::jsonb)
    into v_checked_in_names, v_checked_out_names
    from public.attendances
    where course_id = v_session.course_id
      and attendance_date = v_today;
  end if;

  return jsonb_build_object(
    'valid', true,
    'courseName', v_session.course_name,
    'actionType', v_session.action_type,
    'expiresAt', v_session.expires_at,
    'leaveCode', v_session.leave_code,
    'allowLeave', v_session.allow_leave,
    'checkinFields', v_session.checkin_fields,
    'gpsMode', v_session.gps_mode,
    'gpsRadiusMeters', v_session.gps_radius_meters,
    'signatureMode', v_session.signature_mode,
    'rosterMode', v_session.roster_mode,
    'rosterAllowWalkin', v_session.roster_allow_walkin,
    'rosterList', v_roster_out,
    'checkedInNames', v_checked_in_names,
    'checkedOutNames', v_checked_out_names
  );
end;
$$;

create or replace function public.submit_attendance_full(
  p_short_code text,
  p_student_name text,
  p_company_name text default '',
  p_job_title text default '',
  p_action text default '簽到',
  p_custom_data jsonb default '{}'::jsonb,
  p_lat double precision default null,
  p_lng double precision default null,
  p_signature_svg text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_course record;
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'Asia/Taipei')::date;
  v_existing record;
  v_hash text;
  v_dist integer := null;
  v_gps_status text := 'off';
  v_gps_note text := '';
  v_radius integer;
  v_roster_mode text := 'open';
  v_in_roster boolean := false;
  v_is_walkin boolean := false;
  v_sig_mode text := 'off';
  v_clean_sig text := trim(coalesce(p_signature_svg, ''));
  v_require_sig boolean := false;
  v_sig_hash text := '';
  v_audit_note text := '';
begin
  select * into v_session from public.attendance_sessions where short_code = p_short_code;

  if not found or not v_session.is_active or v_now > v_session.expires_at then
    return jsonb_build_object('success', false, 'message', '此簽到網址已過期或關閉！');
  end if;

  if p_action = '簽到' and v_session.action_type = 'checkout' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽退】！');
  end if;
  if p_action = '簽退' and v_session.action_type = 'checkin' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽到】！');
  end if;

  select * into v_course from public.courses where id = v_session.course_id;

  v_roster_mode := coalesce(v_session.roster_mode, 'open');
  if v_roster_mode in ('dropdown', 'verify_only')
     and jsonb_typeof(coalesce(v_course.roster_list, '[]'::jsonb)) = 'array'
     and jsonb_array_length(coalesce(v_course.roster_list, '[]'::jsonb)) > 0 then
    select exists (
      select 1
      from jsonb_array_elements(v_course.roster_list) as elem
      where lower(trim(coalesce(elem->>'name', ''))) = lower(trim(p_student_name))
    ) into v_in_roster;

    if not v_in_roster then
      if not coalesce(v_session.roster_allow_walkin, true) then
        return jsonb_build_object(
          'success', false,
          'message', '查無您的姓名於本課程名單中！請確認姓名是否與報名表一致，或洽現場助教將您加入名單。'
        );
      end if;
      v_is_walkin := true;
    end if;
  end if;

  if length(v_clean_sig) > 30000 then
    return jsonb_build_object('success', false, 'message', '電子簽名筆跡資料過長，請點選清除後重新簡潔書寫！');
  end if;

  v_sig_mode := coalesce(v_session.signature_mode, 'off');
  v_require_sig := (v_sig_mode = 'both') or (v_sig_mode = 'checkin_only' and p_action = '簽到');
  if v_require_sig and length(v_clean_sig) < 8 then
    return jsonb_build_object('success', false, 'message', '本場次需完成手寫電子簽名才能送出喔！');
  end if;
  if length(v_clean_sig) >= 8 then
    v_sig_hash := substr(encode(digest(convert_to(v_clean_sig, 'UTF8'), 'sha256'), 'hex'), 1, 8);
  end if;

  v_radius := coalesce(v_session.gps_radius_meters, 200);
  if coalesce(v_session.gps_mode, 'off') <> 'off' and v_session.gps_lat is not null and v_session.gps_lng is not null then
    if p_lat is null or p_lng is null then
      if v_session.gps_mode = 'enforce' then
        return jsonb_build_object(
          'success', false,
          'message', '本場次強制要求現場 GPS 定位！請在瀏覽器允許「位置資訊」權限後重試，或洽現場助教協助人工補登。'
        );
      else
        v_gps_status := 'no_permission';
        v_gps_note := 'GPS未授權定位';
      end if;
    else
      v_dist := public.calculate_haversine_meters(v_session.gps_lat, v_session.gps_lng, p_lat, p_lng);
      if v_dist <= v_radius then
        v_gps_status := 'ok';
        v_gps_note := 'GPS現場(' || v_dist::text || 'm)';
      else
        if v_session.gps_mode = 'enforce' then
          return jsonb_build_object(
            'success', false,
            'message', '您目前位置距離教室約 ' || v_dist::text || ' 公尺，超出允許範圍（' || v_radius::text || ' 公尺），無法遠端簽到！若您確實在教室內但受室內訊號遮蔽影響，請洽現場助教人工補登。'
          );
        else
          v_gps_status := 'out_of_range';
          v_gps_note := 'GPS超距警示(' || v_dist::text || 'm>' || v_radius::text || 'm)';
        end if;
      end if;
    end if;
  end if;

  v_audit_note := array_to_string(
    array_remove(
      ARRAY[
        nullif(v_gps_note, ''),
        case when v_is_walkin then '臨時插班' else null end,
        case when v_sig_hash <> '' then '電子簽名#' || v_sig_hash else null end
      ],
      null
    ),
    '・'
  );

  select * into v_existing from public.attendances
  where course_id = v_session.course_id
    and attendance_date = v_today
    and student_name = trim(p_student_name);

  if p_action = '簽到' then
    if found and v_existing.checked_in_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽到過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽到', 'qr_scan', v_audit_note, '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_in_at = v_now,
          checkin_source = 'qr_scan',
          checkin_hash = v_hash,
          checkin_distance_m = v_dist,
          checkin_gps_status = v_gps_status,
          checkin_signature_svg = v_clean_sig,
          is_walkin = coalesce(v_existing.is_walkin, false) or v_is_walkin,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_in_at, checkin_source, checkin_hash,
        checkin_distance_m, checkin_gps_status, checkin_signature_svg, is_walkin
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash,
        v_dist, v_gps_status, v_clean_sig, v_is_walkin
      );
    end if;
    return jsonb_build_object(
      'success', true,
      'message', trim(p_student_name) || ' 簽到成功！',
      'auditHash', v_hash,
      'distanceMeters', v_dist,
      'gpsStatus', v_gps_status,
      'isWalkin', v_is_walkin,
      'hasSignature', (length(v_clean_sig) >= 8)
    );

  elsif p_action = '簽退' then
    if found and v_existing.checked_out_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽退過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽退', 'qr_scan', v_audit_note, '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_out_at = v_now,
          checkout_source = 'qr_scan',
          checkout_hash = v_hash,
          checkout_distance_m = v_dist,
          checkout_gps_status = v_gps_status,
          checkout_signature_svg = v_clean_sig,
          is_walkin = coalesce(v_existing.is_walkin, false) or v_is_walkin,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_out_at, checkout_source, checkout_hash,
        checkout_distance_m, checkout_gps_status, checkout_signature_svg, is_walkin
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash,
        v_dist, v_gps_status, v_clean_sig, v_is_walkin
      );
    end if;
    return jsonb_build_object(
      'success', true,
      'message', trim(p_student_name) || ' 簽退成功！',
      'auditHash', v_hash,
      'distanceMeters', v_dist,
      'gpsStatus', v_gps_status,
      'isWalkin', v_is_walkin,
      'hasSignature', (length(v_clean_sig) >= 8)
    );
  end if;

  return jsonb_build_object('success', false, 'message', '不支援的操作類型');
end;
$$;

create or replace function public.submit_attendance_gps(
  p_short_code text,
  p_student_name text,
  p_company_name text default '',
  p_job_title text default '',
  p_action text default '簽到',
  p_custom_data jsonb default '{}'::jsonb,
  p_lat double precision default null,
  p_lng double precision default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'Asia/Taipei')::date;
  v_existing record;
  v_hash text;
  v_dist integer := null;
  v_gps_status text := 'off';
  v_gps_note text := '';
  v_radius integer;
begin
  select * into v_session from public.attendance_sessions where short_code = p_short_code;

  if not found or not v_session.is_active or v_now > v_session.expires_at then
    return jsonb_build_object('success', false, 'message', '此簽到網址已過期或關閉！');
  end if;

  if p_action = '簽到' and v_session.action_type = 'checkout' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽退】！');
  end if;
  if p_action = '簽退' and v_session.action_type = 'checkin' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽到】！');
  end if;

  v_radius := coalesce(v_session.gps_radius_meters, 200);
  if coalesce(v_session.gps_mode, 'off') <> 'off' and v_session.gps_lat is not null and v_session.gps_lng is not null then
    if p_lat is null or p_lng is null then
      if v_session.gps_mode = 'enforce' then
        return jsonb_build_object(
          'success', false,
          'message', '本場次強制要求現場 GPS 定位！請在瀏覽器允許「位置資訊」權限後重試，或洽現場助教協助人工補登。'
        );
      else
        v_gps_status := 'no_permission';
        v_gps_note := 'GPS未授權定位';
      end if;
    else
      v_dist := public.calculate_haversine_meters(v_session.gps_lat, v_session.gps_lng, p_lat, p_lng);
      if v_dist <= v_radius then
        v_gps_status := 'ok';
        v_gps_note := 'GPS現場(' || v_dist::text || 'm)';
      else
        if v_session.gps_mode = 'enforce' then
          return jsonb_build_object(
            'success', false,
            'message', '您目前位置距離教室約 ' || v_dist::text || ' 公尺，超出允許範圍（' || v_radius::text || ' 公尺），無法遠端簽到！若您確實在教室內但受室內訊號遮蔽影響，請洽現場助教人工補登。'
          );
        else
          v_gps_status := 'out_of_range';
          v_gps_note := 'GPS超距警示(' || v_dist::text || 'm>' || v_radius::text || 'm)';
        end if;
      end if;
    end if;
  end if;

  select * into v_existing from public.attendances
  where course_id = v_session.course_id
    and attendance_date = v_today
    and student_name = trim(p_student_name);

  if p_action = '簽到' then
    if found and v_existing.checked_in_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽到過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽到', 'qr_scan', v_gps_note, '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_in_at = v_now,
          checkin_source = 'qr_scan',
          checkin_hash = v_hash,
          checkin_distance_m = v_dist,
          checkin_gps_status = v_gps_status,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_in_at, checkin_source, checkin_hash,
        checkin_distance_m, checkin_gps_status
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash,
        v_dist, v_gps_status
      );
    end if;
    return jsonb_build_object(
      'success', true,
      'message', trim(p_student_name) || ' 簽到成功！',
      'auditHash', v_hash,
      'distanceMeters', v_dist,
      'gpsStatus', v_gps_status
    );

  elsif p_action = '簽退' then
    if found and v_existing.checked_out_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽退過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽退', 'qr_scan', v_gps_note, '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_out_at = v_now,
          checkout_source = 'qr_scan',
          checkout_hash = v_hash,
          checkout_distance_m = v_dist,
          checkout_gps_status = v_gps_status,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_out_at, checkout_source, checkout_hash,
        checkout_distance_m, checkout_gps_status
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash,
        v_dist, v_gps_status
      );
    end if;
    return jsonb_build_object(
      'success', true,
      'message', trim(p_student_name) || ' 簽退成功！',
      'auditHash', v_hash,
      'distanceMeters', v_dist,
      'gpsStatus', v_gps_status
    );
  end if;

  return jsonb_build_object('success', false, 'message', '不支援的操作類型');
end;
$$;

create or replace function public.submit_attendance(
  p_short_code text,
  p_student_name text,
  p_company_name text default '',
  p_job_title text default '',
  p_action text default '簽到',
  p_custom_data jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_session record;
  v_now timestamptz := now();
  v_today date := (v_now at time zone 'Asia/Taipei')::date;
  v_existing record;
  v_hash text;
begin
  select * into v_session from public.attendance_sessions where short_code = p_short_code;

  if not found or not v_session.is_active or v_now > v_session.expires_at then
    return jsonb_build_object('success', false, 'message', '此簽到網址已過期或關閉！');
  end if;

  if p_action = '簽到' and v_session.action_type = 'checkout' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽退】！');
  end if;
  if p_action = '簽退' and v_session.action_type = 'checkin' then
    return jsonb_build_object('success', false, 'message', '本場次僅開放【簽到】！');
  end if;

  select * into v_existing from public.attendances
  where course_id = v_session.course_id
    and attendance_date = v_today
    and student_name = trim(p_student_name);

  if p_action = '簽到' then
    if found and v_existing.checked_in_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽到過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽到', 'qr_scan', '', '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_in_at = v_now,
          checkin_source = 'qr_scan',
          checkin_hash = v_hash,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_in_at, checkin_source, checkin_hash
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash
      );
    end if;
    return jsonb_build_object('success', true, 'message', trim(p_student_name) || ' 簽到成功！', 'auditHash', v_hash);

  elsif p_action = '簽退' then
    if found and v_existing.checked_out_at is not null then
      return jsonb_build_object('success', false, 'message', '您今天已經簽退過了喔！');
    end if;

    v_hash := public.append_attendance_audit_log(
      v_session.course_id, v_today, trim(p_student_name), '簽退', 'qr_scan', '', '學員本人掃碼', v_now
    );

    if found then
      update public.attendances
      set checked_out_at = v_now,
          checkout_source = 'qr_scan',
          checkout_hash = v_hash,
          session_id = v_session.id,
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, session_id, attendance_date, student_name,
        company_name, job_title, custom_data, checked_out_at, checkout_source, checkout_hash
      ) values (
        v_session.course_id, v_session.id, v_today, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''),
        coalesce(p_custom_data, '{}'::jsonb), v_now, 'qr_scan', v_hash
      );
    end if;
    return jsonb_build_object('success', true, 'message', trim(p_student_name) || ' 簽退成功！', 'auditHash', v_hash);
  end if;

  return jsonb_build_object('success', false, 'message', '不支援的操作類型');
end;
$$;

create or replace function public.submit_manual_attendance(
  p_course_id uuid,
  p_attendance_date date,
  p_student_name text,
  p_company_name text default '',
  p_job_title text default '',
  p_action text default '簽到',
  p_manual_reason text default '',
  p_custom_data jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := (select auth.uid());
  v_course record;
  v_user_email text;
  v_now timestamptz := now();
  v_existing record;
  v_hash text;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'message', '請先登入主辦方帳號');
  end if;

  select * into v_course from public.courses where id = p_course_id and owner_id = v_uid;
  if not found then
    return jsonb_build_object('success', false, 'message', '無權限執行此課程的人工補登');
  end if;

  if length(trim(coalesce(p_manual_reason, ''))) < 2 then
    return jsonb_build_object('success', false, 'message', '政府稽核規範：人工補登必須填寫明確補登原因！');
  end if;

  select email into v_user_email from auth.users where id = v_uid;

  select * into v_existing from public.attendances
  where course_id = p_course_id
    and attendance_date = p_attendance_date
    and student_name = trim(p_student_name);

  if p_action = '簽到' then
    if found and v_existing.checked_in_at is not null then
      return jsonb_build_object('success', false, 'message', '該學員當日已有簽到紀錄，系統鎖定禁止覆蓋原始時間！');
    end if;

    v_hash := public.append_attendance_audit_log(
      p_course_id, p_attendance_date, trim(p_student_name), '簽到', 'manual',
      trim(p_manual_reason), coalesce(v_user_email, '主辦方管理員'), v_now
    );

    if found then
      update public.attendances
      set checked_in_at = v_now,
          checkin_source = 'manual',
          checkin_hash = v_hash,
          manual_reason = case when v_existing.manual_reason = '' then trim(p_manual_reason) else v_existing.manual_reason || '；' || trim(p_manual_reason) end,
          manual_by = coalesce(v_user_email, '主辦方'),
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, attendance_date, student_name, company_name, job_title, custom_data,
        checked_in_at, checkin_source, checkin_hash, manual_reason, manual_by
      ) values (
        p_course_id, p_attendance_date, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''), coalesce(p_custom_data, '{}'::jsonb),
        v_now, 'manual', v_hash, trim(p_manual_reason), coalesce(v_user_email, '主辦方')
      );
    end if;

    return jsonb_build_object('success', true, 'auditHash', v_hash);

  elsif p_action = '簽退' then
    if found and v_existing.checked_out_at is not null then
      return jsonb_build_object('success', false, 'message', '該學員當日已有簽退紀錄，系統鎖定禁止覆蓋原始時間！');
    end if;

    v_hash := public.append_attendance_audit_log(
      p_course_id, p_attendance_date, trim(p_student_name), '簽退', 'manual',
      trim(p_manual_reason), coalesce(v_user_email, '主辦方管理員'), v_now
    );

    if found then
      update public.attendances
      set checked_out_at = v_now,
          checkout_source = 'manual',
          checkout_hash = v_hash,
          manual_reason = case when v_existing.manual_reason = '' then trim(p_manual_reason) else v_existing.manual_reason || '；' || trim(p_manual_reason) end,
          manual_by = coalesce(v_user_email, '主辦方'),
          company_name = coalesce(nullif(trim(p_company_name), ''), v_existing.company_name),
          job_title = coalesce(nullif(trim(p_job_title), ''), v_existing.job_title),
          custom_data = coalesce(v_existing.custom_data, '{}'::jsonb) || coalesce(p_custom_data, '{}'::jsonb)
      where id = v_existing.id;
    else
      insert into public.attendances (
        course_id, attendance_date, student_name, company_name, job_title, custom_data,
        checked_out_at, checkout_source, checkout_hash, manual_reason, manual_by
      ) values (
        p_course_id, p_attendance_date, trim(p_student_name),
        coalesce(trim(p_company_name), ''), coalesce(trim(p_job_title), ''), coalesce(p_custom_data, '{}'::jsonb),
        v_now, 'manual', v_hash, trim(p_manual_reason), coalesce(v_user_email, '主辦方')
      );
    end if;

    return jsonb_build_object('success', true, 'auditHash', v_hash);
  end if;

  return jsonb_build_object('success', false, 'message', '不支援的操作類型');
end;
$$;

create or replace function public.submit_daily_feedback(
  p_short_code text,
  p_student_name text,
  p_feedback text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session record;
begin
  select * into v_session from public.attendance_sessions where short_code = p_short_code;
  if not found or now() > (v_session.expires_at + interval '15 minutes') then
    return jsonb_build_object('success', false, 'message', '回饋提交已逾時');
  end if;

  insert into public.daily_feedbacks (course_id, session_id, student_name, feedback)
  values (v_session.course_id, v_session.id, trim(p_student_name), coalesce(nullif(trim(p_feedback), ''), '無'));

  return jsonb_build_object('success', true);
end;
$$;

create or replace function public.get_course_for_leave(p_leave_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course record;
begin
  select name, allow_leave, leave_hour_limit, leave_fields into v_course
  from public.courses where leave_code = p_leave_code;

  if not found or not v_course.allow_leave then
    return jsonb_build_object('valid', false, 'message', '此課程目前未開放線上請假');
  end if;

  return jsonb_build_object(
    'valid', true,
    'courseName', v_course.name,
    'leaveHourLimit', v_course.leave_hour_limit,
    'leaveFields', v_course.leave_fields
  );
end;
$$;

create or replace function public.submit_leave_request(
  p_leave_code text,
  p_company text default '',
  p_name text default '',
  p_title text default '',
  p_phone text default '',
  p_email text default '',
  p_leave_date date default current_date,
  p_time_start time default '09:00',
  p_time_end time default '12:00',
  p_reason text default '',
  p_custom_data jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course record;
  v_req_hours numeric(5,2);
  v_past_hours numeric(6,2);
  v_total_hours numeric(6,2);
begin
  select * into v_course from public.courses where leave_code = p_leave_code and allow_leave = true;
  if not found then
    return jsonb_build_object('success', false, 'message', '找不到開放中的課程請假單');
  end if;

  v_req_hours := round((extract(epoch from (p_time_end - p_time_start)) / 3600.0)::numeric, 2);
  if v_req_hours <= 0 then
    return jsonb_build_object('success', false, 'message', '請假時段設定錯誤（結束時間必須晚於開始時間）。');
  end if;

  select coalesce(sum(request_hours), 0) into v_past_hours
  from public.leave_requests
  where course_id = v_course.id and student_name = trim(p_name);

  v_total_hours := v_past_hours + v_req_hours;

  insert into public.leave_requests (
    course_id, company_name, student_name, job_title, phone, email,
    leave_date, time_start, time_end, reason, custom_data, request_hours, cumulative_hours
  ) values (
    v_course.id,
    coalesce(trim(p_company), ''),
    trim(p_name),
    coalesce(trim(p_title), ''),
    coalesce(trim(p_phone), ''),
    coalesce(trim(p_email), ''),
    p_leave_date,
    p_time_start,
    p_time_end,
    coalesce(trim(p_reason), ''),
    coalesce(p_custom_data, '{}'::jsonb),
    v_req_hours,
    v_total_hours
  );

  return jsonb_build_object('success', true, 'usedHours', v_total_hours);
end;
$$;

create or replace function public.get_course_audit_verification(p_verify_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_course record;
  v_attendances jsonb;
  v_audit_logs jsonb;
  v_leaves jsonb;
begin
  select id, name, verify_code, checkin_fields, created_at into v_course
  from public.courses where verify_code = p_verify_code;

  if not found then
    return jsonb_build_object('valid', false, 'message', '查無此核銷驗證碼對應之課程紀錄');
  end if;

  select coalesce(jsonb_agg(row_to_json(a.*) order by a.attendance_date asc, a.created_at asc), '[]'::jsonb)
  into v_attendances
  from (
    select attendance_date, student_name, company_name, job_title, custom_data,
           checked_in_at, checked_out_at, checkin_source, checkout_source,
           checkin_distance_m, checkin_gps_status, checkout_distance_m, checkout_gps_status,
           checkin_signature_svg, checkout_signature_svg, is_walkin,
           manual_reason, manual_by, checkin_hash, checkout_hash, created_at
    from public.attendances
    where course_id = v_course.id
  ) a;

  select coalesce(jsonb_agg(row_to_json(l.*) order by l.seq_no asc), '[]'::jsonb)
  into v_audit_logs
  from (
    select course_id, seq_no, attendance_date, student_name, action,
           record_source, manual_reason, operator_name, recorded_at, prev_hash, audit_hash
    from public.attendance_audit_logs
    where course_id = v_course.id
  ) l;

  select coalesce(jsonb_agg(row_to_json(lv.*) order by lv.leave_date asc, lv.created_at asc), '[]'::jsonb)
  into v_leaves
  from (
    select student_name, leave_date, time_start, time_end, request_hours, cumulative_hours, created_at
    from public.leave_requests
    where course_id = v_course.id
  ) lv;

  return jsonb_build_object(
    'valid', true,
    'courseId', v_course.id,
    'courseName', v_course.name,
    'verifyCode', v_course.verify_code,
    'checkinFields', v_course.checkin_fields,
    'serverVerifiedAt', now(),
    'attendances', v_attendances,
    'auditLogs', v_audit_logs,
    'leaveSummaries', v_leaves
  );
end;
$$;

-- 嚴格最小權限授權（Revoke PUBLIC 再明確開放指定角色）
revoke all on function public.submit_manual_attendance(uuid, date, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.submit_manual_attendance(uuid, date, text, text, text, text, text, jsonb) to authenticated;

grant execute on function public.get_session_info(text) to anon, authenticated;
grant execute on function public.submit_attendance(text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.submit_attendance_gps(text, text, text, text, text, jsonb, double precision, double precision) to anon, authenticated;
grant execute on function public.submit_attendance_full(text, text, text, text, text, jsonb, double precision, double precision, text) to anon, authenticated;
grant execute on function public.submit_daily_feedback(text, text, text) to anon, authenticated;
grant execute on function public.get_course_for_leave(text) to anon, authenticated;
grant execute on function public.submit_leave_request(text, text, text, text, text, text, date, time, time, text, jsonb) to anon, authenticated;
grant execute on function public.get_course_audit_verification(text) to anon, authenticated;
