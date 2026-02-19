import React from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabaseClient";
import {
  createNote,
  formatDate,
  noteEpoch,
  noteFromRow,
  noteToRow,
  previewFromContent,
  titleFromContent,
  type Note,
  type NoteRow,
} from "./utils";

export default function App() {
  const [session, setSession] = React.useState<Session | null>(null);
  const [notes, setNotes] = React.useState<Note[]>([]);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [isLoadingNotes, setIsLoadingNotes] = React.useState(false);
  const [syncError, setSyncError] = React.useState<string | null>(null);
  const [authMode, setAuthMode] = React.useState<"signin" | "signup">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [authError, setAuthError] = React.useState<string | null>(null);
  const [authMessage, setAuthMessage] = React.useState<string | null>(null);
  const saveTimerRef = React.useRef<number | null>(null);

  const magicLinkRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  React.useEffect(() => {
    if (!session?.user) {
      setNotes([]);
      setActiveId(null);
      return;
    }

    void fetchNotes(session.user.id);
  }, [session]);

  const activeNote = notes.find((note) => note.id === activeId) || null;

  async function fetchNotes(userId: string) {
    setIsLoadingNotes(true);
    setSyncError(null);

    const { data, error } = await supabase
      .from("notes")
      .select("id, user_id, title, content, updated_at, created_at, is_title_manual")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });

    if (error) {
      setSyncError(error.message);
      setIsLoadingNotes(false);
      return;
    }

    const nextNotes = (data ?? []).map((row) => noteFromRow(row as NoteRow));
    setNotes(nextNotes);
    setActiveId(nextNotes[0]?.id ?? null);
    setIsLoadingNotes(false);
  }

  async function upsertNote(note: Note) {
    if (!session?.user) return;
    setSyncError(null);

    const { error } = await supabase.from("notes").upsert(noteToRow(note), {
      onConflict: "id",
    });

    if (error) {
      setSyncError(error.message);
    }
  }

  async function deleteNote(noteId: string) {
    if (!session?.user) return;
    setSyncError(null);

    const { error } = await supabase
      .from("notes")
      .delete()
      .eq("id", noteId)
      .eq("user_id", session.user.id);

    if (error) {
      setSyncError(error.message);
    }
  }

  function handleNewNote() {
    if (!session?.user) return;
    const note = createNote(session.user.id);
    setNotes((prev) => [note, ...prev]);
    setActiveId(note.id);
    void upsertNote(note);
  }

  function handleDeleteNote() {
    if (!activeId) return;
    const confirmed = window.confirm("Delete this note?");
    if (!confirmed) return;

    setNotes((prev) => {
      const nextNotes = prev.filter((note) => note.id !== activeId);
      setActiveId(nextNotes[0]?.id ?? null);
      return nextNotes;
    });

    void deleteNote(activeId);
  }

  function handleContentChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    if (!activeId) return;
    const value = event.target.value;
    let updatedNote: Note | null = null;

    setNotes((prev) => {
      const nextNotes = prev.map((note) => {
        if (note.id !== activeId) return note;
        const nextTitle = note.isTitleManual ? note.title : titleFromContent(value);
        const nextNote = {
          ...note,
          content: value,
          title: nextTitle,
          updatedAt: new Date().toISOString(),
        };
        updatedNote = nextNote;
        return nextNote;
      });

      nextNotes.sort((a, b) => noteEpoch(b) - noteEpoch(a));
      return nextNotes;
    });

    if (updatedNote) {
      scheduleSave(updatedNote);
    }
  }

  function handleTitleChange(event: React.ChangeEvent<HTMLInputElement>) {
    if (!activeId) return;
    const value = event.target.value;
    let updatedNote: Note | null = null;

    setNotes((prev) => {
      const nextNotes = prev.map((note) => {
        if (note.id !== activeId) return note;
        const trimmed = value.trim();
        const isManual = trimmed.length > 0;

        const nextNote = {
          ...note,
          title: isManual ? value : titleFromContent(note.content),
          isTitleManual: isManual,
          updatedAt: new Date().toISOString(),
        };
        updatedNote = nextNote;
        return nextNote;
      });

      nextNotes.sort((a, b) => noteEpoch(b) - noteEpoch(a));
      return nextNotes;
    });

    if (updatedNote) {
      scheduleSave(updatedNote);
    }
  }

  function scheduleSave(note: Note) {
    if (!session?.user) return;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void upsertNote(note);
    }, 300);
  }

  async function handleAuthSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    setAuthMessage(null);

    if (authMode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setAuthError(error.message);
      }
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      setAuthError(error.message);
      return;
    }

    if (!data.session) {
      setAuthMessage("Check your email to confirm your account before signing in.");
    }
  }

  async function handleMagicLink() {
    if (!email) {
      setAuthError("Enter an email so we know where to send the magic link.");
      return;
    }
    setAuthError(null);
    setAuthMessage(null);

    if (magicLinkRef.current) {
      window.clearTimeout(magicLinkRef.current);
    }

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${window.location.origin}`,
      },
    });

    if (error) {
      setAuthError(error.message);
      return;
    }

    setAuthMessage("Magic link sent. Check your inbox to sign in instantly.");
    magicLinkRef.current = window.setTimeout(() => setAuthMessage(null), 10000);
  }

  async function handlePasswordReset() {
    if (!email) {
      setAuthError("Enter an email before requesting a password reset.");
      return;
    }
    setAuthError(null);
    setAuthMessage(null);

    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) {
      setAuthError(error.message);
      return;
    }

    setAuthMessage("Password reset instructions sent. Check your email to continue.");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  if (!session) {
    return (
      <main className="app auth">
        <section className="panel auth-panel">
          <div className="brand">
            <h1>EasyNotes</h1>
            <p>Sign in to sync notes across devices.</p>
          </div>
          <form className="auth-form" onSubmit={handleAuthSubmit}>
            <label className="auth-field">
              <span>Email</span>
              <input
                className="auth-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                required
              />
            </label>
            <label className="auth-field">
              <span>Password</span>
              <input
                className="auth-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimum 6 characters"
                required
              />
            </label>
            {authError ? <div className="auth-error">{authError}</div> : null}
            {authMessage ? <div className="auth-note">{authMessage}</div> : null}
            <div className="auth-actions">
              <button className="primary" type="submit">
                {authMode === "signin" ? "Sign in" : "Create account"}
              </button>
              <button
                type="button"
                className="ghost"
                onClick={() =>
                  setAuthMode((mode) => (mode === "signin" ? "signup" : "signin"))
                }
              >
                {authMode === "signin" ? "Need an account?" : "Have an account?"}
              </button>
            </div>
            <div className="auth-magic">
              <button type="button" className="ghost" onClick={handleMagicLink}>
                Send magic link
              </button>
              <button type="button" className="ghost" onClick={handlePasswordReset}>
                Reset password
              </button>
            </div>
          </form>
          <p className="auth-footnote">
            We use Supabase Auth. Your notes sync when you sign in.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="app">
      <section className="panel sidebar">
        <div className="brand">
          <h1>EasyNotes</h1>
          <p>Quick notes, clean layout.</p>
        </div>
        <div className="toolbar">
          <button type="button" className="primary" onClick={handleNewNote}>
            New note
          </button>
          <button
            type="button"
            className="ghost"
            onClick={handleDeleteNote}
            disabled={!activeId}
          >
            Delete
          </button>
          <button type="button" className="ghost" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
        <div className="note-count">
          {notes.length} {notes.length === 1 ? "note" : "notes"}
        </div>
        {syncError ? <div className="sync-error">{syncError}</div> : null}
        <ul className="note-list">
          {notes.map((note) => {
            const isActive = note.id === activeId;
            return (
              <li key={note.id}>
                <button
                  type="button"
                  className={`note-item${isActive ? " active" : ""}`}
                  onClick={() => setActiveId(note.id)}
                >
                  <h4>{note.title}</h4>
                  <p>{previewFromContent(note.content)}</p>
                  <time>{formatDate(note.updatedAt)}</time>
                </button>
              </li>
            );
          })}
        </ul>
        {isLoadingNotes ? (
          <div className="empty-list">Loading notes...</div>
        ) : notes.length === 0 ? (
          <div className="empty-list">No notes yet. Create your first note to get started.</div>
        ) : null}
      </section>
      <section className="panel editor">
        <header className="editor-header">
          {activeNote ? (
            <input
              className="note-title-input"
              type="text"
              value={activeNote.title}
              onChange={handleTitleChange}
              placeholder="Untitled note"
              aria-label="Note title"
            />
          ) : (
            <h2 className="note-title">Select or create a note</h2>
          )}
          <div className="note-meta">
            {activeNote
              ? `Last updated ${formatDate(activeNote.updatedAt)}`
              : "Your notes stay in this browser."}
          </div>
        </header>
        {!activeNote ? (
          <div className="empty-state">
            Start a new note or pick one from the list. Everything saves automatically.
          </div>
        ) : null}
        <textarea
          placeholder="Start typing..."
          value={activeNote ? activeNote.content : ""}
          onChange={handleContentChange}
          disabled={!activeNote}
        />
      </section>
    </main>
  );
}
