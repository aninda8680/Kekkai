"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { updateProject, deleteProject } from "@/app/actions";
import { CopyCliButton } from "@/components/CopyCliButton";

interface ProjectData {
  id: string;
  name: string;
  slug: string;
  createdAt?: string;
  ownerId?: string;
  myRole?: string;
}

export function ProjectSettingsClient({
  project,
}: {
  project: ProjectData;
}) {
  const router = useRouter();
  const [name, setName] = useState(project.name);
  const [slug, setSlug] = useState(project.slug);
  const [isUpdating, setIsUpdating] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  // Danger zone state
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isOwner = !project.myRole || project.myRole === "OWNER";

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setIsUpdating(true);

    try {
      const res = await updateProject(project.id, {
        name: name.trim(),
        slug: slug.trim().toLowerCase(),
      });

      if (res.error) {
        setMessage({ text: res.error, type: "error" });
      } else {
        setMessage({ text: "Project vault updated successfully", type: "success" });
        router.refresh();
      }
    } catch {
      setMessage({ text: "Failed to update project settings", type: "error" });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);

    if (deleteConfirmation.trim() !== project.name.trim()) {
      setDeleteError(`Please type "${project.name}" exactly to confirm deletion.`);
      return;
    }

    setIsDeleting(true);
    try {
      const res = await deleteProject(project.id);
      if (res.error) {
        setDeleteError(res.error);
        setIsDeleting(false);
      } else {
        router.push("/dashboard");
      }
    } catch {
      setDeleteError("Failed to delete project vault");
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* General Information & Renaming */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-5 md:p-6 space-y-4">
        <h2 className="font-semibold text-sm text-[var(--d-text)] pb-2.5 border-b border-[var(--d-border)]">
          General settings
        </h2>

        {message && (
          <div
            className={`p-3 text-xs font-mono rounded-md flex items-center gap-2 ${
              message.type === "success"
                ? "bg-[var(--d-accent-soft)] border border-[var(--d-accent-border)] text-[var(--d-accent)]"
                : "bg-red-500/10 border border-red-500/30 text-red-400"
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">
                Vault name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isOwner}
                required
                className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono text-[var(--d-text)] focus:outline-none focus:border-[var(--d-accent)] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">
                Vault slug
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                disabled={!isOwner}
                required
                className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono text-[var(--d-text)] focus:outline-none focus:border-[var(--d-accent)] disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-[var(--d-muted)]">
              {!isOwner ? "Only project OWNER can modify settings." : "Changes reflect immediately across dashboard and CLI."}
            </span>
            {isOwner && (
              <button
                type="submit"
                disabled={isUpdating}
                className="text-xs font-medium px-4 py-2 rounded-md bg-[var(--d-accent)] text-[var(--d-accent-fg)] hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                {isUpdating ? "Saving..." : "Save changes"}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Vault Metadata Card */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-5 space-y-3">
        <h3 className="font-semibold text-sm text-[var(--d-text)]">
          Vault metadata
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md p-3">
            <span className="text-[var(--d-muted)] text-[10px] uppercase block mb-1">UUID</span>
            <span className="text-[var(--d-text)] text-[11px] select-all truncate block" title={project.id}>
              {project.id}
            </span>
          </div>

          <div className="bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md p-3">
            <span className="text-[var(--d-muted)] text-[10px] uppercase block mb-1">Created</span>
            <span className="text-[var(--d-text)] text-[11px]">
              {project.createdAt ? new Date(project.createdAt).toLocaleString() : "Unknown"}
            </span>
          </div>

          <div className="bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md p-3">
            <span className="text-[var(--d-muted)] text-[10px] uppercase block mb-1">Your role</span>
            <span className="text-[var(--d-accent)] font-medium text-[11px] uppercase">
              {project.myRole || "OWNER"}
            </span>
          </div>
        </div>
      </div>

      {/* CLI Integration */}
      <div className="rounded-lg border border-[var(--d-border)] bg-[var(--d-surface)] p-5 space-y-3">
        <h3 className="font-semibold text-sm text-[var(--d-text)]">
          Terminal commands
        </h3>
        <div className="space-y-2">
          <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono">
            <span className="text-[var(--d-text)]">cloak-env init --project {project.slug}</span>
            <CopyCliButton command={`cloak-env init --project ${project.slug}`} label="Copy" variant="compact" />
          </div>

          <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono">
            <span className="text-[var(--d-text)]">cloak-env unlink</span>
            <CopyCliButton command="cloak-env unlink" label="Copy" variant="compact" />
          </div>

          <div className="flex items-center justify-between bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-xs font-mono">
            <span className="text-[var(--d-text)]">cloak-env doctor</span>
            <CopyCliButton command="cloak-env doctor" label="Copy" variant="compact" />
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      {isOwner && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-5 md:p-6 space-y-4">
          <h2 className="font-semibold text-sm text-red-400 pb-2 border-b border-red-500/20">
            Danger zone
          </h2>

          <p className="text-[var(--d-muted)] text-xs leading-relaxed">
            Deleting this project vault permanently removes all secrets, version histories, environments, and service tokens. This action is irreversible.
          </p>

          <form onSubmit={handleDelete} className="space-y-3 pt-1">
            <div>
              <label className="block text-xs text-[var(--d-muted)] mb-1.5">
                Type <span className="font-mono text-red-400 font-medium">{project.name}</span> to confirm deletion
              </label>
              <input
                type="text"
                value={deleteConfirmation}
                onChange={(e) => {
                  setDeleteConfirmation(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                placeholder={project.name}
                className="w-full sm:w-80 bg-[var(--d-bg)] border border-red-500/30 rounded-md px-3 py-2 text-xs font-mono text-[var(--d-text)] focus:outline-none focus:border-red-500"
              />
            </div>

            {deleteError && (
              <p className="text-xs font-mono text-red-400">{deleteError}</p>
            )}

            <button
              type="submit"
              disabled={isDeleting || deleteConfirmation.trim() !== project.name.trim()}
              className="text-xs font-medium px-4 py-2 rounded-md bg-red-600 text-white hover:bg-red-500 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isDeleting ? "Deleting Vault..." : "Delete Project Vault"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default ProjectSettingsClient;
