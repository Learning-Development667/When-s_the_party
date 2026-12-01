import { useState } from 'preact/hooks';
import { ProfileForm } from '../ui/profileForm.jsx';
import { DeleteAccount } from './Settings.jsx';
import { signOut, user } from '../store/session.js';
import { finishDeletePending, isReturningAccount } from '../lib/firstRun.js';

export function ProfileSetup() {
  const [deleting, setDeleting] = useState(false);
  const u = user.value;
  // New people never see a delete option here. It only appears when closing this account
  // was interrupted (its data is already gone), or for an account that has been here
  // before but has no profile, so there is always a way to finish.
  const finishing = !!u && finishDeletePending(u.uid);
  const returning = !!u && isReturningAccount(u.metadata);
  return (
    <div class="screen">
      <main id="main" class="page" style={{ maxWidth: '520px', paddingTop: 'calc(32px + var(--safe-t))' }}>
        <div class="stack lg">
          {finishing && (
            <div class="notice warn stack sm" role="status">
              <p><strong>Your data has already been deleted.</strong> Tap below to close the account for good, or set up a new profile to keep using it.</p>
              <button class="btn danger block" onClick={() => setDeleting(true)}>Finish deleting this account</button>
            </div>
          )}
          <div class="stack sm">
            <span class="tag pink" style={{ alignSelf: 'flex-start' }}>Welcome</span>
            <h1>Nice to meet you</h1>
            <p class="muted">Tell your friends who you are. You can change any of this later in Settings.</p>
          </div>
          <div class="card"><ProfileForm submitLabel="Let's go" /></div>
          <button class="link-btn center" onClick={signOut}>Use a different account</button>
          {!finishing && returning && (
            <button class="link-btn center small" style={{ color: 'var(--text-2)' }} onClick={() => setDeleting(true)}>Delete this account</button>
          )}
        </div>
      </main>
      {deleting && <DeleteAccount onClose={() => setDeleting(false)} />}
    </div>
  );
}
