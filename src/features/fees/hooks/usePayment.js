import useCollection from "../../../shared/hooks/useCollection.js";
import { paymentService } from "../services/paymentService.js";

export default function usePayment(user) {
  return useCollection(paymentService, user);
}
