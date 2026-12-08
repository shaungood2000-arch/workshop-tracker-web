// ui.js: the screens. It calls auth.js and never touches the database itself.

const IDLE_MS = 5 * 60 * 1000; // sign out after five idle minutes

let me = null;        // the signed-in technician, or null
let pickedId = null;  // the name chosen on the sign-in screen
let message = "";     // a short message shown under a form
let idleTimer = null;

const app = document.getElementById("app");

// Makes text safe to put inside HTML.
function esc(text) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(text).replace(/[&<>"']/g, (c) => map[c]);
}

function value(id) {
  return document.getElementById(id).value;
}

// Updates the message line without redrawing the form (so typing isn't lost).
function setMessage(text) {
  message = text;
  const line = document.getElementById("msg");
  if (line) line.textContent = text;
}

// Ignores a second click while the first one is still being handled,
// so a double-click can't sign in twice or add the same person twice.
let busy = false;
async function once(work) {
  if (busy) return;
  busy = true;
  try {
    await work();
  } finally {
    busy = false;
  }
}

// Chooses which screen to show.
async function render() {
  const technicians = await listTechnicians();
  if (me) return showMain(technicians);
  if (technicians.length === 0) return showSetup();
  showLogin(technicians.filter((t) => t.isActive));
}

// ---- First-time setup ----

function showSetup() {
  app.innerHTML = `
    <div class="card narrow">
      <h1>First-time setup</h1>
      <p>Create the administrator. Admins manage technicians and the setup lists.</p>
      <label>Your name</label>
      <input id="setupName" type="text" autocomplete="off">
      <label>PIN (4 to 6 digits)</label>
      <input id="setupPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
      <label>Repeat PIN</label>
      <input id="setupPin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
      <p class="error" id="msg">${esc(message)}</p>
      <button class="primary big" id="createBtn">Create administrator</button>
    </div>`;
  document.getElementById("createBtn").addEventListener("click", () => once(onCreateAdmin));
  document.getElementById("setupName").focus();
}

async function onCreateAdmin() {
  const name = value("setupName").trim();
  const pin = value("setupPin");
  if (name === "") return setMessage("Please enter a name.");
  if (!isValidPin(pin)) return setMessage("The PIN must be 4 to 6 digits.");
  if (pin !== value("setupPin2")) return setMessage("The two PINs don’t match.");

  me = await createTechnician(name, pin, true);
  message = "";
  resetIdleTimer();
  render();
}

// ---- Sign in ----

function showLogin(technicians) {
  const names = technicians.map((t) =>
    `<button class="big name ${t.id === pickedId ? "primary" : ""}" data-id="${t.id}">${esc(t.name)}</button>`
  ).join("");

  const pinPart = pickedId === null ? "" : `
      <label>PIN</label>
      <input id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
      <p class="error" id="msg">${esc(message)}</p>
      <button class="primary big" id="signInBtn">Sign in</button>`;

  app.innerHTML = `
    <div class="card narrow">
      <h1>Sign in</h1>
      <p>Pick your name, then enter your PIN.</p>
      <div class="row wrap">${names}</div>
      ${pinPart}
    </div>`;

  app.querySelectorAll("button.name").forEach((button) => {
    button.addEventListener("click", () => {
      pickedId = Number(button.dataset.id);
      message = "";
      render();
    });
  });

  if (pickedId !== null) {
    const pin = document.getElementById("pin");
    document.getElementById("signInBtn").addEventListener("click", () => once(onSignIn));
    pin.addEventListener("keydown", (event) => {
      if (event.key === "Enter") once(onSignIn);
    });
    pin.focus();
  }
}

async function onSignIn() {
  const result = await signIn(pickedId, value("pin"));
  if (!result.ok) {
    setMessage(result.message);
    const pin = document.getElementById("pin");
    pin.value = "";
    pin.focus();
    return;
  }
  me = result.tech;
  pickedId = null;
  message = "";
  resetIdleTimer();
  render();
}

function signOut() {
  me = null;
  pickedId = null;
  message = "";
  clearTimeout(idleTimer);
  render();
}

// Any click, key press or mouse move counts as activity.
function resetIdleTimer() {
  if (!me) return;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(signOut, IDLE_MS);
}
["click", "keydown", "pointermove"].forEach((name) =>
  document.addEventListener(name, resetIdleTimer));

// ---- Main screen ----

function showMain(technicians) {
  const people = technicians.map((t) =>
    `<li>${esc(t.name)}${t.isAdmin ? " (admin)" : ""}${t.isActive ? "" : " (inactive)"}</li>`
  ).join("");

  // Only admins see the technician panel.
  const adminPanel = !me.isAdmin ? "" : `
    <div class="card">
      <h1>Technicians (admin only)</h1>
      <ul>${people}</ul>
      <label>Add a technician: name</label>
      <input id="newName" type="text" autocomplete="off">
      <label>PIN (4 to 6 digits)</label>
      <input id="newPin" type="password" inputmode="numeric" maxlength="6" autocomplete="off">
      <label><input id="newAdmin" type="checkbox"> Make this person an admin</label>
      <p class="error" id="msg">${esc(message)}</p>
      <button class="primary" id="addBtn">Add technician</button>
    </div>`;

  app.innerHTML = `
    <div class="bar">
      <span>Signed in: <b>${esc(me.name)}</b>${me.isAdmin ? " (admin)" : ""}</span>
      <button id="signOutBtn">Sign out</button>
    </div>
    <main>
      ${adminPanel}
      <p class="hint" id="storageNote"></p>
    </main>`;

  document.getElementById("signOutBtn").addEventListener("click", signOut);
  if (me.isAdmin) document.getElementById("addBtn").addEventListener("click", () => once(onAddTechnician));
  showStorageNote();
}

async function onAddTechnician() {
  const name = value("newName").trim();
  const pin = value("newPin");
  if (name === "" || !isValidPin(pin)) {
    return setMessage("Enter a name and a PIN of 4 to 6 digits.");
  }
  try {
    await addTechnician(me, name, pin, document.getElementById("newAdmin").checked);
  } catch (err) {
    return setMessage(err.message);
  }
  message = "";
  render();
}

// Asks the browser to keep our data safe from automatic clean-up.
async function showStorageNote() {
  const note = document.getElementById("storageNote");
  if (!note || !navigator.storage || !navigator.storage.persist) return;
  try {
    const safe = (await navigator.storage.persisted()) || (await navigator.storage.persist());
    note.textContent = safe
      ? "Browser storage is protected from automatic clean-up."
      : "Browser storage is not guaranteed. Backups (coming soon) matter.";
  } catch (err) {
    // Not important enough to stop the app.
  }
}

render().catch((err) => {
  app.textContent = "Could not start: " + err.message;
});