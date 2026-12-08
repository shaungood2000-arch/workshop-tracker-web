// Milestone 1 (browser version): save a note in the browser's own database
// (IndexedDB) and show it again after the page is refreshed.

const DB_NAME = "workshop-tracker";
const DB_VERSION = 1;

// Opens the database. The first time, onupgradeneeded creates the "notes" table.
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      request.result.createObjectStore("notes", { keyPath: "id", autoIncrement: true });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function addNote(db, text) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("notes", "readwrite");
    tx.objectStore("notes").add({ text: text, createdAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getNotes(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction("notes").objectStore("notes").getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function showNotes(db) {
  const notes = (await getNotes(db)).sort((a, b) => b.createdAt - a.createdAt);
  const list = document.getElementById("notes");
  list.innerHTML = "";

  for (const note of notes) {
    const item = document.createElement("li");
    // textContent shows the note as plain text, never as code.
    item.textContent = new Date(note.createdAt).toLocaleString() + "   " + note.text;
    list.appendChild(item);
  }
}

async function start() {
  const status = document.getElementById("status");

  try {
    const db = await openDb();
    status.textContent = "Database ready.";
    await showNotes(db);

    const box = document.getElementById("noteBox");
    const saveNote = async () => {
      const text = box.value.trim();
      if (text === "") return;
      await addNote(db, text);
      box.value = "";
      await showNotes(db);
    };

    document.getElementById("saveBtn").addEventListener("click", saveNote);
    box.addEventListener("keydown", (event) => {
      if (event.key === "Enter") saveNote();
    });
  } catch (err) {
    status.textContent = "Could not open the database: " + err;
  }
}

start();
