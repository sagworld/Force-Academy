import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { apiClient } from "../../../services/apiClient.js";
import { noteMapper } from "../mappers/noteMapper.js";

export const USE_MOCK = false;
export const noteService = createCollectionService("notes", null, {
  mapper: noteMapper,
  useMock: USE_MOCK,
  endpoint: "notes",
});

export async function getNotesForUser(user) {
  return (await noteService.list({ user, page: 1, pageSize: 100 })).data;
}

export async function getNotes(user, options = {}) {
  return noteService.list({ ...options, user });
}

export async function getNoteById(id, options) {
  return noteService.getById(id, options);
}

export async function createNote(record) {
  return noteService.create(record);
}

export async function updateNote(id, record) {
  return noteService.update(id, record);
}

export async function deleteNote(id) {
  return noteService.remove(id);
}

export async function publishNote(id, published) {
  const response = await apiClient.patch(
    `notes/${encodeURIComponent(id)}/publication`,
    { published },
  );
  return noteMapper.fromApi(response.data);
}
