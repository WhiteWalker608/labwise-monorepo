import { useState } from 'react';
import { api } from '../api';
import type { Household, Language, MemberDraft, MemberProfile } from '../contracts';
import { Modal } from './Modal';

const empty: MemberDraft = { name: '', relationship: 'Other', dateOfBirth: '', sex: 'not_specified', explanationLanguage: 'hinglish', conditions: [], diet: null, cuisines: [] };
const list = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);

export function FamilyPage({ household, initialEditing, onSaved, onBack }: {
  household: Household; initialEditing?: string; onSaved: (next: Household) => void; onBack: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(initialEditing ?? null);
  const member = household.members.find((person) => person.id === editing);
  return <>
    <button className="text-button back-link" onClick={onBack}>← Back to overview</button>
    <div className="screen-heading"><h2>Your demo family</h2><p className="muted">One shared household, no account required.</p></div>
    <p className="notice">Use fictional details only. This local installation has no sign-in: everyone with access can see and change these profiles.</p>
    <button className="primary full add-report" disabled={household.members.length >= 12} onClick={() => setEditing('new')}>+ Add family member</button>
    {household.members.length >= 12 && <p className="small muted">The demo supports up to 12 members.</p>}
    <div className="report-list">{household.members.map((person) => <article key={person.id} className="paper profile-card">
      <h3>{person.name}</h3><p className="small muted">{person.relationship} · {person.ageYears} years · {person.sex.replace('_', ' ')}</p>
      <p className="small">{person.conditions.length ? person.conditions.join(', ') : 'No conditions entered'}</p>
      <button className="secondary full" onClick={() => setEditing(person.id)} aria-label={`Edit ${person.name}`}>View / edit profile</button>
    </article>)}</div>
    {!household.members.length && <p className="paper empty-state">No members yet. Add a fictional profile to start; deleted fixtures are not recreated automatically.</p>}
    {editing && (editing === 'new' || member) && <MemberEditor key={editing} member={member} demoDate={household.demoAsOf}
      onClose={() => setEditing(null)} onSaved={(next) => { setEditing(null); onSaved(next); }} />}
  </>;
}

function MemberEditor({ member, demoDate, onClose, onSaved }: {
  member?: MemberProfile; demoDate: string; onClose: () => void; onSaved: (next: Household) => void;
}) {
  const [draft, setDraft] = useState<MemberDraft>(member ? { name: member.name, relationship: member.relationship, dateOfBirth: member.dateOfBirth,
    sex: member.sex, explanationLanguage: member.explanationLanguage, conditions: member.conditions, diet: member.diet, cuisines: member.cuisines } : empty);
  const [conditions, setConditions] = useState(draft.conditions.join(', '));
  const [cuisines, setCuisines] = useState(draft.cuisines.join(', '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const update = <K extends keyof MemberDraft>(key: K, value: MemberDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async () => {
    setBusy(true); setError('');
    try {
      const input = { ...draft, conditions: list(conditions), cuisines: list(cuisines) };
      onSaved(member ? await api.updateMember(member.id, member.revision, input) : await api.addMember(input));
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not save the profile.'); }
    finally { setBusy(false); }
  };
  return <Modal title={deleting ? 'Delete demo profile?' : member ? 'Edit demo profile' : 'Add a demo profile'} onClose={() => { if (!busy) onClose(); }}>
    {deleting && member ? <div>
      <p>This permanently removes <strong>{member.name}</strong> and all their demo reports and readings from this installation. It cannot be undone.</p>
      <label className="form-field">Type {member.name} to confirm<input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" /></label>
      <div className="button-row"><button className="secondary" disabled={busy} onClick={() => setDeleting(false)}>Cancel deletion</button>
        <button className="danger-button" disabled={busy || confirmation !== member.name} onClick={async () => {
          setBusy(true); setError('');
          try { onSaved(await api.deleteMember(member.id, member.revision)); }
          catch (error) { setError(error instanceof Error ? error.message : 'Could not delete the profile.'); }
          finally { setBusy(false); }
        }}>{busy ? 'Deleting…' : 'Delete profile and reports'}</button></div>
    </div> : <form onSubmit={(event) => { event.preventDefault(); if (!busy) void save(); }}>
      <p className="small muted">Fictional demo details only. Age is calculated at {demoDate}, the disclosed demo date. This does not change any printed lab reference ranges.</p>
      <label className="form-field">Full name<input value={draft.name} onChange={(event) => update('name', event.target.value)} required maxLength={80} autoComplete="off" /></label>
      <label className="form-field">Relationship<input value={draft.relationship} onChange={(event) => update('relationship', event.target.value)} required maxLength={40} /></label>
      <label className="form-field">Date of birth<input type="date" value={draft.dateOfBirth} onChange={(event) => update('dateOfBirth', event.target.value)} required max={demoDate} /></label>
      <label className="form-field">Sex<select value={draft.sex} onChange={(event) => update('sex', event.target.value as MemberDraft['sex'])}><option value="not_specified">Not specified</option><option value="female">Female</option><option value="male">Male</option></select></label>
      <label className="form-field">Explanation language<select value={draft.explanationLanguage} onChange={(event) => update('explanationLanguage', event.target.value as Language)}><option value="hinglish">Hinglish</option><option value="hindi">हिन्दी</option><option value="english">English</option></select></label>
      <label className="form-field">Conditions (comma-separated)<input value={conditions} onChange={(event) => setConditions(event.target.value)} maxLength={970} placeholder="Optional; e.g. high blood pressure" /></label>
      <label className="form-field">Diet preference<input value={draft.diet ?? ''} onChange={(event) => update('diet', event.target.value.trim() ? event.target.value : null)} maxLength={80} placeholder="Optional" /></label>
      <label className="form-field">Cuisines (comma-separated)<input value={cuisines} onChange={(event) => setCuisines(event.target.value)} maxLength={650} placeholder="Optional" /></label>
      <div className="button-row"><button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button><button className="secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
      {member && <button className="text-button delete-link" type="button" disabled={busy} onClick={() => { setDeleting(true); setError(''); }}>Delete this demo profile</button>}
    </form>}
    {error && <div className="error-text" role="alert"><p>{error} Check the latest family record before retrying a failed connection or stale save.</p>
      <button className="secondary" disabled={busy} onClick={async () => {
        setBusy(true);
        try { onSaved(await api.household()); }
        catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not refresh family records.'); }
        finally { setBusy(false); }
      }}>Reload family (discard draft)</button>
    </div>}
  </Modal>;
}
