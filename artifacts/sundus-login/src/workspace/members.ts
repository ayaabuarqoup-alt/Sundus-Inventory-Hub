import type { State } from "./workflow";

export type MemberStatus = "active" | "inactive" | "pending";
export type Member = {
  id: string;
  name: readonly string[];
  role:
    "online_agent" | "online_lead" | "owner" | "store_manager" | "store_staff";
  store?: number;
  team: string;
  status: MemberStatus;
  previousStatus?: "active" | "pending";
  method: "email" | "phone";
  email: string;
  phone: string;
  notes: string;
  added: number;
  addedBy: string;
  token?: string;
};
export type MemberFields = Pick<
  Member,
  "method" | "email" | "phone" | "notes"
> & { name: string };
export type MemberAction =
  "agent_added" | "agent_updated" | "agent_deactivated" | "agent_reactivated";
export type MemberCommand =
  | {
      kind: "member";
      action: "agent_added";
      actor: string;
      token: string;
      fields: MemberFields;
    }
  | {
      kind: "member";
      action: "agent_updated";
      actor: string;
      id: string;
      fields: MemberFields;
    }
  | {
      kind: "member";
      action: "agent_deactivated" | "agent_reactivated";
      actor: string;
      id: string;
      reason?: string;
    };
export const memberActionNames: Record<MemberAction, [string, string]> = {
  agent_added: ["Online Agent added", "إضافة موظف أونلاين"],
  agent_updated: ["Agent details updated", "تحديث بيانات الموظف"],
  agent_deactivated: ["Agent deactivated", "تعطيل الموظف"],
  agent_reactivated: ["Agent reactivated", "إعادة تفعيل الموظف"],
};
export const memberErrors: Record<string, [string, string]> = {
  permission: ["You cannot manage this account.", "لا يمكنك إدارة هذا الحساب."],
  name: ["Enter a full name.", "أدخل الاسم الكامل."],
  email: ["Enter a valid email address.", "أدخل بريداً إلكترونياً صالحاً."],
  phone: [
    "Enter a valid phone number (7–15 digits).",
    "أدخل رقم هاتف صالحاً (٧–١٥ رقماً).",
  ],
  duplicate: [
    "This contact is already in your team.",
    "وسيلة الاتصال موجودة في فريقك بالفعل.",
  ],
  transition: [
    "The account status has changed. Review and retry.",
    "تغيرت حالة الحساب. راجع وحاول مجدداً.",
  ],
  offline: [
    "Reconnect before saving changes.",
    "أعد الاتصال قبل حفظ التغييرات.",
  ],
};
export function seedMembers(now: number): Member[] {
  return [
    [
      "agent-lina",
      "Lina Nasser · fictional",
      "لينا ناصر · وهمية",
      "online_agent",
      "active",
    ],
    [
      "agent-omar",
      "Omar Khalil · fictional",
      "عمر خليل · وهمي",
      "online_agent",
      "active",
    ],
    [
      "lead-dalia",
      "Dalia Salim · fictional",
      "داليا سليم · وهمية",
      "online_lead",
      "active",
    ],
    [
      "agent-nour",
      "Nour · fictional",
      "نور · وهمية",
      "online_agent",
      "inactive",
    ],
    [
      "agent-rami",
      "Rami · fictional",
      "رامي · وهمي",
      "online_agent",
      "pending",
    ],
    [
      "owner-salma",
      "Salma Haddad · fictional",
      "سلمى حداد · وهمية",
      "owner",
      "active",
    ],
    [
      "owner-karim",
      "Karim Haddad · fictional",
      "كريم حداد · وهمي",
      "owner",
      "active",
    ],
    [
      "store-hala",
      "Hala Mansour · fictional",
      "هالة منصور · وهمية",
      "store_manager",
      "active",
    ],
    [
      "store-sami",
      "Sami Farah · fictional",
      "سامي فرح · وهمي",
      "store_staff",
      "active",
    ],
    [
      "branch-manager-1",
      "Rana Masri · fictional",
      "رنا المصري · وهمية",
      "store_manager",
      "active",
    ],
    [
      "branch-staff-1",
      "Tareq Salim · fictional",
      "طارق سليم · وهمي",
      "store_staff",
      "active",
    ],
    [
      "branch-manager-2",
      "Nadia Jaber · fictional",
      "نادية جابر · وهمية",
      "store_manager",
      "active",
    ],
    [
      "branch-staff-2",
      "Fadi Issa · fictional",
      "فادي عيسى · وهمي",
      "store_staff",
      "active",
    ],
    [
      "branch-manager-3",
      "Mira Khalil · fictional",
      "ميرا خليل · وهمية",
      "store_manager",
      "active",
    ],
    [
      "branch-staff-3",
      "Rami Saleh · fictional",
      "رامي صالح · وهمي",
      "store_staff",
      "active",
    ],
  ].map(([id, en, ar, role, status]) => ({
    id,
    name: [en, ar],
    role: role as Member["role"],
    status: status as MemberStatus,
    team: role.startsWith("store_") ? "" : "online-a",
    store: role.startsWith("store_")
      ? id.startsWith("branch-")
        ? Number(id.split("-").at(-1))
        : 0
      : undefined,
    method: "email",
    email: `${id}@example.invalid`,
    phone: "",
    notes: "",
    added: now - 7 * 86400000,
    addedBy: "lead-dalia",
    previousStatus: "active",
  }));
}
export const membersFor = (state: State) => state.members ?? seedMembers(0);
export const activeActors = (members: Member[]) =>
  members.filter((m) => m.status === "active");
