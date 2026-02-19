export type Note = {
  id: string;
  userId: string;
  content: string;
  title: string;
  updatedAt: string;
  createdAt: string;
  isTitleManual: boolean;
};

export type NoteRow = {
  id: string;
  user_id: string;
  content: string;
  title: string;
  updated_at: string;
  created_at: string;
  is_title_manual: boolean;
};

export function formatDate(timestamp?: string | number | null): string {
  if (!timestamp) return "Not saved yet";
  const date = new Date(timestamp);
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function titleFromContent(content: string): string {
  const firstLine = content.split(/\n/)[0].trim();
  return firstLine || "Untitled note";
}

export function previewFromContent(content: string): string {
  return content.replace(/\s+/g, " ").trim().slice(0, 90) || "No content";
}

export function createNote(userId: string): Note {
  const id = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const now = new Date().toISOString();

  return {
    id,
    userId,
    content: "",
    title: "Untitled note",
    updatedAt: now,
    createdAt: now,
    isTitleManual: false,
  };
}

export function noteFromRow(row: NoteRow): Note {
  return {
    id: row.id,
    userId: row.user_id,
    content: row.content ?? "",
    title: row.title ?? "Untitled note",
    updatedAt: row.updated_at,
    createdAt: row.created_at,
    isTitleManual: Boolean(row.is_title_manual),
  };
}

export function noteToRow(note: Note): NoteRow {
  return {
    id: note.id,
    user_id: note.userId,
    content: note.content,
    title: note.title,
    updated_at: note.updatedAt,
    created_at: note.createdAt,
    is_title_manual: note.isTitleManual,
  };
}

export function noteEpoch(note: Note): number {
  const value = Date.parse(note.updatedAt || note.createdAt || "");
  return Number.isNaN(value) ? 0 : value;
}
