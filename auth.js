// auth.js: the rules about who can sign in.
// It uses db.js to store technicians. It never touches the screen.

const MAX_ATTEMPTS = 5;
const LOCK_MS = 60 * 1000; // locked for one minute after five wrong PINs

// A PIN is 4 to 6 digits.
function isValidPin(pin) {
  return /^\d{4,6}$/.test(pin);
}

// Scrambles a PIN with a random "salt" so the PIN itself is never stored.
// A PIN says who did the work. It is not strong security, because someone
// who copies the browser data could still guess a short PIN.
async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return new Uint8Array(bits);
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

async function anyTechnicians() {
  return (await dbCount("technicians")) > 0;
}

// All technicians, sorted by name.
async function listTechnicians() {
  const all = await dbGetAll("technicians");
  return all.sort((a, b) => a.name.localeCompare(b.name));
}

async function createTechnician(name, pin, isAdmin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPin(pin, salt);
  const now = Date.now();
  const tech = {
    name: name.trim(),
    salt: salt,
    hash: hash,
    isAdmin: isAdmin,
    isActive: true,
    failedAttempts: 0,
    lockedUntil: 0,
    createdAt: now,
    modifiedAt: now,
  };
  tech.id = await dbAdd("technicians", tech);
  return tech;
}

// Only an admin may add people. The screen also hides the form from
// everyone else, but the rule is checked here as well.
async function addTechnician(currentUser, name, pin, isAdmin) {
  if (!currentUser || !currentUser.isAdmin) {
    throw new Error("Only an admin can add technicians.");
  }
  return createTechnician(name, pin, isAdmin);
}

// Returns { ok: true, tech } or { ok: false, message }.
async function signIn(technicianId, pin) {
  const tech = await dbGet("technicians", technicianId);

  if (!tech || !tech.isActive) {
    return { ok: false, message: "Unknown technician." };
  }
  if (tech.lockedUntil > Date.now()) {
    return { ok: false, message: "Too many wrong PINs. Try again in a minute." };
  }

  const hash = await hashPin(pin, tech.salt);
  if (sameBytes(hash, tech.hash)) {
    if (tech.failedAttempts > 0 || tech.lockedUntil > 0) {
      tech.failedAttempts = 0;
      tech.lockedUntil = 0;
      await dbPut("technicians", tech);
    }
    return { ok: true, tech: tech };
  }

  tech.failedAttempts += 1;
  let message = "Wrong PIN.";
  if (tech.failedAttempts >= MAX_ATTEMPTS) {
    tech.lockedUntil = Date.now() + LOCK_MS;
    tech.failedAttempts = 0;
    message = "Too many wrong PINs. Locked for a minute.";
  }
  await dbPut("technicians", tech);
  return { ok: false, message: message };
}
