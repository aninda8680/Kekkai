'use client';

import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface TypedConfirmationModalProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmText: string; // The exact text user must type
  actionLabel?: string;
  warning?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function TypedConfirmationModal({
  isOpen,
  title,
  description,
  confirmText,
  actionLabel = 'Confirm',
  warning = 'This action is irreversible and immediately invalidates active sessions or credentials.',
  onConfirm,
  onCancel
}: TypedConfirmationModalProps) {
  const [input, setInput] = useState('');

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (input === confirmText) {
      onConfirm();
      setInput('');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <motion.div 
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="w-full max-w-md rounded-lg border border-[var(--d-border-strong)] bg-[var(--d-surface)] shadow-2xl overflow-hidden"
          >
            <div className="p-6">
              <h3 className="text-base font-semibold text-[var(--d-text)] mb-1.5 tracking-tight">
                {title}
              </h3>
              <p className="text-[var(--d-muted)] text-xs mb-4 leading-relaxed">
                {description}
              </p>
              
              <div className="mb-5 p-3 rounded-md bg-red-500/10 border border-red-500/25 text-xs text-red-400">
                <span className="font-medium block mb-0.5">Permanent action</span>
                {warning}
              </div>

              <form onSubmit={handleConfirm}>
                <label className="block text-xs text-[var(--d-muted)] mb-2">
                  Type <span className="font-mono font-medium text-[var(--d-text)] select-all bg-[var(--d-elevated)] px-1.5 py-0.5 rounded border border-[var(--d-border)]">{confirmText}</span> to confirm
                </label>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  className="w-full bg-[var(--d-bg)] border border-[var(--d-border)] rounded-md px-3 py-2 text-[var(--d-text)] font-mono text-xs focus:outline-none focus:border-red-500/60 mb-5"
                  placeholder={confirmText}
                  required
                />

                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => { setInput(''); onCancel(); }}
                    className="px-3.5 py-1.5 text-xs font-medium text-[var(--d-muted)] hover:text-[var(--d-text)] rounded-md border border-[var(--d-border)] bg-[var(--d-elevated)] cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={input !== confirmText}
                    className="px-3.5 py-1.5 text-xs font-medium bg-red-600 text-white rounded-md hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    {actionLabel}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
