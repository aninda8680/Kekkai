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
      <div className="border-brutal bg-bg-surface shadow-brutal p-5 md:p-6 pixel-corners space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-border-primary">
          <span className="w-2 h-2 rounded-full bg-brand-primary" />
          <h2 className="font-display font-extrabold uppercase text-base tracking-tight text-text-primary">
            General Vault Settings
          </h2>
        </div>

        {message && (
          <div
            className={`p-3 text-xs font-mono pixel-corners flex items-center gap-2 ${
              message.type === "success"
                ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300"
                : "bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400"
            }`}
          >
            {message.text}
          </div>
        )}

        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-mono text-xs uppercase font-bold text-text-primary mb-1">
                Vault Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isOwner}
                required
                className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono text-text-primary focus:outline-none focus:border-brand-primary pixel-corners disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block font-mono text-xs uppercase font-bold text-text-primary mb-1">
                Vault Slug (CLI identifier)
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                disabled={!isOwner}
                required
                className="w-full bg-bg-primary border border-border-primary px-3 py-2 text-xs font-mono text-text-primary focus:outline-none focus:border-brand-primary pixel-corners disabled:opacity-60"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] font-mono text-text-muted">
              {!isOwner ? "Only project OWNER can rename or modify settings" : "Changes reflect immediately across dashboard and CLI."}
            </span>
            {isOwner && (
              <button
                type="submit"
                disabled={isUpdating}
                className="font-mono text-xs font-bold uppercase px-4 py-2 bg-text-primary text-bg-primary hover:bg-brand-primary hover:text-white border-brutal shadow-brutal transition-all pixel-corners cursor-pointer disabled:opacity-50"
              >
                {isUpdating ? "Saving..." : "Save Changes"}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Vault Metadata Card */}
      <div className="border-brutal bg-bg-surface shadow-brutal p-5 pixel-corners space-y-3">
        <h3 className="font-display font-extrabold uppercase text-xs tracking-tight text-text-primary mb-2">
          Vault Technical Metadata
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div className="bg-bg-primary border border-border-primary p-3 pixel-corners">
            <span className="text-text-muted text-[10px] uppercase block mb-1">Internal UUID</span>
            <span className="text-text-primary text-[11px] select-all truncate block" title={project.id}>
              {project.id}
            </span>
          </div>

          <div className="bg-bg-primary border border-border-primary p-3 pixel-corners">
            <span className="text-text-muted text-[10px] uppercase block mb-1">Creation Date</span>
            <span className="text-text-primary text-[11px]">
              {project.createdAt ? new Date(project.createdAt).toLocaleString() : "Unknown"}
            </span>
          </div>

          <div className="bg-bg-primary border border-border-primary p-3 pixel-corners">
            <span className="text-text-muted text-[10px] uppercase block mb-1">Your Access Role</span>
            <span className="text-brand-dark font-bold text-[11px] uppercase">
              {project.myRole || "OWNER"}
            </span>
          </div>
        </div>
      </div>

      {/* CLI Integration & Automation */}
      <div className="border-brutal bg-bg-surface shadow-brutal p-5 pixel-corners space-y-3">
        <h3 className="font-display font-extrabold uppercase text-xs tracking-tight text-text-primary mb-1">
          Terminal Commands
        </h3>
        <p className="text-text-secondary text-xs font-sans">
          Useful commands to manage this vault directly from developer terminals:
        </p>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-2 pixel-corners text-xs font-mono">
            <span>cloak-env init --project {project.slug}</span>
            <CopyCliButton command={`cloak-env init --project ${project.slug}`} label="Copy" variant="compact" />
          </div>

          <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-2 pixel-corners text-xs font-mono">
            <span>cloak-env unlink</span>
            <CopyCliButton command="cloak-env unlink" label="Copy" variant="compact" />
          </div>

          <div className="flex items-center justify-between bg-bg-primary border border-border-primary p-2 pixel-corners text-xs font-mono">
            <span>cloak-env doctor</span>
            <CopyCliButton command="cloak-env doctor" label="Copy" variant="compact" />
          </div>
        </div>
      </div>

      {/* Danger Zone */}
      {isOwner && (
        <div className="border border-red-500/40 bg-red-500/5 p-5 md:p-6 pixel-corners space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-red-500/20">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            <h2 className="font-display font-extrabold uppercase text-base tracking-tight text-red-600 dark:text-red-400">
              Danger Zone
            </h2>
          </div>

          <p className="text-text-secondary text-xs font-sans leading-relaxed">
            Deleting this project vault will permanently remove all associated secrets, secret version histories, environments, and service tokens. This action is irreversible and recorded in the audit log.
          </p>

          <form onSubmit={handleDelete} className="space-y-3 pt-2">
            <div>
              <label className="block font-mono text-xs uppercase font-bold text-text-primary mb-1">
                Type <span className="text-red-500 font-bold">{project.name}</span> to confirm deletion:
              </label>
              <input
                type="text"
                value={deleteConfirmation}
                onChange={(e) => {
                  setDeleteConfirmation(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                placeholder={project.name}
                className="w-full sm:w-80 bg-bg-primary border border-red-500/30 px-3 py-2 text-xs font-mono text-text-primary focus:outline-none focus:border-red-500 pixel-corners"
              />
            </div>

            {deleteError && (
              <p className="text-xs font-mono text-red-500">{deleteError}</p>
            )}

            <button
              type="submit"
              disabled={isDeleting || deleteConfirmation.trim() !== project.name.trim()}
              className="font-mono text-xs font-bold uppercase px-4 py-2 bg-red-600 text-white hover:bg-red-700 border border-red-700 shadow-brutal active:translate-y-0.5 active:shadow-none transition-all pixel-corners cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isDeleting ? "Deleting Vault..." : "Permanently Delete Project Vault"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default ProjectSettingsClient;
