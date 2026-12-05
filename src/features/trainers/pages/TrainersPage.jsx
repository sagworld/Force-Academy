import { FeatureCrudPage } from "../../records/index.js";
import { trainerService } from "../services/trainerService.js";

export default function TrainersPage() {
  return <FeatureCrudPage page="Teachers & Trainers" service={trainerService} />;
}
