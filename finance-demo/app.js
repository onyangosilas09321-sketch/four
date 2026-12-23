const byId = (id) => document.getElementById(id);
const accountForm = byId('account-form');
const password = byId('password');
const entryForm = byId('entry-form');
const dialog = byId('entry-dialog');
const accounts = new Map();
const money = new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' });
const seedEntries = [
  { description: 'Semester tuition receipts', type: 'income', cents: 4827500 },
  { description: 'Library materials', type: 'expense', cents: 1246500 },
  { description: 'Application fees', type: 'income', cents: 763000 },
  { description: 'Facilities maintenance', type: 'expense', cents: 837500 },
];
const guest = { name: 'Demo user', entries: [...seedEntries] };
let user;
let isSignup = false;

function showError(id, message = '') {
  const element = byId(id);
  element.textContent = message;
  element.hidden = !message;
}

function setPasswordVisible(visible) {
  password.type = visible ? 'text' : 'password';
  byId('toggle-password').textContent = visible ? 'Hide' : 'Show';
  byId('toggle-password').setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
}

function setMode(signup) {
  isSignup = signup;
  byId('auth-title').textContent = signup ? 'Create an account' : 'Welcome back';
  byId('auth-description').textContent = signup ? 'Set up a test account to open your workspace.' : 'Sign in to your finance workspace.';
  byId('name-field').hidden = !signup;
  accountForm.elements.fullName.required = signup;
  byId('password-hint').hidden = !signup;
  password.minLength = signup ? 8 : 0;
  password.autocomplete = signup ? 'new-password' : 'current-password';
  byId('submit-account').firstChild.textContent = signup ? 'Create account ' : 'Sign in ';
  byId('switch-copy').textContent = signup ? 'Already have an account?' : 'New here?';
  byId('switch-mode').textContent = signup ? 'Sign in' : 'Create an account';
  password.value = '';
  setPasswordVisible(false);
  showError('auth-error');
}

async function passwordVerifier(value, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(value), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, key, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function renderLedger() {
  const filter = byId('filter').value;
  const entries = user.entries;
  const total = (type) => entries.reduce((sum, entry) => sum + (entry.type === type ? entry.cents : 0), 0);
  const income = total('income');
  const expenses = total('expense');
  byId('balance').textContent = money.format((income - expenses) / 100);
  byId('income').textContent = money.format(income / 100);
  byId('expenses').textContent = money.format(expenses / 100);
  const rows = entries.filter((entry) => filter === 'all' || entry.type === filter).map((entry) => {
    const row = document.createElement('tr');
    row.insertCell().textContent = entry.description;
    const badge = document.createElement('span');
    badge.className = 'tag ' + entry.type;
    badge.textContent = entry.type === 'income' ? 'Income' : 'Expense';
    row.insertCell().append(badge);
    row.insertCell().textContent = money.format((entry.type === 'expense' ? -1 : 1) * entry.cents / 100);
    return row;
  });
  byId('entries').replaceChildren(...rows);
  byId('empty-ledger').hidden = rows.length > 0;
}

function openWorkspace(account) {
  user = account;
  byId('auth').hidden = true;
  accountForm.reset();
  setMode(false);
  byId('workspace').hidden = false;
  byId('greeting').textContent = 'Welcome, ' + user.name.split(/\s+/)[0];
  byId('filter').value = 'all';
  renderLedger();
  byId('greeting').focus();
}

byId('switch-mode').addEventListener('click', () => {
  setMode(!isSignup);
  (isSignup ? accountForm.elements.fullName : accountForm.elements.email).focus();
});
byId('toggle-password').addEventListener('click', () => setPasswordVisible(password.type === 'password'));
byId('try-demo').addEventListener('click', () => openWorkspace(guest));

accountForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fields = new FormData(accountForm);
  const email = fields.get('email').trim().toLowerCase();
  const name = fields.get('fullName')?.trim();
  const existing = accounts.get(email);
  const controls = ['submit-account', 'switch-mode', 'try-demo'].map(byId);
  showError('auth-error');
  controls.forEach((control) => { control.disabled = true; });
  try {
    if (isSignup) {
      if (!name) throw new Error('Enter your name.');
      if (existing) throw new Error('That email already has a test account. Sign in instead.');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const verifier = await passwordVerifier(fields.get('password'), salt);
      const account = { name, salt, verifier, entries: [...seedEntries] };
      accounts.set(email, account);
      openWorkspace(account);
    } else {
      if (!existing || await passwordVerifier(fields.get('password'), existing.salt) !== existing.verifier) {
        throw new Error('Email or password is incorrect. Create an account if this is your first visit.');
      }
      openWorkspace(existing);
    }
  } catch (error) {
    showError('auth-error', error.message);
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
});

byId('sign-out').addEventListener('click', () => {
  user = undefined;
  byId('workspace').hidden = true;
  byId('auth').hidden = false;
  accountForm.elements.email.focus();
});
byId('filter').addEventListener('change', renderLedger);
byId('add-entry').addEventListener('click', () => {
  entryForm.reset();
  showError('entry-error');
  dialog.showModal();
});
byId('cancel-entry').addEventListener('click', () => dialog.close());
entryForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(entryForm);
  const description = fields.get('description').trim();
  if (!description) {
    showError('entry-error', 'Enter a description for this transaction.');
    return;
  }
  user.entries.unshift({ description, type: fields.get('type'), cents: Math.round(Number(fields.get('amount')) * 100) });
  byId('filter').value = 'all';
  renderLedger();
  dialog.close();
});
