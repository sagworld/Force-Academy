import useCollection from "../../../shared/hooks/useCollection.js";
import {
  getPaymentReceiptData, paymentService, savePaymentRecord,
} from "../services/paymentService.js";

export default function usePayment(user, query = {}) {
  return {
    ...useCollection(paymentService, user, query),
    savePaymentRecord,
    getPaymentReceiptData,
  };
}
