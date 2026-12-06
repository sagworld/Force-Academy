import useCollection from "../../../shared/hooks/useCollection.js";
import { courseService } from "../services/courseService.js";

export default function useCourse(user, query = {}) {
  return useCollection(courseService, user, query);
}
