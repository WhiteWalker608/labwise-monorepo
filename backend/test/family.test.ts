import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ApiError } from '../src/contracts.js';
import type { MemberDraft } from '../src/householdContracts.js';
import { HouseholdStore } from '../src/householdStore.js';
import { createApp } from '../src/index.js';

const draft: MemberDraft = { name: 'Kavya Demo', relationship: 'Sister', dateOfBirth: '1990-05-12', sex: 'female', explanationLanguage: 'english', conditions: [], diet: null, cuisines: ['South Indian'] };
const error = (code: string) => (failure: unknown) => failure instanceof ApiError && failure.code === code;

test('create/edit preserves derived ages, explanation preferences and empty member-scoped history across restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'labwise-family-')); const file = join(dir, 'demo.db');
  try {
    let store = new HouseholdStore(file);
    const household = store.addMember({ ...draft, ageYears: 99, id: 'm-rajesh' });
    const member = household.members.find((person) => person.name === draft.name)!;
    assert.equal(member.ageYears, 36); assert.notEqual(member.id, 'm-rajesh'); assert.equal(household.activeMemberId, 'm-rajesh');
    assert.deepEqual(store.listReports(member.id), []); assert.equal(store.getOverview(member.id).voiceReport, null);
    const edited = store.updateMember(member.id, 1, { ...draft, name: 'Kavya Example', explanationLanguage: 'hindi', conditions: ['  Hypothyroidism ', 'hypothyroidism'], diet: ' Vegetarian ' });
    const updated = edited.members.find((person) => person.id === member.id)!;
    assert.equal(updated.revision, 2); assert.equal(updated.explanationLanguage, 'hindi'); assert.equal(updated.diet, 'Vegetarian');
    assert.equal(updated.conditions.length, 1); assert.equal(edited.revision, 3);
    store.close(); store = new HouseholdStore(file);
    assert.equal(store.getMember(member.id).name, 'Kavya Example'); assert.equal(store.getHousehold().members.length, 4);
    assert.equal(store.getOverview(member.id).voiceReport, null); store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('invalid member inputs never partially save and caller-controlled age/ID cannot overwrite records', () => {
  const store = new HouseholdStore();
  try {
    const invalid = [
      { name: '' }, { name: 'x'.repeat(81) }, { name: 'x\nY' }, { relationship: '' },
      { dateOfBirth: '2026-02-30' }, { dateOfBirth: '2026-11-19' }, { dateOfBirth: '1800-01-01' },
      { sex: 'unknown-code' }, { conditions: 'none' }, { conditions: [''] }, { conditions: Array(13).fill('x') },
      { cuisines: Array(9).fill('x') }, { diet: {} },
    ];
    for (const change of invalid) {
      assert.throws(() => store.addMember({ ...draft, ...change }), error('INVALID_MEMBER'));
      assert.equal(store.getHousehold().members.length, 3); assert.equal(store.getHousehold().revision, 1);
    }
    assert.throws(() => store.addMember({ ...draft, explanationLanguage: 'xx' }), error('INVALID_LANGUAGE'));
    const oldest = store.addMember({ ...draft, dateOfBirth: '1895-12-01' });
    assert.equal(oldest.members.at(-1)!.ageYears, 130);
  } finally { store.close(); }
});

test('stale edits/deletes and unknown members are rejected; valid edits invalidate old household selection revisions', () => {
  const store = new HouseholdStore();
  try {
    const person = store.getMember('m-rajesh');
    store.updateMember(person.id, person.revision, { ...person, name: 'Rajesh Demo' });
    assert.throws(() => store.updateMember(person.id, 1, person), error('REVISION_CONFLICT'));
    assert.throws(() => store.deleteMember(person.id, 1), error('REVISION_CONFLICT'));
    assert.throws(() => store.setActiveMember('m-sunita', 1), error('REVISION_CONFLICT'));
    assert.throws(() => store.deleteMember('missing', 1), error('MEMBER_NOT_FOUND'));
    assert.equal(store.getMember(person.id).name, 'Rajesh Demo'); assert.equal(store.listReports(person.id).length, 5);
  } finally { store.close(); }
});

test('deletion cascades only owned records, persists without reseeding, and empty households can add a new member', () => {
  const dir = mkdtempSync(join(tmpdir(), 'labwise-family-delete-')); const file = join(dir, 'demo.db');
  try {
    let store = new HouseholdStore(file);
    const after = store.deleteMember('m-rajesh', 1);
    assert.equal(after.activeMemberId, 'm-sunita'); assert.equal(store.listReports('m-sunita').length, 2);
    assert.throws(() => store.listReports('m-rajesh'), error('MEMBER_NOT_FOUND'));
    store.close(); store = new HouseholdStore(file);
    assert.equal(store.getHousehold().members.length, 2); assert.equal(store.getHousehold().activeMemberId, 'm-sunita');
    store.deleteMember('m-sunita', 1); store.deleteMember('m-aarav', 1); store.close();
    store = new HouseholdStore(file);
    assert.equal(store.getHousehold().activeMemberId, null); assert.deepEqual(store.getHousehold().members, []);
    const newHousehold = store.addMember(draft); assert.equal(newHousehold.activeMemberId, newHousehold.members[0]!.id);
    assert.equal(newHousehold.members.length, 1); store.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('bounded household prevents unlimited demo-profile growth', () => {
  const store = new HouseholdStore();
  try {
    for (let i = 0; i < 9; i++) store.addMember({ ...draft, name: `Demo ${i}` });
    assert.equal(store.getHousehold().members.length, 12);
    assert.throws(() => store.addMember(draft), error('MEMBER_LIMIT'));
    assert.equal(store.getHousehold().members.length, 12);
  } finally { store.close(); }
});

test('zero-key HTTP create/PATCH/delete routes validate revisions and permit browser preflight', async () => {
  const server = createApp(''); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = (path: string, method: string, body?: unknown) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  try {
    const preflight = await call('/api/members/m-rajesh', 'OPTIONS');
    assert.match(preflight.headers.get('access-control-allow-methods')!, /PATCH, DELETE/);
    const added = await call('/api/members', 'POST', draft); assert.equal(added.status, 201);
    const id = (await added.json()).members.at(-1).id;
    assert.equal((await call(`/api/members/${id}`, 'PATCH', { ...draft })).status, 400);
    assert.equal((await call(`/api/members/${id}`, 'PATCH', { ...draft, name: 'Edited Demo', revision: 1 })).status, 200);
    assert.equal((await call(`/api/members/${id}`, 'DELETE', { revision: 1 })).status, 409);
    assert.equal((await call(`/api/members/${id}`, 'DELETE', { revision: 2 })).status, 200);
    assert.equal((await fetch(`${base}/api/members/${id}`)).status, 404);
    assert.equal((await (await fetch(`${base}/api/household`)).json()).members.length, 3);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
});
