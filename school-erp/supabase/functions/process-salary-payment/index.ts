import { HttpError, serve, userClient } from '../_shared/common.ts';

serve(async (req, payment) => {
  if (!payment?.record_id || !payment?.idempotency_key) throw new HttpError(400, 'Incomplete payment request');
  const { data, error } = await userClient(req).rpc('process_salary_payment', { p: payment });
  if (error) throw new HttpError(400, error.message);
  return { payment_id: data };
});
