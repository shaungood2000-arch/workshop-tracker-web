// db.js: the data layer. Only this file talks to IndexedDB directly.
// The rest of the app asks it to add, change and fetch records.

const DB_NAME = "workshop-tracker";
const DB_VERSION = 2; // Raise this number whenever the tables change.

let dbPromise = null;

// Opens the database once and reuses it.
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      // This is a "migration". It runs when the database is new, or when its
      // version number is lower than DB_VERSION, and brings the tables up to date.
      request.onupgradeneeded = () => {
        const db = request.result;
        if (db.objectStoreNames.contains("notes")) {
          db.deleteObjectStore("notes"); // the test notes from Milestone 1
        }
        if (!db.objectStoreNames.contains("technicians")) {
          db.createObjectStore("technicians", { keyPath: "id", autoIncrement: true });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error("Close any other tabs showing this app, then refresh the page."));
    });
  }
  return dbPromise;
}

// Runs one operation inside a transaction and returns its result.
async function runInStore(storeName, mode, operation) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const request = operation(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const dbAdd = (store, record) => runInStore(store, "readwrite", (s) => s.add(record));
const dbPut = (store, record) => runInStore(store, "readwrite", (s) => s.put(record));
const dbGet = (store, id) => runInStore(store, "readonly", (s) => s.get(id));
const dbGetAll = (store) => runInStore(store, "readonly", (s) => s.getAll());
const dbCount = (store) => runInStore(store, "readonly", (s) => s.count());
