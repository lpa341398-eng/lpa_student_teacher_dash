import { HttpError, serve, userClient } from '../_shared/common.ts';

// Thin wrapper: collect_fee() checks permissions and does everything in one database transaction
serve(async (req, payment) => {
  if (!payment?.student_id || !payment?.idempotency_key) throw new HttpError(400, 'Incomplete payment request');
  const { data, error } = await userClient(req).rpc('collect_fee', { p: payment });
  if (error) throw new HttpError(400, error.message);
  return { transaction_id: data };
});
