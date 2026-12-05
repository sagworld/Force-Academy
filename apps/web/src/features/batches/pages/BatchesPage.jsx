import { FeatureCrudPage } from "../../records/index.js";
import { batchService } from "../services/batchService.js";

export default function BatchesPage() {
  return <FeatureCrudPage page="Batches & Classes" service={batchService} />;
}
