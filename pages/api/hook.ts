import type { NextApiRequest, NextApiResponse } from 'next';
import { handleOperator } from '../../lib/operator-api';

// Signatures cover the untouched incoming bytes. Parsing belongs to the
// verified provider adapter, after its signature and replay checks.
export const config = { api: { bodyParser: false }, maxDuration: 60 };
export default function handler(req: NextApiRequest, res: NextApiResponse) { return handleOperator(req, res, 'hook'); }
