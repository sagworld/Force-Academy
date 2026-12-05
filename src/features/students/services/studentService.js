import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const studentService = createCollectionService("students");
export const getStudents = studentService.getAll;
export const getStudentById = studentService.getById;
export const createStudent = studentService.create;
export const updateStudent = studentService.update;
export const deleteStudent = studentService.remove;
