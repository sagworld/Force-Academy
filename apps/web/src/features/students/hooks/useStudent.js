import useCollection from "../../../shared/hooks/useCollection.js";
import { studentService } from "../services/studentService.js";

export default function useStudent(user, query = {}) {
  return useCollection(studentService, user, query);
}
