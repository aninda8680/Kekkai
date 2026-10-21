/**
 * Milestone 1.5 — Master KEK Lifecycle & Key Rotation Test Suite (SEC-A05)
 *
 * Verifies:
 *  1. Multi-Version Key Ring Loading & Boot Validation
 *  2. Dual-Version DEK Wrapping and Unwrapping with Version-Bound AAD
 *  3. Automatic Key Ring Fallback for Historical KEK Versions
 *  4. In-Memory DEK Buffer Zeroing (Heap Hygiene)
 *  5. End-to-End Zero-Downtime Project Re-wrap Migration
 */
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import {
  EnvKmsProvider,
  wrapDek,
  unwrapDek,
  buildDekAad,
  getActiveKekVersion,
  validateKek,
} from '../crypto/kek';
import { generateDek, encryptValue, decryptValue } from '../crypto/envelope';

describe('Milestone 1.5 — Master KEK Lifecycle & Rotation (SEC-A05)', () => {
  const v1Key = '1111111111111111111111111111111111111111111111111111111111111111';
  const v2Key = '2222222222222222222222222222222222222222222222222222222222222222';
  const v3Key = '3333333333333333333333333333333333333333333333333333333333333333';

  describe('1. Multi-Version Key Ring Loading & Boot Validation', () => {
    test('EnvKmsProvider parses JSON key ring and configures active version', () => {
      const origKeks = process.env.MASTER_KEKS;
      const origActive = process.env.ACTIVE_KEK_VERSION;

      try {
        process.env.MASTER_KEKS = JSON.stringify({ v1: v1Key, v2: v2Key });
        process.env.ACTIVE_KEK_VERSION = 'v2';

        const provider = new EnvKmsProvider();
        expect(provider.getActiveVersion()).toBe('v2');
        expect(provider.hasVersion('v1')).toBe(true);
        expect(provider.hasVersion('v2')).toBe(true);
        expect(provider.hasVersion('v3')).toBe(false);
        expect(provider.getAllVersions()).toEqual(['v1', 'v2']);
      } finally {
        if (origKeks) process.env.MASTER_KEKS = origKeks;
        else delete process.env.MASTER_KEKS;
        if (origActive) process.env.ACTIVE_KEK_VERSION = origActive;
        else delete process.env.ACTIVE_KEK_VERSION;
      }
    });

    test('EnvKmsProvider rejects invalid hex lengths at boot', () => {
      const origKeks = process.env.MASTER_KEKS;
      try {
        process.env.MASTER_KEKS = JSON.stringify({ v1: 'tooshort' });
        expect(() => new EnvKmsProvider()).toThrow(/must be exactly 64 hex characters/);
      } finally {
        if (origKeks) process.env.MASTER_KEKS = origKeks;
        else delete process.env.MASTER_KEKS;
      }
    });
  });

  describe('2. Dual-Version DEK Wrapping and Unwrapping with Version-Bound AAD', () => {
    test('DEK wrapped under v1 can be unwrapped under v1; DEK wrapped under v2 unwraps under v2', () => {
      const origKeks = process.env.MASTER_KEKS;
      const origActive = process.env.ACTIVE_KEK_VERSION;

      try {
        process.env.MASTER_KEKS = JSON.stringify({ v1: v1Key, v2: v2Key });
        process.env.ACTIVE_KEK_VERSION = 'v2';
        validateKek();

        const provider = new EnvKmsProvider();
        const projectId = crypto.randomUUID();
        const dek = generateDek();

        // Wrap DEK under v1
        const wrappedV1 = wrapDek(dek, projectId, 'v1');
        // Wrap DEK under v2
        const wrappedV2 = wrapDek(dek, projectId, 'v2');

        // Unwrapping with corresponding versions must return identical original DEK
        const unwrappedV1 = unwrapDek(wrappedV1, projectId, 'v1');
        expect(unwrappedV1.equals(dek)).toBe(true);

        const unwrappedV2 = unwrapDek(wrappedV2, projectId, 'v2');
        expect(unwrappedV2.equals(dek)).toBe(true);

        // Tamper test: unwrapping v1 with explicit v2 version must throw (AAD mismatch and/or key mismatch)
        expect(() => unwrapDek(wrappedV1, projectId, 'v2')).toThrow(/DEK unwrap failed/);
      } finally {
        if (origKeks) process.env.MASTER_KEKS = origKeks;
        else delete process.env.MASTER_KEKS;
        if (origActive) process.env.ACTIVE_KEK_VERSION = origActive;
        else delete process.env.ACTIVE_KEK_VERSION;
        validateKek();
      }
    });
  });

  describe('3. Automatic Key Ring Fallback for Historical Versions', () => {
    test('Unwrapping without explicit kekVersion succeeds via key ring fallback', () => {
      const origKeks = process.env.MASTER_KEKS;
      const origActive = process.env.ACTIVE_KEK_VERSION;

      try {
        process.env.MASTER_KEKS = JSON.stringify({ v1: v1Key, v2: v2Key });
        process.env.ACTIVE_KEK_VERSION = 'v2'; // active is v2
        validateKek();

        const projectId = crypto.randomUUID();
        const dek = generateDek();

        // Wrap under historical version v1
        const wrappedV1 = wrapDek(dek, projectId, 'v1');

        // Caller does NOT pass kekVersion — unwrapDek tries v2 first, then falls back to v1
        const unwrapped = unwrapDek(wrappedV1, projectId);
        expect(unwrapped.equals(dek)).toBe(true);
      } finally {
        if (origKeks) process.env.MASTER_KEKS = origKeks;
        else delete process.env.MASTER_KEKS;
        if (origActive) process.env.ACTIVE_KEK_VERSION = origActive;
        else delete process.env.ACTIVE_KEK_VERSION;
        validateKek();
      }
    });
  });

  describe('4. In-Memory DEK Buffer Zeroing (Heap Hygiene)', () => {
    test('dek.fill(0) zeroes out plaintext bytes in memory', () => {
      const dek = generateDek();
      expect(dek.length).toBe(32);
      expect(dek.every((b) => b === 0)).toBe(false);

      // Perform cryptographic operation
      const dummyPlain = 'CONFIDENTIAL_API_KEY_12345';
      const aad = {
        projectId: 'test-p',
        environmentId: 'test-e',
        secretId: 'test-s',
        key: 'API_KEY',
        version: 1,
      };
      const encrypted = encryptValue(dek, dummyPlain, aad);

      // Zero the buffer
      dek.fill(0);

      // Verify buffer contains only 0x00
      expect(dek.every((b) => b === 0)).toBe(true);

      // Attempting to decrypt with zeroed DEK must fail authentication
      expect(() => decryptValue(dek, encrypted, aad)).toThrow();
    });
  });

  describe('5. Zero-Downtime Re-wrap Migration Simulation', () => {
    test('Re-wrapping DEK from v1 to v2 preserves underlying secret readability', () => {
      const origKeks = process.env.MASTER_KEKS;
      const origActive = process.env.ACTIVE_KEK_VERSION;

      try {
        process.env.MASTER_KEKS = JSON.stringify({ v1: v1Key, v2: v2Key });
        process.env.ACTIVE_KEK_VERSION = 'v2';
        validateKek();

        const projectId = crypto.randomUUID();
        const environmentId = crypto.randomUUID();
        const secretId = crypto.randomUUID();
        const originalDek = generateDek();

        // 1. Initial state: Project wrapped with v1
        const wrappedV1 = wrapDek(originalDek, projectId, 'v1');

        // 2. Secret encrypted under originalDek
        const secretPlaintext = 'production-database-password-xyz';
        const aadCtx = { projectId, environmentId, secretId, key: 'DB_PASSWORD', version: 1 };
        const encryptedSecret = encryptValue(originalDek, secretPlaintext, aadCtx);

        // 3. Perform Re-wrap migration from v1 -> v2
        const unwrappedDek = unwrapDek(wrappedV1, projectId, 'v1');
        const reWrappedV2 = wrapDek(unwrappedDek, projectId, 'v2');
        unwrappedDek.fill(0); // Zero intermediate buffer

        // 4. Verify that unwrap under v2 recovers the exact same DEK
        const recoveredDek = unwrapDek(reWrappedV2, projectId, 'v2');
        expect(recoveredDek.equals(originalDek)).toBe(true);

        // 5. Verify that the encrypted secret is still 100% decipherable with recoveredDek
        const decrypted = decryptValue(recoveredDek, encryptedSecret, aadCtx);
        expect(decrypted).toBe(secretPlaintext);

        recoveredDek.fill(0);
        originalDek.fill(0);
      } finally {
        if (origKeks) process.env.MASTER_KEKS = origKeks;
        else delete process.env.MASTER_KEKS;
        if (origActive) process.env.ACTIVE_KEK_VERSION = origActive;
        else delete process.env.ACTIVE_KEK_VERSION;
        validateKek();
      }
    });
  });
});
