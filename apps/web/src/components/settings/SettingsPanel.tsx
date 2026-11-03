"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { GazeCalibrationSettings } from "@/components/settings/GazeCalibrationSettings";
import { ResumeSettings } from "@/components/settings/ResumeSettings";
import { SettingsCard } from "@/components/settings/SettingsCard";
import { INTERVIEW_TYPES, type InterviewTypeId } from "@/lib/interviewTypes";
import { saveProfile, type Profile } from "@/lib/profile";
import type { Resume } from "@/lib/resume";
import { createClient } from "@/lib/supabase/client";

type SettingsPanelProps = {
  userId: string;
  email: string | null;
  profile: Profile;
  resumes: Resume[];
};

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string };

function errorMessage(e: unknown, fallback: string) {
  return e instanceof Error && e.message ? e.message : fallback;
}

// Keep INTERVIEW_TYPES order so the list reads the same everywhere.
function sortTypes(types: InterviewTypeId[]) {
  return INTERVIEW_TYPES.map((t) => t.id).filter((id) => types.includes(id));
}

export function SettingsPanel({
  userId,
  email,
  profile,
  resumes,
}: SettingsPanelProps) {
  const router = useRouter();

  const [savedName, setSavedName] = useState(profile.displayName ?? "");
  const [name, setName] = useState(savedName);
  const [nameState, setNameState] = useState<SaveState>({ kind: "idle" });

  const [savedTypes, setSavedTypes] = useState(profile.interviewTypes);
  const [types, setTypes] = useState(profile.interviewTypes);
  const [typesState, setTypesState] = useState<SaveState>({ kind: "idle" });

  const [cameraOnStart, setCameraOnStart] = useState(profile.cameraOnStart);
  const [showEyeContact, setShowEyeContact] = useState(profile.showEyeContact);
  const [prefsError, setPrefsError] = useState<string | null>(null);

  const typesDirty =
    sortTypes(types).join() !== sortTypes(savedTypes).join();

  async function save(changes: Partial<Profile>) {
    await saveProfile(createClient(), userId, changes);
    // Re-render server components (e.g. the greeting on /start) with the new values.
    router.refresh();
  }

  async function handleNameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setNameState({ kind: "saving" });
    try {
      await save({ displayName: trimmed });
      setSavedName(trimmed);
      setName(trimmed);
      setNameState({ kind: "saved" });
    } catch (e) {
      setNameState({
        kind: "error",
        message: errorMessage(e, "Couldn't save your name."),
      });
    }
  }

  async function saveTypes(next: InterviewTypeId[]) {
    const sorted = sortTypes(next);
    setTypesState({ kind: "saving" });
    try {
      await save({ interviewTypes: sorted });
      setSavedTypes(sorted);
      setTypes(sorted);
      setTypesState({ kind: "saved" });
    } catch (e) {
      setTypesState({
        kind: "error",
        message: errorMessage(e, "Couldn't save your interview types."),
      });
    }
  }

  function toggleType(id: InterviewTypeId) {
    setTypesState({ kind: "idle" });
    setTypes((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  }

  async function savePreference(
    changes: Pick<Partial<Profile>, "cameraOnStart" | "showEyeContact">,
  ) {
    setPrefsError(null);
    // Flip the switch right away and undo it if the save fails.
    const previous = { cameraOnStart, showEyeContact };
    if (changes.cameraOnStart !== undefined)
      setCameraOnStart(changes.cameraOnStart);
    if (changes.showEyeContact !== undefined)
      setShowEyeContact(changes.showEyeContact);
    try {
      await save(changes);
    } catch (e) {
      setCameraOnStart(previous.cameraOnStart);
      setShowEyeContact(previous.showEyeContact);
      setPrefsError(errorMessage(e, "Couldn't save that setting."));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsCard title="Profile" description="How we greet you in the app.">
        <form onSubmit={handleNameSubmit} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Name
            <input
              type="text"
              required
              maxLength={80}
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameState({ kind: "idle" });
              }}
              className="rounded-lg bg-zinc-800 px-3 py-2 ring-1 ring-white/10 outline-none focus:ring-indigo-400"
            />
          </label>
          <SaveRow
            state={nameState}
            disabled={!name.trim() || name.trim() === savedName}
          />
        </form>
      </SettingsCard>

      <ResumeSettings
        userId={userId}
        initialResumes={resumes}
        interviewTypes={savedTypes}
        onAddInterviewType={(type) => saveTypes([...savedTypes, type])}
      />

      <SettingsCard
        title="Interview types"
        description="Pick the interviews you want to practice. They show up as quick starts on your home page."
      >
        <div className="flex flex-wrap gap-2">
          {INTERVIEW_TYPES.map((option) => {
            const selected = types.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleType(option.id)}
                className={`rounded-full px-3 py-1.5 text-sm ring-1 transition ${
                  selected
                    ? "bg-indigo-500/20 text-indigo-100 ring-indigo-400/60"
                    : "bg-zinc-800 text-zinc-300 ring-white/10 hover:bg-zinc-700"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <div className="mt-4">
          <SaveRow
            state={typesState}
            disabled={!typesDirty}
            onClick={() => saveTypes(types)}
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title="Practice preferences"
        description="These apply each time you start an interview."
      >
        <div className="flex flex-col gap-4">
          <Toggle
            label="Turn on my camera when an interview starts"
            description="You can still switch it off during the interview."
            checked={cameraOnStart}
            onChange={(checked) => savePreference({ cameraOnStart: checked })}
          />
          <Toggle
            label="Show eye contact feedback"
            description="After each answer, see how often you looked at the camera. Needs the camera on."
            checked={showEyeContact}
            onChange={(checked) => savePreference({ showEyeContact: checked })}
          />
        </div>
        {prefsError && (
          <p className="mt-3 text-sm text-red-400" role="alert">
            {prefsError}
          </p>
        )}
      </SettingsCard>

      <GazeCalibrationSettings
        initialCalibration={profile.gazeCalibration}
        onSave={(gazeCalibration) => save({ gazeCalibration })}
      />

      <AccountSettings email={email} />
    </div>
  );
}

function AccountSettings({ email }: { email: string | null }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, setState] = useState<SaveState>({ kind: "idle" });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) {
      setState({ kind: "error", message: "The passwords don't match." });
      return;
    }
    setState({ kind: "saving" });
    const { error } = await createClient().auth.updateUser({ password });
    if (error) {
      setState({ kind: "error", message: error.message });
      return;
    }
    setPassword("");
    setConfirm("");
    setState({ kind: "saved" });
  }

  return (
    <SettingsCard title="Account">
      {email && (
        <p className="text-sm">
          <span className="text-zinc-400">Signed in as </span>
          {email}
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
        <p className="text-sm font-medium">Change password</p>
        <label className="flex flex-col gap-1 text-sm">
          New password
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setState({ kind: "idle" });
            }}
            className="rounded-lg bg-zinc-800 px-3 py-2 ring-1 ring-white/10 outline-none focus:ring-indigo-400"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Confirm new password
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setState({ kind: "idle" });
            }}
            className="rounded-lg bg-zinc-800 px-3 py-2 ring-1 ring-white/10 outline-none focus:ring-indigo-400"
          />
        </label>
        <SaveRow
          state={state}
          disabled={!password || !confirm}
          label="Update password"
          savedLabel="Password updated."
        />
      </form>
    </SettingsCard>
  );
}

/** Save button plus its status message. Submits the surrounding form unless `onClick` is given. */
function SaveRow({
  state,
  disabled,
  onClick,
  label = "Save",
  savedLabel = "Saved.",
}: {
  state: SaveState;
  disabled: boolean;
  onClick?: () => void;
  label?: string;
  savedLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type={onClick ? "button" : "submit"}
        onClick={onClick}
        disabled={disabled || state.kind === "saving"}
        className="rounded-full bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {state.kind === "saving" ? "Saving..." : label}
      </button>
      {state.kind === "saved" && (
        <span className="text-sm text-emerald-400">{savedLabel}</span>
      )}
      {state.kind === "error" && (
        <span className="text-sm text-red-400" role="alert">
          {state.message}
        </span>
      )}
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block text-sm">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs text-zinc-400">
            {description}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${
          checked ? "bg-indigo-500" : "bg-zinc-700"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition ${
            checked ? "translate-x-5" : ""
          }`}
        />
      </button>
    </label>
  );
}
