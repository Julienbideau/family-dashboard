import { json, isAuthorized, unauthorized } from '../lib/http.js';
import { buildClimateReport } from '../lib/climate.js';
import { NetatmoAuthRequired } from '../lib/netatmo.js';

export default async (req) => {
  if (!isAuthorized(req)) return unauthorized();

  try {
    return json(200, { success: true, data: await buildClimateReport() });
  } catch (error) {
    if (error instanceof NetatmoAuthRequired) {
      return json(401, { error: error.code, message: error.message });
    }
    console.error('get-climate:', error);
    return json(502, { error: 'upstream_error', message: error.message });
  }
};
