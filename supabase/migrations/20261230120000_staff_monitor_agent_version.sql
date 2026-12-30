-- Records which GG Work Monitor version is installed on each computer.
alter table public.staff_monitor_devices
  add column if not exists agent_version integer;
