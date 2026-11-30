import type { NextApiRequest, NextApiResponse } from 'next';
import { handleLegacy } from '../../lib/legacy-api.cjs';

export const config = { api: { bodyParser: false, externalResolver: true, responseLimit: false }, maxDuration: 300 };

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  return handleLegacy(req, res);
}
