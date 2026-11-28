import { ProfileForm } from '../ui/profileForm.jsx';
import { signOut } from '../store/session.js';

export function ProfileSetup() {
  return (
    <div class="screen">
      <main class="page" style={{ maxWidth: '520px', paddingTop: 'calc(32px + var(--safe-t))' }}>
        <div class="stack lg">
          <div class="stack sm">
            <span class="tag pink" style={{ alignSelf: 'flex-start' }}>Welcome</span>
            <h1>Nice to meet you</h1>
            <p class="muted">Tell your friends who you are. You can change any of this later in Settings.</p>
          </div>
          <div class="card"><ProfileForm submitLabel="Let's go" /></div>
          <button class="link-btn center" onClick={signOut}>Use a different account</button>
        </div>
      </main>
    </div>
  );
}
