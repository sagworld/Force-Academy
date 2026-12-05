export function openNotesDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error("IndexedDB is unavailable."));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("veer-academy-notes", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("files")) request.result.createObjectStore("files");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open notes storage."));
  });
}

export function completeNotesTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Notes storage transaction failed."));
    transaction.onabort = () => reject(transaction.error || new Error("Notes storage transaction was aborted."));
  });
}

export async function saveNoteFile(id, file) {
  const database = await openNotesDatabase();
  try {
    const transaction = database.transaction("files", "readwrite");
    transaction.objectStore("files").put(file, id);
    await completeNotesTransaction(transaction);
  } finally {
    database.close();
  }
}

export async function getNoteFile(id) {
  const database = await openNotesDatabase();
  try {
    const request = database.transaction("files", "readonly").objectStore("files").get(id);
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Could not read notes storage."));
    });
  } finally {
    database.close();
  }
}

export async function deleteNoteFile(id) {
  const database = await openNotesDatabase();
  try {
    const transaction = database.transaction("files", "readwrite");
    transaction.objectStore("files").delete(id);
    await completeNotesTransaction(transaction);
  } finally {
    database.close();
  }
}
