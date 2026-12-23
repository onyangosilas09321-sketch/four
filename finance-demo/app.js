import { seedEntries } from './sample.mjs';

const byId = (id) => document.getElementById(id);
const accountForm = byId('account-form');
const password = byId('password');
const entryForm = byId('entry-form');
const dialog = byId('entry-dialog');
const money = new Intl.NumberFormat('en-KE', { style: 'currency', currency: 'KES' });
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

async function api(action, data) {
  const response = await fetch('/api/finance/' + action, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'The finance service is unavailable. Try again shortly.');
    error.status = response.status;
    throw error;
  }
  return result;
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
  byId('greeting').textContent = 'Welcome, ' + user.name.split(/\s+/)[0] + (user.role === 'admin' ? ' (Admin)' : '');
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
  const controls = ['submit-account', 'switch-mode', 'try-demo'].map(byId);
  showError('auth-error');
  controls.forEach((control) => { control.disabled = true; });
  try {
    openWorkspace(await api(isSignup ? 'signup' : 'signin', {
      email, name, password: fields.get('password'),
    }));
  } catch (error) {
    showError('auth-error', error.message);
  } finally {
    controls.forEach((control) => { control.disabled = false; });
  }
});

byId('sign-out').addEventListener('click', async () => {
  const button = byId('sign-out');
  button.disabled = true;
  showError('workspace-error');
  try {
    if (user !== guest) await api('signout', {});
  } catch (error) {
    showError('workspace-error', error.message);
    return;
  } finally {
    button.disabled = false;
  }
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
entryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const fields = new FormData(entryForm);
  const description = fields.get('description').trim();
  if (!description) {
    showError('entry-error', 'Enter a description for this transaction.');
    return;
  }
  const entry = { description, type: fields.get('type'), cents: Math.round(Number(fields.get('amount')) * 100) };
  const submit = entryForm.querySelector('[type="submit"]');
  const cancel = byId('cancel-entry');
  submit.disabled = cancel.disabled = true;
  showError('entry-error');
  try {
    user.entries.unshift(user === guest ? entry : await api('entries', entry));
    byId('filter').value = 'all';
    renderLedger();
    dialog.close();
  } catch (error) {
    showError('entry-error', error.message);
  } finally {
    submit.disabled = cancel.disabled = false;
  }
});

const authControls = ['submit-account', 'switch-mode', 'try-demo'].map(byId);
authControls.forEach((control) => { control.disabled = true; });
try {
  openWorkspace(await api('session'));
} catch (error) {
  if (error.status !== 401) showError('auth-error', error.message);
} finally {
  authControls.forEach((control) => { control.disabled = false; });
}
