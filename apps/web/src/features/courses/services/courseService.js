import { createCollectionService } from "../../../shared/storage/collectionStore.js";
import { courseMapper } from "../mappers/courseMapper.js";

export const USE_MOCK = false;
export const courseService = createCollectionService("courses", null, {
  mapper: courseMapper,
  useMock: USE_MOCK,
  endpoint: "courses",
});

export async function getCourses(user, options = {}) {
  return (await courseService.list({ ...options, user })).data;
}

export async function getCourseById(id, options) {
  return courseService.getById(id, options);
}

export async function createCourse(record) {
  return courseService.create(record);
}

export async function updateCourse(id, record) {
  return courseService.update(id, record);
}

export async function deleteCourse(id) {
  return courseService.remove(id);
}

export async function restoreCourse(id) {
  return courseService.restore(id);
}
