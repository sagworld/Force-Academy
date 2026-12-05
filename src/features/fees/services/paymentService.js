import { createCollectionService } from "../../../shared/storage/collectionStore.js";

export const paymentService = createCollectionService("payments");
export const getPayments = paymentService.getAll;
export const getPaymentById = paymentService.getById;
export const createPayment = paymentService.create;
export const updatePayment = paymentService.update;
export const deletePayment = paymentService.remove;
