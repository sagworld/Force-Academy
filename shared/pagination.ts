import { z } from "zod";

const paginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

export function parsePagination(params: URLSearchParams) {
  const { page, limit } = paginationSchema.parse(Object.fromEntries(params));
  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}