export const isLead = (members: Member[], actor: string) =>
  members.some(
    (m) => m.id === actor && m.role === "online_lead" && m.status === "active",
  );
export const safeScreen = (screen: string, members: Member[], actor: string) =>
  ["management", "activity"].includes(screen) && !isLead(members, actor)
    ? "stock"
    : screen;
export function validateMember(f: MemberFields): string | undefined {
  if (!f.name.trim()) return "name";
  if (!["email", "phone"].includes(f.method)) return "email";
  if (
    (f.method === "email" || f.email.trim()) &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())
  )
    return "email";
  if (
    (f.method === "phone" || f.phone.trim()) &&
    (!/^\+?[\d ()-]+$/.test(f.phone.trim()) ||
      !/^\d{7,15}$/.test(f.phone.replace(/\D/g, "")))
  )
    return "phone";
  return undefined;
}
export function manageMember(
  state: State,
  c: MemberCommand,
  now: number,
): { state: State; error?: string } {
  const members = membersFor(state);
  const lead = members.find((m) => m.id === c.actor);
  if (!lead || !isLead(members, c.actor)) return { state, error: "permission" };
  const target = "id" in c ? members.find((m) => m.id === c.id) : undefined;
  if (
    c.action !== "agent_added" &&
    (!target ||
      target.id === c.actor ||
      target.role !== "online_agent" ||
      target.team !== lead.team)
  )
    return { state, error: "permission" };
  if (c.action === "agent_added" && members.some((m) => m.token === c.token)) {
    return members.some((m) => m.token === c.token && m.addedBy === c.actor)
      ? { state }
      : { state, error: "permission" };
  }
  let next: Member;
  if ("fields" in c) {
    const error = validateMember(c.fields);
    if (error) return { state, error };
    const f = c.fields;
    if (
      members.some(
        (m) =>
          m.team === lead.team &&
          m.id !== target?.id &&
          ((f.email.trim() &&
            m.email.toLowerCase() === f.email.trim().toLowerCase()) ||
            (f.phone.trim() &&
              m.phone.replace(/\D/g, "") === f.phone.replace(/\D/g, ""))),
      )
    )
      return { state, error: "duplicate" };
    const basics = {
      name: [f.name.trim(), f.name.trim()],
      method: f.method,
      email: f.email.trim(),
      phone: f.phone.trim(),
      notes: f.notes.trim(),
    };
    next = target
      ? { ...target, ...basics }
      : {
          ...basics,
          id: `member-${now}-${members.length}`,
          role: "online_agent",
          team: lead.team,
          status: "pending",
          added: now,
          addedBy: c.actor,
          token: c.action === "agent_added" ? c.token : undefined,
        };
  } else {
    if (
      !target ||
      (c.action === "agent_deactivated"
        ? target.status === "inactive"
        : target.status !== "inactive")
    )
      return { state, error: "transition" };
    next =
      c.action === "agent_deactivated"
        ? {
            ...target,
            status: "inactive",
            previousStatus: target.status as "active" | "pending",
          }
        : { ...target, status: target.previousStatus ?? "pending" };
  }
  return {
    state: {
      ...state,
      members: target
        ? members.map((m) => (m.id === next.id ? next : m))
        : [...members, next],
      activities: [
        ...state.activities,
        {
          id: `event-${state.activities.length + 1}`,
          ref: next.id,
          action: c.action,
          user: c.actor,
          time: now,
          actorName: [...lead.name],
          affectedName: [...next.name],
          description: memberActionNames[c.action],
          actorRole: lead.role,
          before: target ?? null,
          after: next,
          store: next.store,
          reason: "reason" in c ? c.reason?.trim() : undefined,
        },
      ],
    },
  };
}
