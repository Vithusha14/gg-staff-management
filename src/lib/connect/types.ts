export type ConnectPerson = {
  id: string;
  name: string;
  username?: string | null;
  positionCode: string | null;
  department: string | null;
  jobTitle: string | null;
  role: string;
};

export type ConnectChannel = {
  id: string;
  kind: "channel" | "dm" | "group" | "student";
  visibility: "public" | "private" | "announcement";
  slug: string | null;
  name: string | null;
  description: string | null;
  unread: number;
  peerId: string | null;
  memberRole: "member" | "admin" | null;
  leadId?: string | null;
  desk?: StudentDesk | null;
  contactIds?: string[];
};

export type StudentDesk = "counsellor" | "hr" | "admin";

export const STUDENT_DESK_LABELS: Record<StudentDesk, string> = {
  counsellor: "Counsellor",
  hr: "HR",
  admin: "Admin",
};

export type ConnectStudentDesk = {
  desk: StudentDesk;
  channelId: string | null;
  contactIds: string[];
};

export type ConnectStudent = {
  leadId: string;
  userId: string | null;
  name: string;
  channelId: string | null;
  assignedTo?: string | null;
  desk?: StudentDesk;
  desks?: ConnectStudentDesk[];
};

/** Opens a student conversation, using the single counsellor chat before desks are installed. */
export function studentChannelRpc(leadId: string, desk?: StudentDesk | null) {
  return desk
    ? { name: "chat_open_student_desk", args: { lead_id: leadId, desk } }
    : { name: "chat_open_student_channel", args: { lead_id: leadId } };
}

export const TEAM_FALLBACK_NAME = "Global Guidance team";

export type ConnectTeamMember = { userId: string; role: "member" | "leader" };

export type ConnectTeam = {
  id: string;
  name: string;
  description: string | null;
  departmentLabel: string | null;
  channelId: string | null;
  members: ConnectTeamMember[];
};

export type ConnectPresence = { userId: string; lastSeenAt: string };

export type ConnectCallParticipant = {
  userId: string;
  state: string;
  joinedAt?: string | null;
  leftAt?: string | null;
};

export type ConnectCall = {
  id: string;
  channelId: string;
  kind: "audio" | "video" | "meeting";
  status: "ringing" | "active" | "ended" | "missed" | "declined";
  startedBy: string;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
  participants: ConnectCallParticipant[];
  title?: string | null;
  notes?: string | null;
  recordingMs?: number;
};

export type ConnectReaction = { emoji: string; userId: string };

export type ConnectAttachment = { id: string; name: string; mime: string | null; path: string };

export type ConnectMessage = {
  id: string;
  channelId: string;
  senderId: string;
  body: string;
  replyTo: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  reactions: ConnectReaction[];
  attachments: ConnectAttachment[];
};

export type ConnectDetail = {
  members: { userId: string; role: "member" | "admin" }[];
  pins: { id: string; body: string; senderId: string; createdAt: string }[];
};

export type ConnectBootstrap = {
  people: ConnectPerson[];
  channels: ConnectChannel[];
  students: ConnectStudent[];
  teams: ConnectTeam[];
  presence: ConnectPresence[];
  calls: ConnectCall[];
};

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function parseBootstrap(value: unknown): ConnectBootstrap {
  const row = (value ?? {}) as Record<string, unknown>;
  return {
    people: asArray<ConnectPerson>(row.people).map((person) => ({
      ...person,
      username: person.username ?? null,
      positionCode: person.positionCode ?? null,
      department: person.department ?? null,
      jobTitle: person.jobTitle ?? null,
      role: person.role ?? "",
    })),
    channels: asArray<ConnectChannel>(row.channels).map((channel) => ({
      ...channel,
      unread: Number(channel.unread ?? 0),
    })),
    students: asArray<ConnectStudent>(row.students),
    teams: asArray<ConnectTeam>(row.teams).map((team) => ({
      ...team,
      members: asArray<ConnectTeamMember>(team.members),
    })),
    presence: asArray<ConnectPresence>(row.presence),
    calls: asArray<ConnectCall>(row.calls).map((call) => ({
      ...call,
      participants: asArray<ConnectCallParticipant>(call.participants),
    })),
  };
}

export function parseMessages(value: unknown): ConnectMessage[] {
  return asArray<ConnectMessage>(value).map((message) => ({
    ...message,
    senderId: message.senderId ?? "",
    reactions: asArray<ConnectReaction>(message.reactions),
    attachments: asArray<ConnectAttachment>(message.attachments),
  }));
}

export function parseDetail(value: unknown): ConnectDetail {
  const row = (value ?? {}) as Record<string, unknown>;
  return {
    members: asArray<ConnectDetail["members"][number]>(row.members),
    pins: asArray<ConnectDetail["pins"][number]>(row.pins),
  };
}

export function connectNames(boot: ConnectBootstrap | null): Record<string, string> {
  const names: Record<string, string> = {};
  for (const person of boot?.people ?? []) names[person.id] = person.name;
  for (const student of boot?.students ?? []) {
    if (student.userId && !names[student.userId]) names[student.userId] = student.name;
  }
  return names;
}
